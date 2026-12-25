import "server-only";
import {randomUUID} from "node:crypto";
import {and,eq,sql} from "drizzle-orm";
import type {TrustedRequestContext} from "@/domain/authorization/trusted-request-context";
import {isUuid} from "@/domain/identifiers/uuid";
import {parseAssuranceLevel} from "@/domain/authorization/assurance-level";
import {
  createSponsorshipDraft,editSponsorshipDraft,normalizeSponsorDestination,parseSponsorshipMaterial,
  type SponsorshipMaterial,type SponsorshipPlacement,
} from "@/domain/sponsorship/sponsorship";
import type {CampusHubDatabase} from "@/server/db/client";
import {campuses,memberships,sponsorPlacements,sponsors,tenantModuleStates,tenants} from "@/server/db/schema";

// Unexposed LOCAL Sponsor/draft transaction source. The Product capability
// names here are FEATURE-PRIVATE conceptual names, NOT persisted Capability or
// a grant/production A6 writer. No default ports, service factory or transport.
type Database=Pick<CampusHubDatabase,"transaction">;
type Transaction=Parameters<Parameters<CampusHubDatabase["transaction"]>[0]>[0];
type SponsorRow=typeof sponsors.$inferSelect;
type PlacementRow=typeof sponsorPlacements.$inferSelect;
type Operation="sponsor.create"|"sponsor.change"|"placement.create"|"placement.change";
type ConceptualCapability="sponsor.manage"|"sponsor.placement_create";
type ResourceType="sponsor"|"placement";
type Scope=Readonly<{tenantId:string;membershipId:string;identitySubjectId:string}>;
export type SyntheticAuthorityRequest=Readonly<Scope & {
  operation:Operation;capability:ConceptualCapability;resourceType:ResourceType;resourceId:string;
  phase:"initial"|"final";
}>;
export type SyntheticSaveAttempt=Readonly<{id:string;tenantId:string;placementId:string;version:number;material:SponsorshipMaterial;startedAt:string}>;
type AuditFacts=Readonly<{action:"created"|"changed";version:number}>|
  Readonly<{action:"draft_created"|"draft_changed";lifecycle:"draft";version:number}>;
export type SyntheticSponsorshipAudit=Readonly<{
  tenantId:string;actorMembershipId:string;resourceType:ResourceType;resourceId:string;resourceVersion:number;
  eventType:"sponsor.created"|"sponsor.changed"|"placement.draft_created"|"placement.draft_changed";
  occurredAt:string;eventFacts:AuditFacts;
}>;
/** Mandatory server-only ports. Synthetic test implementation only. The actual
 * authorizer must lock current precise term/grant/MFA evidence in this same
 * transaction, policy port must read already available evidence (no remote
 * work under locks), audit append must be the SAME transaction and return its
 * exact receipt. No client facts, fallback grants, production A6 or provider. */
export type SyntheticSponsorshipPorts=Readonly<{
  readAuthority:(transaction:Transaction,request:SyntheticAuthorityRequest)=>Promise<unknown>;
  readSavePolicy:(transaction:Transaction,request:SyntheticSaveAttempt)=>Promise<unknown>;
  appendAudit:(transaction:Transaction,event:SyntheticSponsorshipAudit)=>Promise<unknown>;
}>;
type Failure="INVALID_INPUT"|"DENIED"|"VERSION_CONFLICT"|"INVALID_STATE"|"POLICY_BLOCKED"|"UNAVAILABLE";
export type SponsorshipDraftOutcome=
  | Readonly<{kind:Failure}>
  | Readonly<{kind:"CREATED"|"CHANGED"|"NO_CHANGE";resourceType:ResourceType;id:string;version:number}>;
