import "server-only";
import { Pool } from "pg";
import { sql } from "drizzle-orm";
import { localSaveFixture } from "@/server/opportunities/local-save-fixture";
import { isUuid } from "@/domain/identifiers/uuid";
import { getAuth } from "@/server/auth/auth";
import { headers } from "next/headers";
import { db } from "@/server/db/client";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { findOpportunityReadCandidate } from "@/server/repositories/opportunity-repository";
import { readOpportunityDetail } from "@/application/opportunities/read-opportunity";
import { evaluateOpportunitySaveParticipation } from "@/domain/opportunities/opportunity-save-policy";
import { resolveOpportunitySavedState } from "@/domain/opportunities/opportunity-save-state";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import type { LocalSaveControl, LocalSaveIntent } from "@/domain/opportunities/local-save-intent";
import { makeLocalSaveProof, verifyLocalSaveProof } from "@/domain/opportunities/local-save-intent";

type Fixture = NonNullable<ReturnType<typeof localSaveFixture>>;
type Ready = Extract<Awaited<ReturnType<typeof resolveStudentHomeContext>>, {status:"READY"}>;
type Scope = Readonly<{ fixture: Fixture; access: Ready; subject: string; session: string }>;
type Candidate = NonNullable<Awaited<ReturnType<typeof findOpportunityReadCandidate>>>;
const MAX = 2147483647;
const revision = (n:unknown):n is number => typeof n==="number" && Number.isSafeInteger(n) && n>=0 && n<=MAX;
function record(value:unknown):value is Record<string,unknown> {return !!value&&typeof value==="object"&&!Array.isArray(value)}

async function scope(expectedSlug?:string):Promise<Scope|null> {
  const fixture=localSaveFixture();
  if(!fixture) return null;
  const requestHeaders=await headers();
  if(requestHeaders.get("host")!==new URL(fixture.origin).host) return null;
  const actual=(await db.execute(sql`select current_database() as name,current_user as role,session_user as login`)).rows[0];
  if(actual?.name!==fixture.database||actual.role!==fixture.role||actual.login!==fixture.role) return null;
  const owners=(await db.execute(sql`select id,email,email_verified from auth_users`)).rows;
  if(owners.length!==fixture.actors.length||owners.some(row=>row.email_verified!==true||!fixture.actors.some(a=>a.id===row.id&&a.email===row.email))) return null;
  const grants=(await db.execute(sql`select id from role_grants limit 1`)).rows;
  if(grants.length) return null;
  const auth=getAuth();
  if(!auth) return null;
  const live=await auth.api.getSession({headers:requestHeaders,query:{disableCookieCache:true}});
  if(!live?.user.emailVerified||!fixture.actors.some(a=>a.id===live.user.id&&a.email===live.user.email)||
      live.session.userId!==live.user.id||!/^[A-Za-z0-9_-]{16,128}$/.test(live.session.id)) return null;
  const access=await resolveStudentHomeContext({mode:"current",expectedTenantSlug:expectedSlug});
  if(access.status!=="READY"||access.request.context.identitySubjectId!==live.user.id||
      access.request.context.assuranceLevel!=="L1"||access.request.context.membershipStatus!=="verified") return null;
  return {fixture,access,subject:live.user.id,session:live.session.id};
}
function bound(scope:Scope, opportunityId:string, version:number, rev:number, desired:boolean):LocalSaveIntent {
  const c=scope.access.request.context;
  return {subject:scope.subject,session:scope.session,tenantId:c.tenantId,membershipId:c.membershipId,
    opportunityId,resourceVersion:version,revision:rev,desiredSaved:desired};
}
function control(scope:Scope,candidate:Candidate,state:{revision:number;saved:boolean}):LocalSaveControl {
  const opportunityId=candidate.opportunity.id, resourceVersion=candidate.opportunity.version;
  return {tenantSlug:scope.access.tenantSlug,opportunityId,resourceVersion,revision:state.revision,saved:state.saved,
    proof:makeLocalSaveProof(scope.fixture.key,bound(scope,opportunityId,resourceVersion,state.revision,!state.saved))};
}

