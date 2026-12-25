import "server-only";
import { isIP } from "node:net";
import { isUuid } from "@/domain/identifiers/uuid";

/**
 * Unexposed FG14 synthetic contract. These inputs describe current facts from a
 * future independently authorized, transaction-bound source. Neither their shape,
 * a boolean, a TS type, a policy revision nor this decision creates authority.
 * No actual provider, grant, metric, route, network lookup or persistence here.
 */
type Audience = Readonly<{kind:"university"}> | Readonly<{kind:"campus";campusId:string}>;
export type SponsorshipMaterial = Readonly<{
  tenantId:string; placementId:string; sponsorId:string; sponsorVersion:number;
  sponsorName:string; category:string; title:string; creativeRef:string;
  ctaLabel:string; destinationUrl:string; slot:"discover"; audience:Audience;
  startsAt:string; endsAt:string;
}>;
type Approval = Readonly<{
  actorId:string; draftVersion:number; approvedVersion:number; policyVersion:string;
  approvedAt:string; policyCheckedAt:string; policyExpiresAt:string; material:SponsorshipMaterial;
}>;
export type SponsorshipPlacement = Readonly<{
  version:number; creatorId:string; lifecycle:"draft"|"approved"|"suspended";
  material:SponsorshipMaterial; approval:Approval|null;
}>;
type Failure = "DENIED"|"INVALID_INPUT"|"INVALID_STATE"|"VERSION_CONFLICT"|"POLICY_BLOCKED";
type Decision = {status:"OK";placement:SponsorshipPlacement}|{status:Failure};
type Purpose = "save"|"approve"|"serve"|"click";
type Action = "create"|"approve"|"suspend";
const maxVersion = 2147483647;
const capability = {
  create:"sponsor.placement_create",
  approve:"sponsor.placement_approve",
  suspend:"sponsor.placement_suspend",
} as const;
// Canonical codes for the frozen minimum prohibitions, not a complete policy
// taxonomy or live source. Trusted current classification is always required.
const mandatoryProhibited = [
  "gambling","sports-betting","alcohol","tobacco","vaping","predatory-lending",
  "unlicensed-lending","get-rich-quick","academic-fraud","essay-services","adult-content",
  "unsafe-medical-claims","unlicensed-medical-claims","age-inappropriate-products",
  "recruitment-application-fees",
] as const;
const materialKeys = ["tenantId","placementId","sponsorId","sponsorVersion","sponsorName","category",
  "title","creativeRef","ctaLabel","destinationUrl","slot","audience","startsAt","endsAt"] as const;
const invalidText = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
const exact = (value:unknown, keys:readonly string[]):value is Record<string,unknown> =>
  value!==null && typeof value==="object" && !Array.isArray(value) &&
  Object.keys(value).length===keys.length && keys.every(key=>Object.prototype.hasOwnProperty.call(value,key));
const record = (value:unknown):value is Record<string,unknown> =>
  value!==null && typeof value==="object" && !Array.isArray(value);
const version = (value:unknown):value is number =>
  typeof value==="number" && Number.isInteger(value) && value>=1 && value<=maxVersion;
const code = (value:unknown):value is string =>
  typeof value==="string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
const policyVersion = (value:unknown):value is string =>
  typeof value==="string" && /^[A-Za-z0-9._-]{1,128}$/.test(value);
