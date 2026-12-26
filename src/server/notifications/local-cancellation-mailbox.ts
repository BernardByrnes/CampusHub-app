import "server-only";
import {lstat,realpath} from "node:fs/promises";
import path from "node:path";
import type {LocalCancellationStudent,LocalEventCancellationPlan} from "@/server/events/local-event-cancel-fixture";
/** Fixed disposable receiving directory only; no user-supplied address/path. */
export async function localCancellationMailbox(plan:LocalEventCancellationPlan,student:LocalCancellationStudent){
 if(!plan.students.some(s=>s.membershipId===student.membershipId&&s.studentId===student.studentId&&s.slot===student.slot))return null;
 try{
  const app=await realpath(process.cwd()),parent=path.dirname(app);
  if(path.basename(app)!=="app"||!path.basename(parent).startsWith("qa-v14-event-cancel-"))return null;
  const prefix=/^event-(alpha|beta)-[a-f0-9]{16}$/.exec(plan.tenantSlug)?.[1];
  if(!prefix)return null;
  const base=path.join(app,".local-cancellation-mailboxes"),name=prefix+"-"+student.slot,folder=path.join(base,name);
  if(!(await lstat(base)).isDirectory()||!(await lstat(folder)).isDirectory()||await realpath(base)!==base||await realpath(folder)!==folder)return null;
  return {folder,address:name+"@example.invalid"};
 }catch{return null;}
}