async function canonical(scope:Scope,id:string,requireParticipation:boolean){
  if(!isUuid(id)) return null;
  const {context,tenantFacts}=scope.access.request;
  const row=await findOpportunityReadCandidate(db,context.tenantId,id);
  if(!row||row.opportunity.visibility!=="MEMBERS"||row.audience.mode!=="entire_tenant"||row.audience.groups.length!==0) return null;
  const result=await readOpportunityDetail({tenantId:context.tenantId,opportunityId:id,
    viewer:{kind:"membership",context},tenantFacts},{findCandidate:async()=>row,findMembershipAudienceFacts:async()=>null});
  if(result.outcome!=="FOUND") return null;
  if(requireParticipation){
    const moduleRows=(await db.execute(sql`select tenant_id as "tenantId",module,enabled,version from tenant_module_states
      where tenant_id=${context.tenantId} and module='opportunity'`)).rows;
    if(moduleRows.length!==1||moduleRows[0].tenantId!==context.tenantId||result.opportunity.state!=="active"||
       !evaluateOpportunitySaveParticipation({
        scope:{tenantId:context.tenantId,membershipId:context.membershipId,opportunityId:id,identitySubjectId:scope.subject},
        tenant:{id:tenantFacts.tenantId,status:tenantFacts.tenantStatus},
        module:{tenantId:context.tenantId,module:moduleRows[0].module,enabled:moduleRows[0].enabled,version:moduleRows[0].version},
        membership:{tenantId:context.tenantId,id:context.membershipId,identitySubjectId:scope.subject,
          lifecycle:context.membershipStatus,assuranceLevel:context.assuranceLevel,onLeaveReadAllowed:null,onLeaveParticipation:null},
        resource:row.opportunity,audience:row.audience,membershipAudienceFacts:null,databaseTime:row.readAt,
       }).allowed) return null;
  }
  return {candidate:row,detail:result.opportunity};
}

let pool: {url:string;database:string;client:Pool}|undefined;
async function query(scope:Scope,command:string,params:unknown[]):Promise<unknown>{
  if(!pool){pool={url:scope.fixture.writer,database:scope.fixture.database,client:new Pool({connectionString:scope.fixture.writer,
    max:2,connectionTimeoutMillis:1500,statement_timeout:7500,lock_timeout:5000,idleTimeoutMillis:2000})};
    pool.client.on("error",()=>{});
  }
  if(pool.url!==scope.fixture.writer||pool.database!==scope.fixture.database) return null;
  const client=await pool.client.connect();
  try {
    const target=(await client.query("select current_database() name,current_user role,session_user login")).rows[0];
    if(target?.name!==scope.fixture.database||target.role!=="campushub_save_delivery"||target.login!==target.role) return null;
    return (await client.query(command,params)).rows[0]?.result;
  } finally { client.release(); }
}
function args(scope:Scope){const c=scope.access.request.context;return [c.tenantId,c.membershipId,scope.subject,scope.session]}
async function state(scope:Scope,candidate:Candidate) {
  const row=candidate.opportunity;
  const value=await query(scope,"select campushub_local_save.apply($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) result",
    ["read",...args(scope),row.id,row.version,row.applicationUrl,null,null]);
  if(!record(value)||Object.keys(value).length!==3||!revision(value.revision)||typeof value.saved!=="boolean")return null;
  if(!value.saved&&value.savedAt===null) return {revision:value.revision,saved:false,savedAt:null};
  if(value.saved&&value.revision>0&&typeof value.savedAt==="string"){
    const savedAt=new Date(value.savedAt);
    if(Number.isFinite(savedAt.getTime()))return {revision:value.revision,saved:true,savedAt};
  }
  return null;
}

export async function readLocalSaveControl(tenantSlug:string,opportunityId:string):Promise<LocalSaveControl|null>{
  try{
    const own=await scope(tenantSlug);
    if(!own) return null;
    const current=await canonical(own,opportunityId,true);
    if(!current) return null;
    const snapshot=await state(own,current.candidate);
    return snapshot&&snapshot.revision<MAX?control(own,current.candidate,snapshot):null;
  }catch{return null}
}

