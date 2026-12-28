import "server-only";
import {sql} from "drizzle-orm";
import {db} from "@/server/db/client";
import {getAuth,readCurrentMfaSession} from "@/server/auth/auth";
import {resolveStudentHomeContext} from "@/server/context/student-home-context";
import {readStudentOpportunities} from "./read-student-opportunities";
import {localModerationFixture} from "@/server/publications/local-moderation-fixture";
import {parseSeriousInput,type SeriousOutcome,type SeriousState} from "@/domain/content/local-serious-report";
import {isUuid} from "@/domain/identifiers/uuid";
export type SeriousCase={caseId:string;version:number;title:string|null;category:string;status:SeriousState;canReview:boolean;canAppeal:boolean};
const states=["pending","closed","held","appeal_pending","appeal_closed","appeal_held","appeal_referred"];
async function actor(headers:Headers,tenant?:string){
 const f=localModerationFixture();if(!f||process.env.CAMPUSHUB_LOCAL_SERIOUS_REPORT_PHASE!=="fictional-v1"||headers.get("host")!==new URL(f.origin).host)return null;
 const k=(await db.execute<{d:string;r:string;s:string}>(sql`SELECT current_database() d,current_user r,session_user s`)).rows;
 if(k.length!==1||k[0].d!==f.database||k[0].r!==f.role||k[0].s!==f.role)return null;
 const s=await getAuth()?.api.getSession({headers,query:{disableCookieCache:true}});if(!s||s.session.userId!==s.user.id)return null;
 for(const p of f.plans){if(tenant!==undefined&&tenant!==p.tenantSlug)continue;for(const kind of ["student","primary","alternate"] as const){const member=p[kind];if(member.subjectId!==s.user.id)continue;
 if(kind==="student"){const c=await resolveStudentHomeContext({mode:"current",expectedTenantSlug:p.tenantSlug});if(c.status!=="READY"||c.request.context.tenantId!==p.tenantId||c.request.context.membershipId!==member.membershipId||c.request.context.identitySubjectId!==s.user.id)return null}
 else{const proof=await readCurrentMfaSession(headers);if(!proof||proof.identitySubjectId!==s.user.id||proof.sessionId!==s.session.id)return null}
 return {tenant:p.tenantSlug,tenantId:p.tenantId,subject:s.user.id,session:s.session.id,member:member.membershipId,kind,origin:f.origin};
 }}return null;
}
export async function readSeriousCases(headers:Headers,tenant:string,role:"student"|"admin"){
 try{const a=await actor(headers,tenant);if(!a||(a.kind==="student")!==(role==="student"))return null;const rows=(await db.execute<{result:unknown}>(sql`SELECT public.local_serious_view(${a.tenantId}::uuid,${a.subject},${a.member}::uuid,${a.session},${role==="admin"}) result`)).rows;const x=rows[0]?.result;
 if(rows.length!==1||!Array.isArray(x)||x.length>20||x.some(y=>!y||typeof y!=="object"||Object.keys(y).length!==7||!["caseId","version","title","category","status","canReview","canAppeal"].every(k=>Object.hasOwn(y,k))||!isUuid(y.caseId)||!Number.isSafeInteger(y.version)||y.version<1||!(role==="admin"?typeof y.title==="string":y.title===null)||!["payment_requested","suspected_scam"].includes(y.category)||!states.includes(y.status)||typeof y.canReview!=="boolean"||typeof y.canAppeal!=="boolean"||(role==="student"&&y.canReview)||(role==="admin"&&y.canAppeal)))return null;return x as SeriousCase[];
 }catch{return null}
}
export async function readSeriousReportControl(headers:Headers,tenant:string,id:string){
 try{const a=await actor(headers,tenant);if(!a||a.kind!=="student"||!isUuid(id))return null;const q=(await db.execute<{version:number;received:boolean}>(sql`SELECT * FROM public.local_serious_control(${a.tenantId}::uuid,${a.subject},${a.member}::uuid,${a.session},${id}::uuid)`)).rows;return q.length===1&&Number.isSafeInteger(q[0].version)&&q[0].version>0&&typeof q[0].received==="boolean"?q[0]:null}catch{return null}
}
export async function actSeriousReport(headers:Headers,raw:unknown):Promise<SeriousOutcome>{
 const x=parseSeriousInput(raw);if(!x)return "invalid";
 try{const a=await actor(headers,x.tenant);if(!a||headers.get("origin")!==a.origin||((x.operation==="report"||x.operation==="appeal")!==(a.kind==="student")))return "unavailable";
 if(x.operation==="report"){const r=await readStudentOpportunities({opportunityId:x.id,expectedTenantSlug:x.tenant});if(r.status!=="DETAIL"||r.opportunity.state!=="active")return "stale"}
 const q=(await db.execute<{result:unknown}>(sql`SELECT public.local_serious_submit(${a.tenantId}::uuid,${a.subject},${a.member}::uuid,${a.session},${x.operation},${x.id}::uuid,${x.version},${x.reason},${x.note}::text,${x.confirm}) result`)).rows;return q.length===1&&["received","resolved","existing","invalid","stale","unavailable"].includes(String(q[0].result))?q[0].result as SeriousOutcome:"unavailable";
 }catch{return "unavailable"}
}