function text(value:unknown, limit:number):string|null {
  if(typeof value!=="string" || value.length>limit || invalidText.test(value))return null;
  return value.trim() || null;
}
function instant(value:unknown):value is string {
  if(typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))return false;
  const d=new Date(value);
  return Number.isFinite(d.getTime()) && d.toISOString()===value;
}
function clock(now:Date):boolean {return now instanceof Date && Number.isFinite(now.getTime());}
function ordinaryHostname(host:string):boolean {
  if(host.length>253 || isIP(host)!==0 || !host.includes(".") || host.endsWith("."))return false;
  const labels=host.split(".");
  if(!labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      !/[a-z]/.test(labels[labels.length-1]!))return false;
  return !["localhost","local","internal","lan","home","home.arpa","onion"].some(domain=>host===domain||host.endsWith("."+domain));
}
/** Static syntax only. No DNS, remote policy, redirect, safety or reputation claim. */
export function normalizeSponsorDestination(raw:unknown):string|null {
  if(typeof raw!=="string" || raw.length>2048 || !/^https:\/\//i.test(raw) ||
     /[\s\\\u0000-\u001f\u007f-\u009f]/u.test(raw) || invalidText.test(raw) ||
     /%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(raw))return null;
  const authority=raw.slice(8).split(/[/?#]/,1)[0]!;
  if(!authority || /[@%]/.test(authority) || (authority.includes(":") && !/^[^:]+:443$/.test(authority)))return null;
  try{
    const u=new URL(raw);
    if(u.protocol!=="https:" || u.username || u.password || u.port || !ordinaryHostname(u.hostname))return null;
    return u.href.length<=2048 ? u.href : null;
  }catch{return null;}
}
function audienceOf(value:unknown):Audience|null {
  if(exact(value,["kind"]) && value.kind==="university")return Object.freeze({kind:"university"});
  if(exact(value,["kind","campusId"]) && value.kind==="campus" && isUuid(value.campusId))
    return Object.freeze({kind:"campus",campusId:value.campusId});
  return null;
}
function sameAudience(left:Audience,right:unknown):boolean {
  const parsed=audienceOf(right);
  return parsed!==null && parsed.kind===left.kind &&
    (left.kind==="university" || (parsed.kind==="campus" && parsed.campusId===left.campusId));
}
export function parseSponsorshipMaterial(value:unknown):SponsorshipMaterial|null {
  if(!exact(value,materialKeys) || !isUuid(value.tenantId) || !isUuid(value.placementId) ||
    !isUuid(value.sponsorId) || !version(value.sponsorVersion) || !code(value.category) ||
    !isUuid(value.creativeRef) || value.slot!=="discover" || !instant(value.startsAt) ||
    !instant(value.endsAt) || Date.parse(value.endsAt)<=Date.parse(value.startsAt))return null;
  const sponsorName=text(value.sponsorName,120),title=text(value.title,160),ctaLabel=text(value.ctaLabel,60);
  const destinationUrl=normalizeSponsorDestination(value.destinationUrl),audience=audienceOf(value.audience);
  if(!sponsorName||!title||!ctaLabel||!destinationUrl||!audience)return null;
  return Object.freeze({
    tenantId:value.tenantId,placementId:value.placementId,sponsorId:value.sponsorId,sponsorVersion:value.sponsorVersion,
    sponsorName,category:value.category,title,creativeRef:value.creativeRef,ctaLabel,destinationUrl,
    slot:"discover",audience,startsAt:value.startsAt,endsAt:value.endsAt,
  });
}
function sameMaterial(left:SponsorshipMaterial,right:unknown):boolean {
  const parsed=parseSponsorshipMaterial(right);
  // Explicit order from the canonical parser, never caller object key order or an
  // unkeyed digest. Exact canonical fields, including immutable sponsor snapshot.
  return !!parsed && materialKeys.every(key=>key==="audience"
    ? sameAudience(left.audience,parsed.audience) : left[key]===parsed[key]);
}
function sponsorValid(material:SponsorshipMaterial,sponsor:unknown):boolean {
  return exact(sponsor,["tenantId","sponsorId","sponsorVersion","sponsorName","category"]) &&
    sponsor.tenantId===material.tenantId && sponsor.sponsorId===material.sponsorId &&
    sponsor.sponsorVersion===material.sponsorVersion && sponsor.sponsorName===material.sponsorName &&
    sponsor.category===material.category;
}
function targetValid(material:SponsorshipMaterial,target:unknown):boolean {
  if(material.audience.kind==="university")return target===null;
  return exact(target,["tenantId","campusId","active"]) && target.tenantId===material.tenantId &&
    target.campusId===material.audience.campusId && target.active===true;
}
function eligibleAudience(material:SponsorshipMaterial,v:number,observation:unknown):boolean {
  // OD09: only abstract reviewed-source statuses. No floor/count/comparison/default.
  return exact(observation,["tenantId","placementId","version","audience","status"]) &&
    observation.tenantId===material.tenantId && observation.placementId===material.placementId &&
    observation.version===v && sameAudience(material.audience,observation.audience) &&
    observation.status==="eligible";
}
function deniedCategoryList(value:unknown):value is string[] {
  return Array.isArray(value) && Array.from(value).every(code);
}
function deniedDomainList(value:unknown):value is string[] {
  return Array.isArray(value) && Array.from(value).every(host=>typeof host==="string" && ordinaryHostname(host));
}
type PolicyFact = Readonly<{policyVersion:string;checkedAt:string;expiresAt:string}>;
function currentPolicy(material:SponsorshipMaterial,v:number,purpose:Purpose,facts:unknown,now:Date):PolicyFact|null{
  if(!clock(now)||!record(facts)||!policyVersion(facts.currentPolicyVersion))return null;
  const e=facts.policy;
  if(!exact(e,["tenantId","placementId","version","purpose","material","policyVersion","checkedAt","expiresAt",
    "categoryStatus","creativeStatus","destinationStatus","platformProhibitedCategories","tenantProhibitedCategories",
    "platformProhibitedDomains","tenantProhibitedDomains"]) ||
    e.tenantId!==material.tenantId||e.placementId!==material.placementId||e.version!==v||e.purpose!==purpose||
    !sameMaterial(material,e.material)||e.policyVersion!==facts.currentPolicyVersion||
    !instant(e.checkedAt)||!instant(e.expiresAt)||Date.parse(e.checkedAt)>now.getTime()||
    Date.parse(e.expiresAt)<=now.getTime()||Date.parse(e.expiresAt)<=Date.parse(e.checkedAt)||
    e.categoryStatus!=="eligible"||e.creativeStatus!=="eligible"||e.destinationStatus!=="eligible"||
    !deniedCategoryList(e.platformProhibitedCategories)||!deniedCategoryList(e.tenantProhibitedCategories)||
    !deniedDomainList(e.platformProhibitedDomains)||!deniedDomainList(e.tenantProhibitedDomains))return null;
  if([...mandatoryProhibited,...e.platformProhibitedCategories,...e.tenantProhibitedCategories].includes(material.category))return null;
  const host=new URL(material.destinationUrl).hostname;
  if([...e.platformProhibitedDomains,...e.tenantProhibitedDomains].some(domain=>host===domain||host.endsWith("."+domain)))return null;
  return {policyVersion:facts.currentPolicyVersion,checkedAt:e.checkedAt,expiresAt:e.expiresAt};
}
function authorizedActor(material:SponsorshipMaterial,v:number,action:Action,a:unknown,creator?:string):string|null {
  if(!exact(a,["tenantId","placementId","version","actorId","tenantActive","moduleEnabled","currentGuildAdmin",
    "currentTerm","mfaCurrent","sensitiveReauthCurrent","currentCapabilities"]) ||
    a.tenantId!==material.tenantId||a.placementId!==material.placementId||a.version!==v||!isUuid(a.actorId)||
    a.tenantActive!==true||typeof a.moduleEnabled!=="boolean"||(action!=="suspend" && !a.moduleEnabled)||
    a.currentGuildAdmin!==true||a.currentTerm!==true||a.mfaCurrent!==true||
    typeof a.sensitiveReauthCurrent!=="boolean"||!Array.isArray(a.currentCapabilities)||
    !Array.from(a.currentCapabilities).every(value=>Object.values(capability).some(known=>known===value))||
    !a.currentCapabilities.includes(capability[action]))return null;
  if(action==="approve" && (!a.sensitiveReauthCurrent ||
    (a.actorId===creator && !a.currentCapabilities.includes(capability.create))))return null;
  return a.actorId;
}
function validApproval(value:unknown,material:SponsorshipMaterial):value is Approval {
  return exact(value,["actorId","draftVersion","approvedVersion","policyVersion","approvedAt",
    "policyCheckedAt","policyExpiresAt","material"]) && isUuid(value.actorId) &&
    version(value.draftVersion)&&version(value.approvedVersion)&&value.approvedVersion===value.draftVersion+1&&
    policyVersion(value.policyVersion)&&instant(value.approvedAt)&&instant(value.policyCheckedAt)&&instant(value.policyExpiresAt)&&
    Date.parse(value.policyCheckedAt)<=Date.parse(value.approvedAt)&&Date.parse(value.approvedAt)<Date.parse(value.policyExpiresAt)&&
    Date.parse(value.approvedAt)<Date.parse(material.endsAt)&&sameMaterial(material,value.material);
}
function parsePlacement(value:unknown):SponsorshipPlacement|null {
  if(!exact(value,["version","creatorId","lifecycle","material","approval"])||!version(value.version)||!isUuid(value.creatorId))return null;
  const material=parseSponsorshipMaterial(value.material);
  if(!material)return null;
  if(value.lifecycle==="draft" && value.approval===null)
    return Object.freeze({version:value.version,creatorId:value.creatorId,lifecycle:"draft",material,approval:null});
  if((value.lifecycle==="approved"||value.lifecycle==="suspended")&&validApproval(value.approval,material)&&
    value.version===value.approval.approvedVersion+(value.lifecycle==="suspended"?1:0)){
    const approval=Object.freeze({...value.approval,material});
    return Object.freeze({version:value.version,creatorId:value.creatorId,lifecycle:value.lifecycle,material,approval});
  }
  return null;
}
const failure = (status:Failure):Decision=>({status});
const success = (placement:SponsorshipPlacement):Decision=>({status:"OK",placement:Object.freeze(placement)});
export function createSponsorshipDraft(value:unknown,authority:unknown,facts:unknown,now:Date):Decision {
  const material=parseSponsorshipMaterial(value);
  if(!material||!clock(now))return failure("INVALID_INPUT");
  const actor=authorizedActor(material,1,"create",authority);
  if(!actor||!record(facts)||!sponsorValid(material,facts.sponsorRecord)||!targetValid(material,facts.targetCampus))return failure("DENIED");
  if(!currentPolicy(material,1,"save",facts,now))return failure("POLICY_BLOCKED");
  return success({version:1,creatorId:actor,lifecycle:"draft",material,approval:null});
}
export function editSponsorshipDraft(current:unknown,expectedVersion:number,value:unknown,authority:unknown,facts:unknown,now:Date):Decision{
  const state=parsePlacement(current);
  if(!state||!clock(now))return failure("INVALID_INPUT");
  const actor=authorizedActor(state.material,state.version,"create",authority);
  if(!actor)return failure("DENIED");
  if(expectedVersion!==state.version)return failure("VERSION_CONFLICT");
  if(state.lifecycle!=="draft"||state.version===maxVersion)return failure("INVALID_STATE");
  const material=parseSponsorshipMaterial(value);
  if(!material)return failure("INVALID_INPUT");
  if(material.tenantId!==state.material.tenantId||material.placementId!==state.material.placementId||
    material.sponsorId!==state.material.sponsorId||material.sponsorVersion<state.material.sponsorVersion||
    (material.sponsorVersion===state.material.sponsorVersion&&
      (material.sponsorName!==state.material.sponsorName||material.category!==state.material.category))||
    !record(facts)||!sponsorValid(material,facts.sponsorRecord)||!targetValid(material,facts.targetCampus))return failure("DENIED");
  if(!currentPolicy(material,state.version+1,"save",facts,now))return failure("POLICY_BLOCKED");
  return success({version:state.version+1,creatorId:state.creatorId,lifecycle:"draft",material,approval:null});
}
export function approveSponsorshipDraft(current:unknown,expectedVersion:number,affirmation:unknown,authority:unknown,facts:unknown,now:Date):Decision{
  const state=parsePlacement(current);
  if(!state||!clock(now))return failure("INVALID_INPUT");
  const {material}=state,actor=authorizedActor(material,state.version,"approve",authority,state.creatorId);
  if(!actor)return failure("DENIED");
  if(expectedVersion!==state.version)return failure("VERSION_CONFLICT");
  // Leave one version for safety suspension even at the storage integer limit.
  if(state.lifecycle!=="draft"||state.version>=maxVersion-1||now.getTime()>=Date.parse(material.endsAt))return failure("INVALID_STATE");
  if(!record(facts)||!sponsorValid(material,facts.sponsorRecord)||!targetValid(material,facts.targetCampus)||
    !eligibleAudience(material,state.version,facts.audienceEligibility)||
    !exact(affirmation,["tenantId","placementId","actorId","draftVersion","material","policyVersion","affirmed"])||
    affirmation.tenantId!==material.tenantId||affirmation.placementId!==material.placementId||affirmation.actorId!==actor||
    affirmation.draftVersion!==state.version||!sameMaterial(material,affirmation.material)||affirmation.affirmed!==true||
    !policyVersion(facts.currentPolicyVersion)||affirmation.policyVersion!==facts.currentPolicyVersion)return failure("DENIED");
  const checked=currentPolicy(material,state.version,"approve",facts,now);
  if(!checked)return failure("POLICY_BLOCKED");
  const approval:Approval=Object.freeze({actorId:actor,draftVersion:state.version,approvedVersion:state.version+1,
    policyVersion:checked.policyVersion,approvedAt:now.toISOString(),policyCheckedAt:checked.checkedAt,
    policyExpiresAt:checked.expiresAt,material});
  return success({version:state.version+1,creatorId:state.creatorId,lifecycle:"approved",material,approval});
}
export function suspendSponsorshipPlacement(current:unknown,expectedVersion:number,authority:unknown,now:Date):Decision{
  const state=parsePlacement(current);
  if(!state||!clock(now))return failure("INVALID_INPUT");
  if(!authorizedActor(state.material,state.version,"suspend",authority))return failure("DENIED");
  if(expectedVersion!==state.version)return failure("VERSION_CONFLICT");
  if(state.lifecycle!=="approved"||!state.approval||state.version===maxVersion||
    now.getTime()<Date.parse(state.approval.approvedAt)||now.getTime()>=Date.parse(state.material.endsAt))return failure("INVALID_STATE");
  // Safety suspension does not depend on a positive policy, cohort, or enabled
  // delivery module. No implicit resume; a separate new draft/review is needed.
  return success({...state,version:state.version+1,lifecycle:"suspended"});
}
function currentStudentMaterial(current:unknown,facts:unknown,purpose:"serve"|"click",now:Date):SponsorshipMaterial|null{
  const state=parsePlacement(current);
  if(!state||state.lifecycle!=="approved"||!state.approval||!clock(now)||!record(facts))return null;
  const {material}=state,at=now.getTime();
  if(at<Date.parse(state.approval.approvedAt)||at<Date.parse(material.startsAt)||at>=Date.parse(material.endsAt)||
    state.approval.policyVersion!==facts.currentPolicyVersion||!sponsorValid(material,facts.sponsorRecord)||
    !targetValid(material,facts.targetCampus)||
    !eligibleAudience(material,state.version,facts.audienceEligibility))return null;
  const viewer=facts.viewer;
  if(!exact(viewer,["tenantId","membershipId","eligible","tenantActive","moduleEnabled","verifiedCampusId"])||
    viewer.tenantId!==material.tenantId||!isUuid(viewer.membershipId)||viewer.eligible!==true||
    viewer.tenantActive!==true||viewer.moduleEnabled!==true||
    !(viewer.verifiedCampusId===null||isUuid(viewer.verifiedCampusId))||
    (material.audience.kind==="campus" && viewer.verifiedCampusId!==material.audience.campusId))return null;
  const frequency=facts.frequencyEligibility;
  // Only exact abstract current decision; no numeric frequency implementation,
  // no counts, no individual event persistence. Click purpose is distinct.
  if(!exact(frequency,["tenantId","placementId","version","membershipId","purpose","status"])||
    frequency.tenantId!==material.tenantId||frequency.placementId!==material.placementId||
    frequency.version!==state.version||frequency.membershipId!==viewer.membershipId||frequency.purpose!==purpose||
    frequency.status!=="eligible"||!currentPolicy(material,state.version,purpose,facts,now))return null;
  return material;
}
export type SponsorshipCard=Readonly<{
  placementId:string; label:"Sponsored"; sponsorName:string; title:string; creativeRef:string;
  ctaLabel:string; audienceExplanation:string;
}>;
export function projectSponsorshipPlacement(current:unknown,facts:unknown,now:Date):SponsorshipCard|null{
  const material=currentStudentMaterial(current,facts,"serve",now);
  if(!material)return null;
  // No direct external URL in card: actual CTA needs its own reviewed current
  // server click check; no student identifiers or sponsor private fields.
  return Object.freeze({placementId:material.placementId,label:"Sponsored",sponsorName:material.sponsorName,
    title:material.title,creativeRef:material.creativeRef,ctaLabel:material.ctaLabel,
    audienceExplanation:material.audience.kind==="campus"?"Shown to students at this campus.":"Shown to students at this university."});
}
/** Unexposed synthetic recheck only. No redirect/transport and no external contact. */
export function resolveSponsorshipClick(current:unknown,facts:unknown,now:Date):string|null{
  return currentStudentMaterial(current,facts,"click",now)?.destinationUrl??null;
}