export async function changeLocalSave(input:unknown){
  if(!record(input)||Object.keys(input).length!==6||typeof input.tenantSlug!=="string"||!isValidTenantSlug(input.tenantSlug)||
      !isUuid(input.opportunityId)||!revision(input.resourceVersion)||input.resourceVersion<1||!revision(input.revision)||
      typeof input.desiredSaved!=="boolean"||typeof input.proof!=="string"||!/^[a-f0-9]{64}$/.test(input.proof))return {status:"DENIED"} as const;
  try{
    const own=await scope(input.tenantSlug);
    if(!own||!verifyLocalSaveProof(own.fixture.key,bound(own,input.opportunityId,input.resourceVersion,input.revision,input.desiredSaved),input.proof))return {status:"DENIED"} as const;
    // Context and old Membership/session bindings fail before opportunity lookup.
    const current=await canonical(own,input.opportunityId,true);
    if(!current||current.candidate.opportunity.version!==input.resourceVersion)return {status:"DENIED"} as const;
    const snapshot=await state(own,current.candidate);
    if(!snapshot)return {status:"DENIED"} as const;
    if(snapshot.revision!==input.revision||snapshot.revision===MAX)return {status:"STALE"} as const;
    const localCurrent=snapshot.saved&&snapshot.savedAt?{isSaved:true as const,version:snapshot.revision,savedAt:snapshot.savedAt}:null;
    // Active-only absence is verified by current Membership-wide guard.
    const verdict=resolveOpportunitySavedState(localCurrent,{desiredSaved:input.desiredSaved,expectedVersion:localCurrent?.version??0},current.candidate.readAt);
    if(!["CREATE","UPDATE","NOOP"].includes(verdict.kind))return {status:"DENIED"} as const;
    const row=current.candidate.opportunity;
    const result=await query(own,"select campushub_local_save.apply($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) result",
      ["write",...args(own),row.id,row.version,row.applicationUrl,input.revision,input.desiredSaved]);
    if(record(result)&&result.conflict===true)return {status:"STALE"} as const;
    if(!record(result)||Object.keys(result).length!==3||typeof result.changed!=="boolean"||
        !revision(result.revision)||result.saved!==input.desiredSaved||result.revision!==input.revision+(result.changed?1:0))return {status:"DENIED"} as const;
    return {status:"DONE",changed:result.changed,control:control(own,current.candidate,{revision:result.revision,saved:input.desiredSaved})} as const;
  }catch{return {status:"DENIED"} as const}
}

export async function readLocalSavedOpportunities(tenantSlug?:string){
  try{
    const own=await scope(tenantSlug);
    if(!own) return null;
    const values=await query(own,"select campushub_local_save.list_ids($1,$2,$3,$4) result",args(own));
    if(!Array.isArray(values)||values.length>16||values.some(id=>!isUuid(id)))return null;
    const items=[];
    for(const id of values){
      const current=await canonical(own,id,false);
      if(!current)continue;
      const detail=current.detail;
      let action:LocalSaveControl|null=null;
      if(detail.state==="active"){
        const active=await canonical(own,id,true);
        if(!active)continue;
        const now=await state(own,active.candidate);
        if(!now?.saved)continue;
        if(now.revision<MAX)action=control(own,active.candidate,now);
      }
      items.push({id:detail.id,title:detail.title,providerName:detail.providerName,deadline:detail.deadline,state:detail.state,action});
    }
    // Recheck the same selected membership and live account before any own list response.
    const again=await scope(own.access.tenantSlug);
    if(!again||again.subject!==own.subject||again.session!==own.session||again.access.request.context.membershipId!==own.access.request.context.membershipId)return null;
    const currentIds=await query(again,"select campushub_local_save.list_ids($1,$2,$3,$4) result",args(again));
    if(!Array.isArray(currentIds)||currentIds.length>16||currentIds.some(id=>!isUuid(id)))return null;
    return {tenantSlug:own.access.tenantSlug,tenantDisplayName:own.access.request.tenantDisplayName,tenantTimezone:own.access.request.tenantTimezone,
      items:items.filter(item=>currentIds.includes(item.id))};
  }catch{return null}
}
