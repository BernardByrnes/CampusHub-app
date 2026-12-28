import "server-only";
import {sql} from "drizzle-orm";
import {db} from "@/server/db/client";
import {getAuth} from "@/server/auth/auth";
import {localModerationFixture} from "@/server/publications/local-moderation-fixture";
import {resolveStudentHomeContext} from "@/server/context/student-home-context";
import {parsePrivacyRequest,parsePrivacyReceipts,type PrivacyRequestOutcome} from "@/domain/privacy/local-privacy-request";
async function actor(headers:Headers,tenant:string){
 const f=localModerationFixture();if(!f||process.env.CAMPUSHUB_LOCAL_PRIVACY_PHASE!=="fictional-v1"||headers.get("host")!==new URL(f.origin).host)return null;
 const q=(await db.execute<{d:string;r:string;s:string}>(sql`SELECT current_database() d,current_user r,session_user s`)).rows;
 if(q.length!==1||q[0].d!==f.database||q[0].r!==f.role||q[0].s!==f.role)return null;
 const p=f.plans.find(p=>p.tenantSlug===tenant);if(!p)return null;
 const s=await getAuth()?.api.getSession({headers,query:{disableCookieCache:true}});
 if(!s||s.session.userId!==s.user.id||s.user.id!==p.student.subjectId)return null;
 const c=await resolveStudentHomeContext({mode:"current",expectedTenantSlug:p.tenantSlug});
 if(c.status!=="READY"||c.request.context.tenantId!==p.tenantId||c.request.context.membershipId!==p.student.membershipId||c.request.context.identitySubjectId!==s.user.id)return null;
 return {tenantId:p.tenantId,tenant:p.tenantSlug,label:c.request.tenantDisplayName,timezone:c.request.tenantTimezone,member:p.student.membershipId,subject:s.user.id,session:s.session.id,origin:f.origin};
}
export async function readLocalPrivacyRequests(headers:Headers,tenant:string){
 try{const a=await actor(headers,tenant);if(!a)return null;const q=(await db.execute<{result:unknown}>(sql`SELECT public.local_privacy_view(${a.tenantId}::uuid,${a.subject},${a.member}::uuid,${a.session}) result`)).rows;const rows=q.length===1?parsePrivacyReceipts(q[0].result):null;return rows?{tenant:a.tenant,label:a.label,timezone:a.timezone,rows}:null}catch{return null}
}
export async function submitLocalPrivacyRequest(headers:Headers,raw:unknown):Promise<PrivacyRequestOutcome>{
 const x=parsePrivacyRequest(raw);if(!x)return "invalid";
 try{const a=await actor(headers,x.tenant);if(!a||headers.get("origin")!==a.origin)return "unavailable";const q=(await db.execute<{result:unknown}>(sql`SELECT public.local_privacy_submit(${a.tenantId}::uuid,${a.subject},${a.member}::uuid,${a.session},${x.kind},${x.confirm}) result`)).rows;return q.length===1&&["received","existing","invalid","unavailable"].includes(String(q[0].result))?q[0].result as PrivacyRequestOutcome:"unavailable"}catch{return "unavailable"}
}
