import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
type TenantPlan=Readonly<{id:string;slug:string;admissionYears:readonly number[];schedules:readonly {programmeId:string;values:readonly ("day"|"evening")[]}[]}>;
export type RosterPair=Readonly<{tenantId:string;tenantSlug:string;applicantSubjectId:string;reviewerSubjectId:string;reviewerMembershipId:string}>;
type PendingPlan=Readonly<{subjects:readonly string[];tenants:readonly TenantPlan[];rosterReviews?:readonly RosterPair[]}>;
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
/** New owner-approved local pending L0 fixture; never production account/role admission. */
export function localPendingMembershipFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
   Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP"&&v==="1")||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),normal=/^\/campushub_pending_membership_([a-f0-9]{16})_auth_test$/.exec(db.pathname),review=/^\/campushub_local_roster_review_([a-f0-9]{16})_auth_test$/.exec(db.pathname),claim=/^\/campushub_local_roster_claim_([a-f0-9]{16})_auth_test$/.exec(db.pathname),roster=review??claim,run=normal?.[1]??roster?.[1];
  if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!==(claim?"campushub_local_roster_claim_":review?"campushub_local_roster_review_":"campushub_pending_membership_")+run||!(/^[a-f0-9]{64}$/.test(db.password))||db.search||db.hash)return null;
  const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN??"null");
  if(!exact(value,roster?["subjects","tenants","rosterReviews"]:["subjects","tenants"])||!Array.isArray(value.subjects)||value.subjects.length!==(roster?4:3)||!value.subjects.every(isUuid)||new Set(value.subjects).size!==(roster?4:3)||!Array.isArray(value.tenants)||value.tenants.length!==2)return null;
  const tenants:TenantPlan[]=[];
  for(const t of value.tenants){
   if(!exact(t,["id","slug","admissionYears","schedules"])||!isUuid(t.id)||typeof t.slug!=="string"||!(claim?["claim-alpha-"+run,"claim-beta-"+run]:review?["roster-alpha-"+run,"roster-beta-"+run]:["pending-alpha-"+run,"pending-beta-"+run]).includes(t.slug)||!Array.isArray(t.admissionYears)||t.admissionYears.length<1||t.admissionYears.length>10||!t.admissionYears.every(y=>Number.isInteger(y)&&y>=2000&&y<=2099)||new Set(t.admissionYears).size!==t.admissionYears.length||!Array.isArray(t.schedules)||t.schedules.length>12)return null;
   for(const s of t.schedules)if(!exact(s,["programmeId","values"])||!isUuid(s.programmeId)||!Array.isArray(s.values)||!s.values.length||s.values.length>2||!s.values.every(v=>v==="day"||v==="evening")||new Set(s.values).size!==s.values.length)return null;
   if(new Set(t.schedules.map(s=>s.programmeId)).size!==t.schedules.length)return null;
   tenants.push(t as unknown as TenantPlan);
  }
  if(new Set(tenants.map(t=>t.id)).size!==2||new Set(tenants.map(t=>t.slug)).size!==2||new Set(tenants.flatMap(t=>t.schedules.map(s=>s.programmeId))).size!==tenants.reduce((n,t)=>n+t.schedules.length,0))return null;
  let rosterReviews: RosterPair[]|undefined;
  if(roster){
   if(!Array.isArray(value.rosterReviews)||value.rosterReviews.length!==3)return null;
   rosterReviews=[];
   for(const pair of value.rosterReviews){
    if(!exact(pair,["tenantId","tenantSlug","applicantSubjectId","reviewerSubjectId","reviewerMembershipId"])||!isUuid(pair.tenantId)||typeof pair.tenantSlug!=="string"||!isUuid(pair.applicantSubjectId)||!isUuid(pair.reviewerSubjectId)||!isUuid(pair.reviewerMembershipId)||!tenants.some(t=>t.id===pair.tenantId&&t.slug===pair.tenantSlug)||!value.subjects.includes(pair.applicantSubjectId)||value.subjects.includes(pair.reviewerSubjectId)||value.subjects.includes(pair.reviewerMembershipId)||pair.reviewerSubjectId===pair.reviewerMembershipId)return null;
    rosterReviews.push(pair as RosterPair);
   }
   const ids=rosterReviews.flatMap(p=>[p.applicantSubjectId,p.reviewerSubjectId,p.reviewerMembershipId]);
   if(new Set(rosterReviews.map(p=>p.tenantId)).size!==2||new Set(ids).size!==ids.length)return null;
  }
  const plan:PendingPlan={subjects:value.subjects,tenants,...(rosterReviews?{rosterReviews}:{})};return {origin:origin.origin,plan,claimEnabled:!!claim};
 }catch{return null;}
}
/** Current server-owned synthetic engineering account only; tenant choice is not membership. */
export async function localPendingMembershipActor(requestHeaders:Headers){
 try{
  const fixture=localPendingMembershipFixture();if(!fixture||requestHeaders.get("host")!==new URL(fixture.origin).host)return null;
  const {getAuth}=await import("@/server/auth/auth");const auth=getAuth();if(!auth)return null;
  const current=await auth.api.getSession({headers:requestHeaders,query:{disableCookieCache:true}});
  if(!current||!fixture.plan.subjects.includes(current.user.id)||!current.user.email.endsWith("@example.invalid")||!current.user.emailVerified||current.session.userId!==current.user.id||typeof current.session.id!=="string"||!current.session.id)return null;
  return {subjectId:current.user.id,sessionId:current.session.id,plan:fixture.plan};
 }catch{return null;}
}
