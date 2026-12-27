import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and,eq,sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db, type CampusHubDatabase } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { sponsorPlacements,sponsors } from "@/server/db/schema";
import { getAuth,readCurrentMfaSession,lockCurrentMfaSessionInTransaction } from "@/server/auth/auth";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { parseSponsorshipMaterial,projectSponsorshipPlacement,type SponsorshipMaterial,type SponsorshipCard,type SponsorshipPlacement } from "@/domain/sponsorship/sponsorship";
import { localSponsorFixture,localSponsorReportFixture } from "@/server/sponsorship/local-sponsor-fixture";
import {projectMaskedSponsorReport,sponsorReportWindow,type LocalSponsorMetricReport} from "@/domain/sponsorship/local-sponsor-report";
import { createSponsor,createSponsorPlacementDraft,changeSponsorPlacementDraft,approveSponsorPlacementDraft,suspendSponsorPlacement,
  type SyntheticSponsorshipPorts,type SyntheticSponsorshipApprovalPorts,type SyntheticSaveAttempt,type SyntheticAuthorityRequest } from "@/server/repositories/sponsorship-draft-repository";
import { DrizzleAuditEventRepository } from "@/server/repositories/audit-event-repository";
import { StaticAuditIntegrityKeyProvider } from "@/domain/audit/audit-integrity-key-provider";
import { isUuid } from "@/domain/identifiers/uuid";