const failure=(kind:Failure):SponsorshipDraftOutcome=>({kind});
const result=(kind:"CREATED"|"CHANGED"|"NO_CHANGE",resourceType:ResourceType,id:string,version:number):SponsorshipDraftOutcome=>({kind,resourceType,id,version});
const maxVersion=2147483647;
const record=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>record(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(x,k));
const version=(x:unknown):x is number=>typeof x==="number"&&Number.isInteger(x)&&x>=1&&x<=maxVersion;
const instant=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const badText=/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
function label(x:unknown,max:number):string|null{
  return typeof x==="string"&&x.length<=max&&!badText.test(x)?x.trim()||null:null;
}
type SponsorFields=Readonly<{name:string;category:string}>;
function sponsorFields(x:Record<string,unknown>):SponsorFields|null{
  const name=label(x.name,120);
  if(!name||typeof x.category!=="string"||! /^[a-z0-9][a-z0-9-]{0,63}$/.test(x.category))return null;
  return {name,category:x.category};
}
type DraftFields=Pick<SponsorshipMaterial,"title"|"creativeRef"|"ctaLabel"|"destinationUrl"|"audience"|"startsAt"|"endsAt">;
const draftKeys=["title","creativeRef","ctaLabel","destinationUrl","audience","startsAt","endsAt"] as const;
function draftFields(x:Record<string,unknown>):DraftFields|null{
  const title=label(x.title,160),ctaLabel=label(x.ctaLabel,60),destinationUrl=normalizeSponsorDestination(x.destinationUrl);
  const audience=x.audience;
  const parsedAudience=exact(audience,["kind"])&&audience.kind==="university"?({kind:"university"} as const):
    exact(audience,["kind","campusId"])&&audience.kind==="campus"&&isUuid(audience.campusId)?({kind:"campus",campusId:audience.campusId} as const):null;
  if(!title||!ctaLabel||!destinationUrl||!parsedAudience||!isUuid(x.creativeRef)||!instant(x.startsAt)||!instant(x.endsAt)||Date.parse(x.startsAt)>=Date.parse(x.endsAt))return null;
  return {title,creativeRef:x.creativeRef,ctaLabel,destinationUrl,audience:parsedAudience,startsAt:x.startsAt,endsAt:x.endsAt};
}
function scopeOf(context:TrustedRequestContext):Scope|null{
  if(!exact(context,["identitySubjectId","tenantId","tenantStatus","membershipId","assuranceLevel","membershipStatus"])||
    !isUuid(context.tenantId)||!isUuid(context.membershipId)||typeof context.identitySubjectId!=="string"||
    !context.identitySubjectId.trim()||context.tenantStatus!=="active"||context.membershipStatus!=="verified"||
    !parseAssuranceLevel(context.assuranceLevel))return null;
  return Object.freeze({tenantId:context.tenantId,membershipId:context.membershipId,identitySubjectId:context.identitySubjectId});
}
function portsValid(ports:unknown):ports is SyntheticSponsorshipPorts{
  return record(ports)&&typeof ports.readAuthority==="function"&&typeof ports.readSavePolicy==="function"&&typeof ports.appendAudit==="function";
}
async function transact(db:Database,work:(tx:Transaction)=>Promise<SponsorshipDraftOutcome>):Promise<SponsorshipDraftOutcome>{
  try{return await db.transaction(tx=>work(tx))}
  catch{return failure("UNAVAILABLE")} // Any exception after mutation must roll back; no raw error/port data.
}
async function dbClock(tx:Transaction):Promise<Date>{
  const rows=(await tx.execute(sql`select clock_timestamp() AS at`)).rows;
  const raw=rows.length===1?rows[0]?.at:null;
  // Installed node-postgres Drizzle raw execution may return timestamptz as
  // text (unlike modeled Date columns). Parse only the exact DB result.
  const at=raw instanceof Date?raw:typeof raw==="string"?new Date(raw):null;
  if(!at||!Number.isFinite(at.getTime()))throw Error("Unavailable authoritative clock");
  return at;
}
async function lockScope(tx:Transaction,s:Scope):Promise<boolean>{
  // Exclusive Tenant first, same serialization as existing A6 chain; module
  // and membership scope rechecked in this transaction, not context hints.
  const tenant=await tx.select({id:tenants.id,status:tenants.status}).from(tenants)
    .where(eq(tenants.id,s.tenantId)).for("update");
  if(tenant.length!==1||tenant[0]?.id!==s.tenantId||tenant[0].status!=="active")return false;
  const moduleRows=await tx.select({tenantId:tenantModuleStates.tenantId,module:tenantModuleStates.module,enabled:tenantModuleStates.enabled})
    .from(tenantModuleStates).where(and(eq(tenantModuleStates.tenantId,s.tenantId),eq(tenantModuleStates.module,"sponsorship"))).for("share");
  if(moduleRows.length!==1||moduleRows[0]?.tenantId!==s.tenantId||moduleRows[0].module!=="sponsorship"||moduleRows[0].enabled!==true)return false;
  const member=await tx.select({id:memberships.id,tenantId:memberships.tenantId,identity:memberships.identitySubjectId,lifecycle:memberships.lifecycle})
    .from(memberships).where(and(eq(memberships.tenantId,s.tenantId),eq(memberships.id,s.membershipId),eq(memberships.identitySubjectId,s.identitySubjectId))).for("share");
  return member.length===1&&member[0]?.tenantId===s.tenantId&&member[0].id===s.membershipId&&
    member[0].identity===s.identitySubjectId&&member[0].lifecycle==="verified";
}
function requestFor(s:Scope,operation:Operation,resourceId:string,phase:SyntheticAuthorityRequest["phase"]):SyntheticAuthorityRequest{
  const isSponsor=operation==="sponsor.create"||operation==="sponsor.change";
  return Object.freeze({...s,operation,capability:isSponsor?"sponsor.manage":"sponsor.placement_create",
    resourceType:isSponsor?"sponsor":"placement",resourceId,phase});
}
type CurrentAuthority=Readonly<{termId:string;grantId:string;sessionId:string;termStartsAt:string;termEndsAt:string;grantExpiresAt:string;
  sessionCreatedAt:string;mfaVerifiedAt:string;sessionExpiresAt:string}>;
