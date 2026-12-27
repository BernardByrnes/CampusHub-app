import "server-only";
import {localOnboardingConfigured,localOnboardingFixture} from "./local-onboarding-fixture";
import {localGovernanceConfigured,localGovernanceFixture} from "@/server/governance/local-governance-fixture";
import {isUuid} from "@/domain/identifiers/uuid";
type TenantPlan=Readonly<{id:string;slug:string;admissionYears:readonly number[];schedules:readonly {programmeId:string;values:readonly ("day"|"evening")[]}[]}>;
export type RosterPair=Readonly<{tenantId:string;tenantSlug:string;applicantSubjectId:string;reviewerSubjectId:string;reviewerMembershipId:string}>;
export type CatalogueAdmin=Readonly<{tenantId:string;tenantSlug:string;adminSubjectId:string;adminMembershipId:string}>;
type PendingPlan=Readonly<{subjects:readonly string[];tenants:readonly TenantPlan[];rosterReviews?:readonly RosterPair[];catalogueAdmins?:readonly CatalogueAdmin[]}>;
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
/** New owner-approved local pending L0 fixture; never production account/role admission. */
export function localPendingMembershipFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(localGovernanceConfigured(env)){
   const f=localGovernanceFixture(env);if(!f)return null;
   const plan:PendingPlan={subjects:f.plans.map(p=>p.applicantSubjectId),tenants:f.plans.map(p=>({id:p.tenantId,slug:p.tenantSlug,admissionYears:p.admissionYears,schedules:p.schedules})),rosterReviews:f.plans.map(p=>({tenantId:p.tenantId,tenantSlug:p.tenantSlug,applicantSubjectId:p.applicantSubjectId,reviewerSubjectId:p.delegateSubjectId,reviewerMembershipId:p.delegateMembershipId}))};
   return {origin:f.origin,plan,claimEnabled:false,catalogueEnabled:false,bulkEnabled:false,onboarding:false,governance:true};
  }
 const integrated=localOnboardingConfigured(env);
 if(integrated){
  const f=localOnboardingFixture(env);if(!f)return null;
  const plan:PendingPlan={subjects:f.plans.map(p=>p.applicantSubjectId),tenants:f.plans.map(p=>({id:p.tenantId,slug:p.tenantSlug,admissionYears:p.admissionYears,schedules:p.schedules})),rosterReviews:f.plans.map(p=>({tenantId:p.tenantId,tenantSlug:p.tenantSlug,applicantSubjectId:p.applicantSubjectId,reviewerSubjectId:p.reviewerSubjectId,reviewerMembershipId:p.reviewerMembershipId}))};
  return {origin:f.origin,plan,claimEnabled:false,catalogueEnabled:false,bulkEnabled:false,onboarding:true,governance:false};
 }
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
   Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP"&&v==="1")||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),normal=/^\/campushub_pending_membership_([a-f0-9]{16})_auth_test$/.exec(db.pathname),review=/^\/campushub_local_roster_review_([a-f0-9]{16})_auth_test$/.exec(db.pathname),claim=/^\/campushub_local_roster_claim_([a-f0-9]{16})_auth_test$/.exec(db.pathname),bulk=/^\/campushub_local_roster_bulk_([a-f0-9]{16})_auth_test$/.exec(db.pathname),roster=review??claim??bulk,catalogue=/^\/campushub_local_catalogue_([a-f0-9]{16})_auth_test$/.exec(db.pathname),run=normal?.[1]??roster?.[1]??catalogue?.[1];
  if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!==(catalogue?"campushub_local_catalogue_":bulk?"campushub_local_roster_bulk_":claim?"campushub_local_roster_claim_":review?"campushub_local_roster_review_":"campushub_pending_membership_")+run||!(/^[a-f0-9]{64}$/.test(db.password))||db.search||db.hash)return null;
  const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN??"null");
  if(!exact(value,catalogue?["subjects","tenants","catalogueAdmins"]:roster?["subjects","tenants","rosterReviews"]:["subjects","tenants"])||!Array.isArray(value.subjects)||value.subjects.length!==(bulk?10:roster?4:3)||!value.subjects.every(isUuid)||new Set(value.subjects).size!==(bulk?10:roster?4:3)||!Array.isArray(value.tenants)||value.tenants.length!==2)return null;
  const tenants:TenantPlan[]=[];
  for(const t of value.tenants){
   if(!exact(t,["id","slug","admissionYears","schedules"])||!isUuid(t.id)||typeof t.slug!=="string"||!(catalogue?["catalogue-alpha-"+run,"catalogue-beta-"+run]:bulk?["bulk-alpha-"+run,"bulk-beta-"+run]:claim?["claim-alpha-"+run,"claim-beta-"+run]:review?["roster-alpha-"+run,"roster-beta-"+run]:["pending-alpha-"+run,"pending-beta-"+run]).includes(t.slug)||!Array.isArray(t.admissionYears)||t.admissionYears.length<1||t.admissionYears.length>10||!t.admissionYears.every(y=>Number.isInteger(y)&&y>=2000&&y<=2099)||new Set(t.admissionYears).size!==t.admissionYears.length||!Array.isArray(t.schedules)||t.schedules.length>12)return null;
   for(const s of t.schedules)if(!exact(s,["programmeId","values"])||!isUuid(s.programmeId)||!Array.isArray(s.values)||!s.values.length||s.values.length>2||!s.values.every(v=>v==="day"||v==="evening")||new Set(s.values).size!==s.values.length)return null;
   if(new Set(t.schedules.map(s=>s.programmeId)).size!==t.schedules.length)return null;
   tenants.push(t as unknown as TenantPlan);
  }
  if(new Set(tenants.map(t=>t.id)).size!==2||new Set(tenants.map(t=>t.slug)).size!==2||new Set(tenants.flatMap(t=>t.schedules.map(s=>s.programmeId))).size!==tenants.reduce((n,t)=>n+t.schedules.length,0))return null;
  let rosterReviews: RosterPair[]|undefined;
  if(roster){
   if(!Array.isArray(value.rosterReviews)||value.rosterReviews.length!==(bulk?10:3))return null;
   rosterReviews=[];
   for(const pair of value.rosterReviews){
    if(!exact(pair,["tenantId","tenantSlug","applicantSubjectId","reviewerSubjectId","reviewerMembershipId"])||!isUuid(pair.tenantId)||typeof pair.tenantSlug!=="string"||!isUuid(pair.applicantSubjectId)||!isUuid(pair.reviewerSubjectId)||!isUuid(pair.reviewerMembershipId)||!tenants.some(t=>t.id===pair.tenantId&&t.slug===pair.tenantSlug)||!value.subjects.includes(pair.applicantSubjectId)||value.subjects.includes(pair.reviewerSubjectId)||value.subjects.includes(pair.reviewerMembershipId)||pair.reviewerSubjectId===pair.reviewerMembershipId)return null;
    rosterReviews.push(pair as RosterPair);
   }
   const ids=rosterReviews.flatMap(p=>[p.applicantSubjectId,p.reviewerSubjectId,p.reviewerMembershipId]);
   if(new Set(rosterReviews.map(p=>p.tenantId)).size!==2)return null;
   if(bulk){
    if(new Set(rosterReviews.map(p=>p.applicantSubjectId)).size!==10)return null;
    const reviewers=tenants.map(t=>{const members=rosterReviews!.filter(p=>p.tenantId===t.id);return members.length===5&&members.every(p=>p.reviewerSubjectId===members[0].reviewerSubjectId&&p.reviewerMembershipId===members[0].reviewerMembershipId)?[members[0].reviewerSubjectId,members[0].reviewerMembershipId]:[]});
    if(reviewers.some(r=>r.length!==2)||new Set(reviewers.flat()).size!==4)return null;
   }else if(new Set(ids).size!==ids.length)return null;
  }
  let catalogueAdmins:CatalogueAdmin[]|undefined;
  if(catalogue){
   if(!Array.isArray(value.catalogueAdmins)||value.catalogueAdmins.length!==2)return null;
   catalogueAdmins=[];
   for(const admin of value.catalogueAdmins){
    if(!exact(admin,["tenantId","tenantSlug","adminSubjectId","adminMembershipId"])||!isUuid(admin.tenantId)||typeof admin.tenantSlug!=="string"||!isUuid(admin.adminSubjectId)||!isUuid(admin.adminMembershipId)||!tenants.some(t=>t.id===admin.tenantId&&t.slug===admin.tenantSlug)||value.subjects.includes(admin.adminSubjectId)||value.subjects.includes(admin.adminMembershipId)||admin.adminSubjectId===admin.adminMembershipId)return null;
    catalogueAdmins.push(admin as CatalogueAdmin);
   }
   const identities=catalogueAdmins.flatMap(a=>[a.adminSubjectId,a.adminMembershipId]);if(new Set(catalogueAdmins.map(a=>a.tenantId)).size!==2||new Set(identities).size!==4)return null;
  }
  const plan:PendingPlan={subjects:value.subjects,tenants,...(rosterReviews?{rosterReviews}:{}),...(catalogueAdmins?{catalogueAdmins}:{})};return {origin:origin.origin,plan,claimEnabled:!!claim||!!bulk,catalogueEnabled:!!catalogue,bulkEnabled:!!bulk,onboarding:false,governance:false};
 }catch{return null;}
}
/** Current server-owned synthetic engineering account only; tenant choice is not membership. */
export async function localPendingMembershipActor(requestHeaders:Headers){
 try{
  const fixture=localPendingMembershipFixture();if(!fixture||requestHeaders.get("host")!==new URL(fixture.origin).host)return null;
  const {getAuth}=await import("@/server/auth/auth");const auth=getAuth();if(!auth)return null;
  const current=await auth.api.getSession({headers:requestHeaders,query:{disableCookieCache:true}});
  if(!current||!fixture.plan.subjects.includes(current.user.id)||!current.user.email.endsWith("@example.invalid")||!current.user.emailVerified||current.session.userId!==current.user.id||typeof current.session.id!=="string"||!current.session.id)return null;
  const pair=fixture.bulkEnabled||fixture.governance?fixture.plan.rosterReviews?.find(p=>p.applicantSubjectId===current.user.id):null;
   if((fixture.bulkEnabled||fixture.governance)&&!pair)return null;
   if(fixture.onboarding){
     const {db}=await import("@/server/db/client");
     const {localOnboardingApplicantScope}=await import("./local-onboarding-scope");
     const boundTenant=await localOnboardingApplicantScope(db,current.user.id,current.session.id);if(!boundTenant)return null;
     const plan={...fixture.plan,tenants:fixture.plan.tenants.filter(t=>t.id===boundTenant.tenantId&&t.slug===boundTenant.tenantSlug)};
     if(plan.tenants.length!==1)return null;
     return {subjectId:current.user.id,sessionId:current.session.id,plan,catalogueEnabled:false,boundTenant};
    }
    const plan=pair?{...fixture.plan,tenants:fixture.plan.tenants.filter(t=>t.id===pair.tenantId)}:fixture.plan;
   return {subjectId:current.user.id,sessionId:current.session.id,plan,catalogueEnabled:fixture.catalogueEnabled};
 }catch{return null;}
}