type Fixture=NonNullable<ReturnType<typeof localSponsorFixture>>;
type Plan=Fixture["plans"][number];
type Ready=Extract<Awaited<ReturnType<typeof resolveStudentHomeContext>>,{status:"READY"}>;
type Scope=Readonly<{fixture:Fixture;plan:Plan;access:Ready;subject:string;session:string;staff:boolean}>;
type Tx=Parameters<Parameters<CampusHubDatabase["transaction"]>[0]>[0];
type PlacementRow=typeof sponsorPlacements.$inferSelect;
type SponsorRow=typeof sponsors.$inferSelect;
type Grant=Readonly<{id:string;capability:string;expires_at:string;revoked_at:null|string}>;
type GrantFacts=Readonly<{termId:string;termStatus:"active";termStartsAt:string;termEndsAt:string;grants:Grant[]}>;
const caps=["sponsor.manage","sponsor.placement_create","sponsor.placement_approve","sponsor.placement_suspend"];
const policyVersion="fixture-fg14-v1";
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const exact=(value:unknown,keys:readonly string[]):value is Record<string,unknown>=>object(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const version=(value:unknown):value is number=>typeof value==="number"&&Number.isInteger(value)&&value>=1&&value<=2147483647;
function iso(value:unknown):string|null{if(!(value instanceof Date)&&typeof value!=="string")return null;const date=new Date(value);return Number.isFinite(date.getTime())?date.toISOString():null}
const titles=(p:Plan)=>["Fictional "+p.tag+" campus film evening","Fictional "+p.tag+" campus film evening – updated"];
const sponsorName=(p:Plan)=>"Fictional "+p.tag+" Cinema";
const draftFields=(p:Plan,title:string)=>({title,creativeRef:p.creativeRef,ctaLabel:"See offer (preview only)",destinationUrl:"https://"+p.tag.toLowerCase()+".cinema.example.invalid/offer",
  audience:{kind:"university"} as const,startsAt:p.startsAt,endsAt:p.endsAt});
function finite(p:Plan,m:SponsorshipMaterial):boolean{
  const d=draftFields(p,m.title);
  return m.tenantId===p.tenantId&&m.sponsorName===sponsorName(p)&&m.category==="cinema"&&m.sponsorVersion===1&&
    titles(p).includes(m.title)&&m.creativeRef===d.creativeRef&&m.ctaLabel===d.ctaLabel&&m.destinationUrl===d.destinationUrl&&m.audience.kind==="university"&&
    m.startsAt===d.startsAt&&m.endsAt===d.endsAt&&m.slot==="discover";
}
function material(row:PlacementRow):SponsorshipMaterial|null{
  if(row.audience!=="university"||row.campusId!==null)return null;
  return parseSponsorshipMaterial({tenantId:row.tenantId,placementId:row.id,sponsorId:row.sponsorId,sponsorVersion:row.sponsorVersion,sponsorName:row.sponsorName,category:row.category,
    title:row.title,creativeRef:row.creativeRef,ctaLabel:row.ctaLabel,destinationUrl:row.destinationUrl,slot:row.slot,
    audience:{kind:"university"},startsAt:row.startsAt.toISOString(),endsAt:row.endsAt.toISOString()});
}
function sponsorMatches(m:SponsorshipMaterial,s:SponsorRow):boolean {return m.tenantId===s.tenantId&&m.sponsorId===s.id&&m.sponsorVersion===s.version&&m.sponsorName===s.name&&m.category===s.category}
const card=(m:SponsorshipMaterial):SponsorshipCard=>({placementId:m.placementId,label:"Sponsored",sponsorName:m.sponsorName,title:m.title,creativeRef:m.creativeRef,ctaLabel:m.ctaLabel,audienceExplanation:"Shown to students at this university."});

async function current(expectedSlug?:string):Promise<Scope|null>{
  const fixture=localSponsorFixture();if(!fixture)return null;
  const h=await headers();if(h.get("host")!==new URL(fixture.origin).host)return null;
  const identity=(await db.execute(sql`select current_database() name,current_user role,session_user login`)).rows[0];
  if(identity?.name!==fixture.database||identity.role!==fixture.role||identity.login!==fixture.role)return null;
  const owners=(await db.execute(sql`select id,email,email_verified from auth_users`)).rows;
  if(owners.length!==4||owners.some(r=>r.email_verified!==true||!fixture.accounts.some(a=>a.id===r.id&&a.email===r.email)))return null;
  if((await db.execute(sql`select id from role_grants limit 1`)).rows.length)return null;
  const auth=getAuth();if(!auth)return null;
  const live=await auth.api.getSession({headers:h,query:{disableCookieCache:true}});
  if(!live?.user.emailVerified||live.session.userId!==live.user.id||!/^[A-Za-z0-9_-]{16,128}$/.test(live.session.id))return null;
  const access=await resolveStudentHomeContext({mode:"current",expectedTenantSlug:expectedSlug});
  if(access.status!=="READY"||access.request.context.identitySubjectId!==live.user.id||access.request.context.membershipStatus!=="verified")return null;
  const c=access.request.context,p=fixture.plans.find(p=>p.tenantId===c.tenantId&&p.tenantSlug===access.tenantSlug);
  if(!p||c.tenantStatus!=="active")return null;
  const staff=p.staff.id===live.user.id&&p.staff.email===live.user.email&&p.staff.membershipId===c.membershipId&&c.assuranceLevel==="L2";
  const student=p.student.id===live.user.id&&p.student.email===live.user.email&&p.student.membershipId===c.membershipId&&c.assuranceLevel==="L1";
  if(!staff&&!student)return null;
  if(staff){const proof=await readCurrentMfaSession(h);if(proof?.identitySubjectId!==live.user.id||proof.sessionId!==live.session.id)return null}
  return {fixture,plan:p,access,subject:live.user.id,session:live.session.id,staff};
}
let businessCache: {url:string;database:CampusHubDatabase;pool:Pool}|undefined;
async function business(scope:Scope){
  if(!businessCache){
    const pool=new Pool({connectionString:scope.fixture.writer,max:3,connectionTimeoutMillis:1500,statement_timeout:10000,lock_timeout:5000,idleTimeoutMillis:3000});
    pool.on("error",()=>{});businessCache={url:scope.fixture.writer,pool,database:drizzle({client:pool,schema})};
  }
  if(businessCache.url!==scope.fixture.writer)return null;
  const actual=(await businessCache.database.execute(sql`select current_database() name,current_user role,session_user login`)).rows[0];
  return actual?.name===scope.fixture.database&&actual.role==="campushub_sponsor_delivery"&&actual.role===actual.login?businessCache.database:null;
}
async function grantFacts(tx:Pick<Tx,"execute">,s:Scope):Promise<GrantFacts|null>{
  const c=s.access.request.context;
  const row=(await tx.execute(sql`select sponsor_fixture.lock_grants(${c.tenantId}::uuid,${c.membershipId}::uuid,${s.subject}) as result`)).rows[0]?.result;
  if(!object(row)||!isUuid(row.termId)||row.termStatus!=="active"||!Array.isArray(row.grants)||row.grants.length!==4)return null;
  const termStartsAt=iso(row.termStartsAt),termEndsAt=iso(row.termEndsAt);
  if(!termStartsAt||!termEndsAt||Date.parse(termStartsAt)>=Date.parse(termEndsAt))return null;
  const grants:Grant[]=[];
  for(const g of row.grants){
    if(!object(g)||!isUuid(g.id)||typeof g.capability!=="string"||!caps.includes(g.capability)||grants.some(a=>a.capability===g.capability||a.id===g.id))return null;
    const expires=iso(g.expires_at),revoked=g.revoked_at===null?null:iso(g.revoked_at);
    if(!expires||(g.revoked_at!==null&&!revoked)||Date.parse(expires)>Date.parse(termEndsAt))return null;
    grants.push({id:g.id,capability:g.capability,expires_at:expires,revoked_at:revoked});
  }
  return {termId:row.termId,termStatus:"active",termStartsAt,termEndsAt,grants};
}
async function clock(tx:Pick<Tx,"execute">):Promise<Date>{
  const raw=(await tx.execute(sql`select clock_timestamp() as at`)).rows[0]?.at;
  const time=iso(raw);if(!time)throw Error("Local clock unavailable");return new Date(time);
}
const liveGrant=(g:Grant,at:Date)=>g.revoked_at===null&&Date.parse(g.expires_at)>at.getTime();
async function authorizeRead(s:Scope,b:CampusHubDatabase){
  const c=s.access.request.context;
  return b.transaction(async tx=>{
    const t=(await tx.execute(sql`select id,status from tenants where id=${c.tenantId} for share`)).rows[0];
    const mod=(await tx.execute(sql`select enabled from tenant_module_states where tenant_id=${c.tenantId} and module='sponsorship' for share`)).rows[0];
    if(t?.status!=="active"||typeof mod?.enabled!=="boolean")return null;
    const facts=await grantFacts(tx,s);
    if(!facts||!await lockCurrentMfaSessionInTransaction(tx,{identitySubjectId:s.subject,sessionId:s.session}))return null;
    const now=await clock(tx);if(now.getTime()<Date.parse(facts.termStartsAt)||now.getTime()>=Date.parse(facts.termEndsAt))return null;
    const available=facts.grants.filter(g=>liveGrant(g,now)).map(g=>g.capability);
    return available.length?{available,enabled:mod.enabled,checkedAt:now.toISOString()}:null;
  });
}
type Step=Readonly<{placementId:string;version:number;material:SponsorshipMaterial;verifiedAt:string;expiresAt:string}>;
function ports(s:Scope,b:CampusHubDatabase,step?:Step):SyntheticSponsorshipPorts&SyntheticSponsorshipApprovalPorts{
  const c=s.access.request.context;
  const audit=new DrizzleAuditEventRepository({database:b,keyProvider:new StaticAuditIntegrityKeyProvider(1,new Map([[1,Buffer.from(s.fixture.auditKey,"hex")]]))});
  async function getAuthority(tx:Tx,req:SyntheticAuthorityRequest){
    if(req.tenantId!==c.tenantId||req.membershipId!==c.membershipId||req.identitySubjectId!==s.subject||!s.staff)return null;
    const g=await grantFacts(tx,s);
    if(!g||!await lockCurrentMfaSessionInTransaction(tx,{identitySubjectId:s.subject,sessionId:s.session}))return null;
    const at=await clock(tx),grant=g.grants.find(x=>x.capability===req.capability);
    if(!grant||!liveGrant(grant,at)||Date.parse(g.termStartsAt)>at.getTime()||Date.parse(g.termEndsAt)<=at.getTime())return null;
    const session=(await tx.execute(sql`select id,created_at,mfa_verified_at,expires_at from auth_sessions where id=${s.session} and user_id=${s.subject}`)).rows[0];
    const created=iso(session?.created_at),verified=iso(session?.mfa_verified_at),expires=iso(session?.expires_at);
    if(!session||session.id!==s.session||!created||!verified||!expires||created!==verified||Date.parse(expires)<=at.getTime())return null;
    let extra={};
    if(req.operation==="placement.approve"){
      const create=g.grants.find(x=>x.capability==="sponsor.placement_create");
      if(!step||step.placementId!==req.resourceId||step.version!==req.expectedVersion||Date.parse(step.expiresAt)<=at.getTime()||
        !create||!liveGrant(create,at)||Date.parse(step.verifiedAt)<Date.parse(created))return null;
      extra={stepup:{purpose:"placement.approve",resourceId:req.resourceId,version:req.expectedVersion,sessionId:s.session,verifiedAt:step.verifiedAt,expiresAt:step.expiresAt,current:true},
        createGrant:{capability:create.capability,tenantId:c.tenantId,membershipId:c.membershipId,identitySubjectId:s.subject,resourceId:req.resourceId,
          version:req.expectedVersion,termId:g.termId,sessionId:s.session,id:create.id,expiresAt:create.expires_at,revokedAt:null}};
    }
    return {...req,module:"sponsorship",role:"guild_administrator",termId:g.termId,termStatus:g.termStatus,termStartsAt:g.termStartsAt,termEndsAt:g.termEndsAt,
      grantId:grant.id,grantExpiresAt:grant.expires_at,grantRevokedAt:null,sessionId:s.session,sessionCreatedAt:created,mfaVerifiedAt:verified,sessionExpiresAt:expires,mfaCurrent:true,...extra};
  }
  async function policy(tx:Tx,attempt:SyntheticSaveAttempt,purpose:"save"|"approve"){
    const m=attempt.material;
    if(!finite(s.plan,m)||attempt.tenantId!==c.tenantId||attempt.placementId!==m.placementId||
      (purpose==="approve"&&(!step||step.version!==attempt.version||JSON.stringify(step.material)!==JSON.stringify(m))))return null;
    const at=await clock(tx),end=new Date(Math.min(at.getTime()+300000,Date.parse(m.endsAt)));
    if(end<=at)return null;
    return {attemptId:attempt.id,currentPolicyVersion:policyVersion,
      policy:{tenantId:c.tenantId,placementId:m.placementId,version:attempt.version,purpose,material:m,policyVersion,
        checkedAt:at.toISOString(),expiresAt:end.toISOString(),categoryStatus:"eligible",creativeStatus:"eligible",destinationStatus:"eligible",
        platformProhibitedCategories:[],tenantProhibitedCategories:[],platformProhibitedDomains:[],tenantProhibitedDomains:[]},
      ...(purpose==="approve"?{audienceEligibility:{tenantId:c.tenantId,placementId:m.placementId,version:attempt.version,audience:m.audience,status:"eligible"}}:{})};
  }
  return {readAuthority:getAuthority,readSavePolicy:(tx,attempt)=>policy(tx,attempt,"save"),readApprovePolicy:(tx,attempt)=>policy(tx,attempt,"approve"),
    appendAudit:(tx,event)=>audit.appendSponsorshipMutationInTransaction(tx,event)};
}
function proof(s:Scope,m:SponsorshipMaterial,v:number):string{
  const c=s.access.request.context;
  return createHmac("sha256",Buffer.from(s.fixture.intentKey,"hex")).update("fg14-local-preview-v1\0").update(JSON.stringify([s.subject,s.session,c.tenantId,c.membershipId,v,m])).digest("hex");
}
function sameProof(s:Scope,m:SponsorshipMaterial,v:number,x:unknown):boolean {
  return typeof x==="string"&&/^[a-f0-9]{64}$/.test(x)&&timingSafeEqual(Buffer.from(proof(s,m,v),"hex"),Buffer.from(x,"hex"));
}
const localState=globalThis as typeof globalThis&{campushubLocalSponsor?:{tail:Promise<void>;budgets:Map<string,{count:number;until:number}>}};
function runtime(){return localState.campushubLocalSponsor??={tail:Promise.resolve(),budgets:new Map()}}
async function serial<T>(work:()=>Promise<T>):Promise<T>{
  const state=runtime(),prior=state.tail;
  let release!:()=>void;state.tail=new Promise<void>(ok=>{release=ok});
  await prior;try{return await work()}finally{release()}
}
async function verifyStep(s:Scope,b:CampusHubDatabase,m:SponsorshipMaterial,v:number,code:string):Promise<Step|null>{
  const start=await clock(b),rt=runtime(),old=rt.budgets.get(s.subject);
  if(!old||old.until<=start.getTime())rt.budgets.set(s.subject,{count:1,until:start.getTime()+600000});
  else if(++old.count>3)return null;
  const h=await headers(),before=await readCurrentMfaSession(h);
  if(before?.identitySubjectId!==s.subject||before.sessionId!==s.session)return null;
  const auth=getAuth();if(!auth)return null;
  const incoming=new Headers({Origin:s.fixture.origin,"Content-Type":"application/json",Accept:"application/json"});
  const cookie=h.get("cookie");if(cookie)incoming.set("cookie",cookie);
  const response=await auth.handler(new Request(s.fixture.origin+"/api/auth/two-factor/verify-totp",{method:"POST",headers:incoming,body:JSON.stringify({code})}));
  if(!response.ok)return null;
  // Pinned authenticated provider route returns the existing signed user.
  // Inspect only its subject, never forward tokens, headers or raw body.
  const result:unknown=await response.json();
  if(!object(result)||!object(result.user)||result.user.id!==s.subject)return null;
  const after=await readCurrentMfaSession(h),verified=await clock(b),expires=new Date(start.getTime()+60000);
  if(after?.identitySubjectId!==s.subject||after.sessionId!==s.session||verified>=expires)return null;
  return {placementId:m.placementId,version:v,material:m,verifiedAt:verified.toISOString(),expiresAt:expires.toISOString()};
}
async function rows(s:Scope,b:CampusHubDatabase){
  const ownSponsors=await b.select().from(sponsors).where(eq(sponsors.tenantId,s.plan.tenantId)).limit(2);
  const placements=await b.select().from(sponsorPlacements).where(eq(sponsorPlacements.tenantId,s.plan.tenantId)).limit(2);
  if(ownSponsors.length>1||placements.length>1)return null;
  return {sponsor:ownSponsors[0]??null,placement:placements[0]??null};
}
/** No actual event producer or raw pseudonym read: exact masked whole-flight projection only. */
async function readLocalCampaignReport(s:Scope,b:CampusHubDatabase,data:NonNullable<Awaited<ReturnType<typeof rows>>>,initial:NonNullable<Awaited<ReturnType<typeof authorizeRead>>>):Promise<LocalSponsorMetricReport|null>{
 const allowed=localSponsorReportFixture();if(!allowed||allowed.fixture.database!==s.fixture.database||allowed.fixture.writer!==s.fixture.writer)return null;
 if(!s.staff||!data.placement||!data.sponsor)return {status:"unavailable"};
 const p=data.placement,m=material(p);
 if(!m||!finite(s.plan,m)||!sponsorMatches(m,data.sponsor)||p.tenantId!==s.plan.tenantId)return {status:"unavailable"};
 const window=sponsorReportWindow({approved:p.lifecycle==="approved",enabled:initial.enabled,canManage:initial.available.includes("sponsor.manage"),startsAt:m.startsAt,endsAt:m.endsAt,checkedAt:initial.checkedAt});
 if(window!=="ended")return {status:window};
 try{
  const q=await b.execute(sql`SELECT tenant_id,placement_id,status,view_count,click_count FROM sponsor_fixture.campaign_aggregate_report
   WHERE tenant_id=${s.plan.tenantId} AND placement_id=${p.id} AND placement_version=${p.version}
    AND flight_start=${m.startsAt}::timestamptz AND flight_end=${m.endsAt}::timestamptz AND qa_floor=${allowed.exampleFloor} LIMIT 2`);
  return projectMaskedSponsorReport(q.rows,{tenantId:s.plan.tenantId,placementId:p.id});
 }catch{return {status:"unavailable"}}
}
export async function readLocalSponsorAdmin(tenantSlug?:string){
  try{
    const s=await current(tenantSlug);if(!s?.staff)return null;
    const b=await business(s);if(!b)return null;
    const initial=await authorizeRead(s,b),data=initial?await rows(s,b):null;
    const metrics=initial&&data?await readLocalCampaignReport(s,b,data,initial):null;
    // Re-lock/recheck the actual current authority and clock after row reads
    // before projecting any private draft. Do not expose a prior grant snapshot.
    const grant=data?await authorizeRead(s,b):null;
    if(!grant||!data)return null;
    const m=data.placement?material(data.placement):null;
    if(data.placement&&(!m||!finite(s.plan,m)||!data.sponsor||!sponsorMatches(m,data.sponsor)))return null;
    return {tenantSlug:s.plan.tenantSlug,tenantName:s.access.request.tenantDisplayName,sponsorName:sponsorName(s.plan),titles:titles(s.plan),
      startsAt:s.plan.startsAt,endsAt:s.plan.endsAt,checkedAt:grant.checkedAt,tenantTimezone:s.access.request.tenantTimezone,available:grant.available,enabled:grant.enabled,
      ...(metrics?{metrics:grant.enabled&&grant.available.includes("sponsor.manage")?metrics:{status:"unavailable" as const}}:{}),
      sponsor:data.sponsor?{id:data.sponsor.id,name:data.sponsor.name}:null,
      placement:data.placement&&m?{id:data.placement.id,version:data.placement.version,state:data.placement.lifecycle,
        card:card(m),preview:data.placement.lifecycle==="draft"?proof(s,m,data.placement.version):null}:null};
  }catch{return null}
}
export async function changeLocalSponsor(input:unknown){
  return serial(async()=>{
    if(!object(input)||typeof input.action!=="string"||typeof input.tenantSlug!=="string")return null;
    try{
      const s=await current(input.tenantSlug);if(!s?.staff)return null;
      const b=await business(s);if(!b)return null;
      const controls=await authorizeRead(s,b);if(!controls)return null;
      const data=await rows(s,b);if(!data)return null;
      const c=s.access.request.context,base=["action","tenantSlug"];
      if(input.action==="createSponsor"&&exact(input,base)&&!data.sponsor&&controls.enabled&&controls.available.includes("sponsor.manage")){
        return createSponsor(b,c,{name:sponsorName(s.plan),category:"cinema"},ports(s,b));
      }
      if(input.action==="draft"&&exact(input,[...base,"sponsorId","title"])&&isUuid(input.sponsorId)&&typeof input.title==="string"&&titles(s.plan).includes(input.title)&&
        data.sponsor?.id===input.sponsorId&&!data.placement&&controls.enabled&&controls.available.includes("sponsor.placement_create")){
        return createSponsorPlacementDraft(b,c,{sponsorId:input.sponsorId,...draftFields(s.plan,input.title)},ports(s,b));
      }
      const p=data.placement,m=p?material(p):null;
      if(!p||!m||!finite(s.plan,m)||p.id!==input.placementId||!version(input.expectedVersion)||p.version!==input.expectedVersion)return null;
      if(input.action==="change"&&exact(input,[...base,"placementId","expectedVersion","title"])&&typeof input.title==="string"&&titles(s.plan).includes(input.title)&&
        p.lifecycle==="draft"&&controls.enabled&&controls.available.includes("sponsor.placement_create")){
        return changeSponsorPlacementDraft(b,c,{placementId:p.id,expectedVersion:p.version,...draftFields(s.plan,input.title)},ports(s,b));
      }
      if(input.action==="approve"&&exact(input,[...base,"placementId","expectedVersion","proof","affirmed","code"])&&p.lifecycle==="draft"&&controls.enabled&&
        controls.available.includes("sponsor.placement_create")&&controls.available.includes("sponsor.placement_approve")&&input.affirmed===true&&typeof input.code==="string"&&/^\d{6}$/.test(input.code)&&
        data.sponsor&&sponsorMatches(m,data.sponsor)&&sameProof(s,m,p.version,input.proof)){
        const step=await verifyStep(s,b,m,p.version,input.code);if(!step)return null;
        return approveSponsorPlacementDraft(b,c,{placementId:p.id,expectedVersion:p.version,affirmed:true,confirmedPolicyVersion:policyVersion},ports(s,b,step));
      }
      if(input.action==="suspend"&&exact(input,[...base,"placementId","expectedVersion"])&&p.lifecycle==="approved"&&controls.available.includes("sponsor.placement_suspend")){
        return suspendSponsorPlacement(b,c,{placementId:p.id,expectedVersion:p.version},ports(s,b));
      }
      return null;
    }catch{return null}
  });
}
export async function readLocalStudentSponsor(tenantSlug:string):Promise<SponsorshipCard|null>{
  try{
    const s=await current(tenantSlug);if(!s||s.staff)return null;
    const now=await clock(db),c=s.access.request.context;
    const moduleRow=(await db.execute(sql`select enabled from tenant_module_states where tenant_id=${c.tenantId} and module='sponsorship'`)).rows[0];
    if(moduleRow?.enabled!==true)return null;
    const r=await db.select().from(sponsorPlacements).where(and(eq(sponsorPlacements.tenantId,c.tenantId),eq(sponsorPlacements.lifecycle,"approved"))).limit(2);
    const p=r[0];if(r.length!==1||!p||p.lifecycle!=="approved"||!p.approvedAt||!p.approvalPolicyCheckedAt||!p.approvalPolicyExpiresAt||!p.approvedByMembershipId||!p.approvalDraftVersion||!p.approvedVersion||!p.approvalPolicyVersion||!p.complianceAffirmed)return null;
    const m=material(p);if(!m||!finite(s.plan,m)||p.creatorMembershipId!==s.plan.staff.membershipId||p.approvedByMembershipId!==s.plan.staff.membershipId)return null;
    const sponsorRows=await db.select().from(sponsors).where(and(eq(sponsors.tenantId,c.tenantId),eq(sponsors.id,p.sponsorId))).limit(2);
    if(sponsorRows.length!==1||!sponsorMatches(m,sponsorRows[0]))return null;
    const again=await current(tenantSlug);if(!again||again.subject!==s.subject||again.session!==s.session||again.access.request.context.membershipId!==c.membershipId)return null;
    const state:SponsorshipPlacement={version:p.version,lifecycle:"approved",creatorId:p.creatorMembershipId,material:m,approval:{actorId:p.approvedByMembershipId,draftVersion:p.approvalDraftVersion,
      approvedVersion:p.approvedVersion,policyVersion:p.approvalPolicyVersion,approvedAt:p.approvedAt.toISOString(),policyCheckedAt:p.approvalPolicyCheckedAt.toISOString(),
      policyExpiresAt:p.approvalPolicyExpiresAt.toISOString(),material:m}};
    // Final single database witness for the exact current serving revision and
    // module/tenant/session/own membership. A concurrent suspension, module
    // stop, sponsor change or affiliation/session closure cannot rely on an
    // earlier positive snapshot from this request.
    const witness=(await db.execute(sql`select clock_timestamp() as at,
      exists(select 1 from sponsor_placements pl join sponsors sp on sp.tenant_id=pl.tenant_id and sp.id=pl.sponsor_id
      join tenants t on t.id=pl.tenant_id join tenant_module_states tm on tm.tenant_id=t.id and tm.module='sponsorship'
      join memberships me on me.tenant_id=t.id and me.id=${c.membershipId}
      join auth_sessions se on se.user_id=me.identity_subject_id and se.id=${s.session}
      join auth_users au on au.id=se.user_id and au.email_verified
      where pl.tenant_id=${c.tenantId} and pl.id=${p.id} and pl.version=${p.version} and pl.lifecycle='approved'
        and sp.id=${p.sponsorId} and sp.version=${p.sponsorVersion} and t.status='active' and tm.enabled
        and au.id=${s.subject} and au.email=${s.plan.student.email}
        and me.identity_subject_id=${s.subject} and me.lifecycle='verified' and me.assurance_level='L1'
        and se.expires_at>clock_timestamp()) as current`)).rows[0];
    const stamp=iso(witness?.at);
    if(witness?.current!==true||!stamp)return null;
    const resource={tenantId:c.tenantId,placementId:p.id,version:p.version},purpose="serve",at=new Date(stamp);
    const expiry=new Date(Math.min(at.getTime()+60000,Date.parse(m.endsAt),p.approvalPolicyExpiresAt.getTime()));
    if(expiry<=at||now>at)return null;
    return projectSponsorshipPlacement(state,{currentPolicyVersion:policyVersion,sponsorRecord:{tenantId:c.tenantId,sponsorId:p.sponsorId,sponsorVersion:p.sponsorVersion,sponsorName:m.sponsorName,category:m.category},
      targetCampus:null,audienceEligibility:{...resource,audience:m.audience,status:"eligible"},viewer:{tenantId:c.tenantId,membershipId:c.membershipId,eligible:true,tenantActive:true,moduleEnabled:true,verifiedCampusId:null},
      frequencyEligibility:{...resource,membershipId:c.membershipId,purpose,status:"eligible"},
      policy:{...resource,purpose,material:m,policyVersion,checkedAt:at.toISOString(),expiresAt:expiry.toISOString(),categoryStatus:"eligible",creativeStatus:"eligible",destinationStatus:"eligible",
        platformProhibitedCategories:[],tenantProhibitedCategories:[],platformProhibitedDomains:[],tenantProhibitedDomains:[]}},at);
  }catch{return null}
}