function authorityAt(proof:CurrentAuthority,now:Date):boolean{
  const at=now.getTime();
  return Date.parse(proof.termStartsAt)<=at&&at<Date.parse(proof.termEndsAt)&&at<Date.parse(proof.grantExpiresAt)&&
    proof.mfaVerifiedAt===proof.sessionCreatedAt&&Date.parse(proof.mfaVerifiedAt)<=at&&at<Date.parse(proof.sessionExpiresAt);
}
async function authority(tx:Transaction,req:SyntheticAuthorityRequest,ports:SyntheticSponsorshipPorts):Promise<CurrentAuthority|null>{
  const fact=await ports.readAuthority(tx,req);
  if(!exact(fact,["tenantId","membershipId","identitySubjectId","operation","capability","resourceType","resourceId","phase","module","role",
    "termId","termStatus","termStartsAt","termEndsAt","grantId","grantExpiresAt","grantRevokedAt","sessionId","sessionCreatedAt","mfaVerifiedAt","sessionExpiresAt","mfaCurrent"])||
    fact.tenantId!==req.tenantId||fact.membershipId!==req.membershipId||fact.identitySubjectId!==req.identitySubjectId||
    fact.operation!==req.operation||fact.capability!==req.capability||fact.resourceType!==req.resourceType||fact.resourceId!==req.resourceId||fact.phase!==req.phase||
    fact.module!=="sponsorship"||fact.role!=="guild_administrator"||!isUuid(fact.termId)||fact.termStatus!=="active"||
    !instant(fact.termStartsAt)||!instant(fact.termEndsAt)||!isUuid(fact.grantId)||!instant(fact.grantExpiresAt)||fact.grantRevokedAt!==null||
    typeof fact.sessionId!=="string"||!fact.sessionId||!instant(fact.sessionCreatedAt)||!instant(fact.mfaVerifiedAt)||
    !instant(fact.sessionExpiresAt)||fact.mfaCurrent!==true)return null;
  const proof={termId:fact.termId,grantId:fact.grantId,sessionId:fact.sessionId,termStartsAt:fact.termStartsAt,termEndsAt:fact.termEndsAt,
    grantExpiresAt:fact.grantExpiresAt,sessionCreatedAt:fact.sessionCreatedAt,mfaVerifiedAt:fact.mfaVerifiedAt,sessionExpiresAt:fact.sessionExpiresAt};
  return authorityAt(proof,await dbClock(tx))?proof:null;
}
async function finalAuthority(tx:Transaction,req:SyntheticAuthorityRequest,initial:CurrentAuthority,ports:SyntheticSponsorshipPorts){
  if(!await lockScope(tx,req))return null;
  const final=await authority(tx,Object.freeze({...req,phase:"final"}),ports);
  if(!final||final.termId!==initial.termId||final.grantId!==initial.grantId||final.sessionId!==initial.sessionId)return null;
  const now=await dbClock(tx);
  return authorityAt(final,now)?{proof:final,now}:null;
}
function auditFor(req:SyntheticAuthorityRequest,v:number,at:Date,created:boolean):SyntheticSponsorshipAudit{
  const eventType=req.resourceType==="sponsor"?(created?"sponsor.created":"sponsor.changed"):
    (created?"placement.draft_created":"placement.draft_changed");
  const eventFacts:AuditFacts=req.resourceType==="sponsor"?Object.freeze({action:created?"created":"changed",version:v}):
    Object.freeze({action:created?"draft_created":"draft_changed",lifecycle:"draft",version:v});
  return Object.freeze({tenantId:req.tenantId,actorMembershipId:req.membershipId,resourceType:req.resourceType,
    resourceId:req.resourceId,resourceVersion:v,eventType,occurredAt:at.toISOString(),eventFacts});
}
async function audit(tx:Transaction,ports:SyntheticSponsorshipPorts,event:SyntheticSponsorshipAudit,proof:CurrentAuthority,policyExpiresAt?:string){
  const receipt=await ports.appendAudit(tx,event);
  if(!exact(receipt,Object.keys(event))||receipt.tenantId!==event.tenantId||receipt.actorMembershipId!==event.actorMembershipId||
    receipt.resourceType!==event.resourceType||receipt.resourceId!==event.resourceId||receipt.resourceVersion!==event.resourceVersion||
    receipt.eventType!==event.eventType||receipt.occurredAt!==event.occurredAt||!exact(receipt.eventFacts,Object.keys(event.eventFacts))||
    Object.entries(event.eventFacts).some(([key,value])=>(receipt.eventFacts as Record<string,unknown>)[key]!==value))
    throw Error("Synthetic audit receipt mismatch");
  // Ports must keep exact authority rows locked and append locally in tx. Even
  // a late expiry while an audit insert waits aborts both business and marker.
  const at=await dbClock(tx);
  if(!authorityAt(proof,at)||(policyExpiresAt!==undefined&&Date.parse(policyExpiresAt)<=at.getTime()))
    throw Error("Synthetic evidence expired before transaction completion");
}
async function lockedSponsor(tx:Transaction,s:Scope,id:string,write=false):Promise<SponsorRow|null>{
  const rows=await tx.select().from(sponsors).where(and(eq(sponsors.tenantId,s.tenantId),eq(sponsors.id,id))).for(write?"update":"share");
  return rows.length===1&&rows[0]?.tenantId===s.tenantId&&rows[0].id===id?rows[0]:null;
}
async function targetCampus(tx:Transaction,s:Scope,a:DraftFields["audience"]):Promise<{tenantId:string;campusId:string;active:true}|null>{
  if(a.kind==="university")return null;
  const rows=await tx.select({id:campuses.id,tenantId:campuses.tenantId,status:campuses.status}).from(campuses)
    .where(and(eq(campuses.tenantId,s.tenantId),eq(campuses.id,a.campusId))).for("share");
  return rows.length===1&&rows[0]?.tenantId===s.tenantId&&rows[0].id===a.campusId&&rows[0].status==="active"?
    {tenantId:s.tenantId,campusId:a.campusId,active:true}:null;
}
function sameTime(x:Date,at:Date){return x instanceof Date&&x.getTime()===at.getTime()}
function verifySponsor(rows:SponsorRow[],s:Scope,id:string,v:number,fields:SponsorFields,at:Date,createdAt:Date){
  const row=rows[0];
  if(rows.length!==1||!row||row.tenantId!==s.tenantId||row.id!==id||row.version!==v||row.name!==fields.name||row.category!==fields.category||
    !sameTime(row.updatedAt,at)||!sameTime(row.createdAt,createdAt))throw Error("Unexpected Sponsor write result");
}
export async function createSponsor(db:Database,context:TrustedRequestContext,input:unknown,ports:SyntheticSponsorshipPorts):Promise<SponsorshipDraftOutcome>{
  if(!exact(input,["name","category"]))return failure("INVALID_INPUT");
  const fields=sponsorFields(input);if(!fields)return failure("INVALID_INPUT");
  const scope=scopeOf(context);if(!scope||!portsValid(ports))return failure("DENIED");
  const id=randomUUID(),req=requestFor(scope,"sponsor.create",id,"initial");
  return transact(db,async tx=>{
    if(!await lockScope(tx,scope))return failure("DENIED");
    const initial=await authority(tx,req,ports);if(!initial)return failure("DENIED");
    const final=await finalAuthority(tx,req,initial,ports);if(!final)return failure("DENIED");
    const rows=await tx.insert(sponsors).values({id,tenantId:scope.tenantId,version:1,...fields,createdAt:final.now,updatedAt:final.now}).returning();
    verifySponsor(rows,scope,id,1,fields,final.now,final.now);
    await audit(tx,ports,auditFor(req,1,final.now,true),final.proof);
    return result("CREATED","sponsor",id,1);
  });
}
export async function changeSponsor(db:Database,context:TrustedRequestContext,input:unknown,ports:SyntheticSponsorshipPorts):Promise<SponsorshipDraftOutcome>{
  if(!exact(input,["sponsorId","expectedVersion","name","category"])||!isUuid(input.sponsorId)||!version(input.expectedVersion))return failure("INVALID_INPUT");
  const fields=sponsorFields(input);if(!fields)return failure("INVALID_INPUT");
  const scope=scopeOf(context);if(!scope||!portsValid(ports))return failure("DENIED");
  const id=input.sponsorId,expectedVersion=input.expectedVersion,req=requestFor(scope,"sponsor.change",id,"initial");
  return transact(db,async tx=>{
    if(!await lockScope(tx,scope))return failure("DENIED");
    const initial=await authority(tx,req,ports);if(!initial)return failure("DENIED");
    const old=await lockedSponsor(tx,scope,id,true);if(!old)return failure("DENIED");
    const final=await finalAuthority(tx,req,initial,ports);if(!final)return failure("DENIED");
    if(old.version!==expectedVersion)return failure("VERSION_CONFLICT");
    if(old.name===fields.name&&old.category===fields.category)return result("NO_CHANGE","sponsor",id,old.version);
    if(old.version===maxVersion)return failure("INVALID_STATE");
    const rows=await tx.update(sponsors).set({...fields,version:old.version+1,updatedAt:final.now})
      .where(and(eq(sponsors.tenantId,scope.tenantId),eq(sponsors.id,id),eq(sponsors.version,old.version))).returning();
    verifySponsor(rows,scope,id,old.version+1,fields,final.now,old.createdAt);
    await audit(tx,ports,auditFor(req,old.version+1,final.now,false),final.proof);
    return result("CHANGED","sponsor",id,old.version+1);
  });
}
function materialFor(scope:Scope,id:string,sponsor:SponsorRow,fields:DraftFields):SponsorshipMaterial|null{
  return parseSponsorshipMaterial({tenantId:scope.tenantId,placementId:id,sponsorId:sponsor.id,sponsorVersion:sponsor.version,
    sponsorName:sponsor.name,category:sponsor.category,...fields,slot:"discover"});
}
function rowMaterial(row:PlacementRow):SponsorshipMaterial|null{
  return parseSponsorshipMaterial({tenantId:row.tenantId,placementId:row.id,sponsorId:row.sponsorId,sponsorVersion:row.sponsorVersion,
    sponsorName:row.sponsorName,category:row.category,title:row.title,creativeRef:row.creativeRef,ctaLabel:row.ctaLabel,
    destinationUrl:row.destinationUrl,slot:row.slot,audience:row.audience==="campus"?{kind:"campus",campusId:row.campusId}:
      row.audience==="university"&&row.campusId===null?{kind:"university"}:null,
    startsAt:row.startsAt.toISOString(),endsAt:row.endsAt.toISOString()});
}
async function policyEvidence(tx:Transaction,ports:SyntheticSponsorshipPorts,material:SponsorshipMaterial,v:number){
  const attempt:SyntheticSaveAttempt=Object.freeze({id:randomUUID(),tenantId:material.tenantId,placementId:material.placementId,
    version:v,material,startedAt:(await dbClock(tx)).toISOString()});
  const e=await ports.readSavePolicy(tx,attempt);
  if(!exact(e,["attemptId","currentPolicyVersion","policy"])||e.attemptId!==attempt.id||!record(e.policy)||
    !instant(e.policy.checkedAt)||!instant(e.policy.expiresAt)||Date.parse(e.policy.checkedAt)<Date.parse(attempt.startedAt))return null;
  // Pure domain revalidates exact Tenant/placement/version/material/purpose,
  // current policy revision, classification, prohibited union and final clock.
  return {currentPolicyVersion:e.currentPolicyVersion,policy:structuredClone(e.policy),expiresAt:e.policy.expiresAt};
}
function syntheticFacts(s:Scope,id:string,v:number,sponsor:SponsorRow,campus:Awaited<ReturnType<typeof targetCampus>>,e:NonNullable<Awaited<ReturnType<typeof policyEvidence>>>){
  return {
    actor:{tenantId:s.tenantId,placementId:id,version:v,actorId:s.membershipId,tenantActive:true,moduleEnabled:true,currentGuildAdmin:true,
      currentTerm:true,mfaCurrent:true,sensitiveReauthCurrent:false,currentCapabilities:["sponsor.placement_create"]},
    policy:{currentPolicyVersion:e.currentPolicyVersion,policy:e.policy,sponsorRecord:{tenantId:sponsor.tenantId,sponsorId:sponsor.id,
      sponsorVersion:sponsor.version,sponsorName:sponsor.name,category:sponsor.category},targetCampus:campus},
  };
}
function persistedMaterial(m:SponsorshipMaterial){
  return {sponsorId:m.sponsorId,sponsorVersion:m.sponsorVersion,sponsorName:m.sponsorName,category:m.category,title:m.title,
    creativeRef:m.creativeRef,ctaLabel:m.ctaLabel,destinationUrl:m.destinationUrl,slot:m.slot,audience:m.audience.kind,
    campusId:m.audience.kind==="campus"?m.audience.campusId:null,startsAt:new Date(m.startsAt),endsAt:new Date(m.endsAt)};
}
function verifyPlacement(rows:PlacementRow[],state:SponsorshipPlacement,at:Date,createdAt:Date){
  const row=rows[0],material=state.material;
  if(rows.length!==1||!row||row.tenantId!==material.tenantId||row.id!==material.placementId||row.lifecycle!=="draft"||
    row.version!==state.version||row.creatorMembershipId!==state.creatorId||JSON.stringify(rowMaterial(row))!==JSON.stringify(material)||
    row.approvedByMembershipId!==null||row.approvalDraftVersion!==null||row.approvedVersion!==null||row.approvalPolicyVersion!==null||
    row.approvalPolicyCheckedAt!==null||row.approvalPolicyExpiresAt!==null||row.approvedAt!==null||row.complianceAffirmed!==false||
    row.suspendedByMembershipId!==null||row.suspendedAt!==null||!sameTime(row.updatedAt,at)||!sameTime(row.createdAt,createdAt))
    throw Error("Unexpected Placement draft result");
}
export async function createSponsorPlacementDraft(db:Database,context:TrustedRequestContext,input:unknown,ports:SyntheticSponsorshipPorts):Promise<SponsorshipDraftOutcome>{
  if(!exact(input,["sponsorId",...draftKeys])||!isUuid(input.sponsorId))return failure("INVALID_INPUT");
  const fields=draftFields(input);if(!fields)return failure("INVALID_INPUT");
  const scope=scopeOf(context);if(!scope||!portsValid(ports))return failure("DENIED");
  const id=randomUUID(),sponsorId=input.sponsorId,req=requestFor(scope,"placement.create",id,"initial");
  return transact(db,async tx=>{
    if(!await lockScope(tx,scope))return failure("DENIED");
    const initial=await authority(tx,req,ports);if(!initial)return failure("DENIED");
    const sponsor=await lockedSponsor(tx,scope,sponsorId);if(!sponsor)return failure("DENIED");
    const campus=await targetCampus(tx,scope,fields.audience);if(fields.audience.kind==="campus"&&!campus)return failure("DENIED");
    const material=materialFor(scope,id,sponsor,fields);if(!material)return failure("INVALID_INPUT");
    const e=await policyEvidence(tx,ports,material,1);
    const final=await finalAuthority(tx,req,initial,ports);if(!final)return failure("DENIED");
    if(!e)return failure("POLICY_BLOCKED");
    const facts=syntheticFacts(scope,id,1,sponsor,campus,e),proposal=createSponsorshipDraft(material,facts.actor,facts.policy,final.now);
    if(proposal.status!=="OK")return failure(proposal.status);
    const rows=await tx.insert(sponsorPlacements).values({id,tenantId:scope.tenantId,creatorMembershipId:scope.membershipId,
      ...persistedMaterial(proposal.placement.material),version:1,lifecycle:"draft",createdAt:final.now,updatedAt:final.now}).returning();
    verifyPlacement(rows,proposal.placement,final.now,final.now);
    await audit(tx,ports,auditFor(req,1,final.now,true),final.proof,e.expiresAt);
    return result("CREATED","placement",id,1);
  });
}
export async function changeSponsorPlacementDraft(db:Database,context:TrustedRequestContext,input:unknown,ports:SyntheticSponsorshipPorts):Promise<SponsorshipDraftOutcome>{
  if(!exact(input,["placementId","expectedVersion",...draftKeys])||!isUuid(input.placementId)||!version(input.expectedVersion))return failure("INVALID_INPUT");
  const fields=draftFields(input);if(!fields)return failure("INVALID_INPUT");
  const scope=scopeOf(context);if(!scope||!portsValid(ports))return failure("DENIED");
  const id=input.placementId,expectedVersion=input.expectedVersion,req=requestFor(scope,"placement.change",id,"initial");
  return transact(db,async tx=>{
    if(!await lockScope(tx,scope))return failure("DENIED");
    const initial=await authority(tx,req,ports);if(!initial)return failure("DENIED");
    // Scoped minimal reference only, so physical lock order stays Sponsor,
    // target Campus, then Placement. Rebind reference after final row lock.
    const references=await tx.select({sponsorId:sponsorPlacements.sponsorId}).from(sponsorPlacements)
      .where(and(eq(sponsorPlacements.tenantId,scope.tenantId),eq(sponsorPlacements.id,id)));
    if(references.length!==1||!isUuid(references[0]?.sponsorId))return failure("DENIED");
    const sponsor=await lockedSponsor(tx,scope,references[0].sponsorId);if(!sponsor)return failure("DENIED");
    const campus=await targetCampus(tx,scope,fields.audience);if(fields.audience.kind==="campus"&&!campus)return failure("DENIED");
    const locked=await tx.select().from(sponsorPlacements).where(and(eq(sponsorPlacements.tenantId,scope.tenantId),eq(sponsorPlacements.id,id))).for("update");
    const old=locked[0];if(locked.length!==1||!old||old.id!==id||old.tenantId!==scope.tenantId||old.sponsorId!==sponsor.id)return failure("DENIED");
    if(old.version!==expectedVersion||old.lifecycle!=="draft"||old.version===maxVersion){
      // A stale/conflict result still reveals an own resource classification.
      // Recheck current authority after the physical lock before disclosing it.
      if(!await finalAuthority(tx,req,initial,ports))return failure("DENIED");
      return failure(old.version!==expectedVersion?"VERSION_CONFLICT":"INVALID_STATE");
    }
    const before=rowMaterial(old),material=materialFor(scope,id,sponsor,fields);
    if(!before||!material)return failure("INVALID_INPUT");
    const e=await policyEvidence(tx,ports,material,old.version+1);
    const final=await finalAuthority(tx,req,initial,ports);if(!final)return failure("DENIED");
    if(!e)return failure("POLICY_BLOCKED");
    const facts=syntheticFacts(scope,id,old.version,sponsor,campus,e);
    const proposal=editSponsorshipDraft({version:old.version,creatorId:old.creatorMembershipId,lifecycle:"draft",material:before,approval:null},
      expectedVersion,material,facts.actor,facts.policy,final.now);
    if(proposal.status!=="OK")return failure(proposal.status);
    // Even identical valid placement material increments per reviewed domain;
    // do not invent a no-op rule for placement (Sponsor unchanged is different).
    const next=proposal.placement,rows=await tx.update(sponsorPlacements).set({...persistedMaterial(next.material),version:next.version,updatedAt:final.now})
      .where(and(eq(sponsorPlacements.tenantId,scope.tenantId),eq(sponsorPlacements.id,id),eq(sponsorPlacements.sponsorId,sponsor.id),
        eq(sponsorPlacements.lifecycle,"draft"),eq(sponsorPlacements.version,old.version))).returning();
    verifyPlacement(rows,next,final.now,old.createdAt);
    await audit(tx,ports,auditFor(req,next.version,final.now,false),final.proof,e.expiresAt);
    return result("CHANGED","placement",id,next.version);
  });
}
