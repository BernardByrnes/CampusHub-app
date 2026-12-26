import "server-only";
import { sql } from "drizzle-orm";
import { isUuid } from "@/domain/identifiers/uuid";
import type { LocalNotificationCommand } from "@/domain/notifications/local-notification-command";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { createEventServices } from "@/server/events/create-event-services";
import { db } from "@/server/db/client";
import { localNotificationCentrePlans } from "./local-notifications-fixture";

type Kind="event_changed"|"event_cancelled";
type Row={id:string|null;event_id:string|null;kind:Kind|null;source_version:number|null;created_at:Date|string|null;read_at:Date|string|null;change_enabled:boolean|null};
type Receipt=Readonly<{id:string;eventId:string;kind:Kind;version:number;createdAt:Date;read:boolean}>;
export type LocalNotificationItem=Readonly<{id:string;kind:Kind;createdAt:Date;read:boolean;sourceTitle:string|null}>;

async function currentScope(tenantSlug:string){
  const plans=localNotificationCentrePlans();
  if(!plans?.some(p=>p.tenantSlug===tenantSlug))return null;
  const access=await resolveStudentHomeContext({mode:"current",expectedTenantSlug:tenantSlug});
  if(access.status!=="READY")return null;
  const current=access.request.context;
  const plan=plans.find(p=>p.tenantSlug===tenantSlug&&current.tenantId===p.tenantId&&current.membershipId===p.membershipId&&current.identitySubjectId===p.studentId);
  return plan?{access,plan}:null;
}
type Scope=NonNullable<Awaited<ReturnType<typeof currentScope>>>;

function currentMember(scope:Scope){
  const p=scope.plan;
  return sql`member.tenant_id=${p.tenantId} AND member.id=${p.membershipId} AND member.identity_subject_id=${p.studentId}
    AND member.lifecycle='verified' AND tenant.id=member.tenant_id AND tenant.status='active'`;
}
/** Real fixture receipt list and current Boolean preference; never fetch other member identities. */
async function ownRows(scope:Scope){
  const result=await db.execute<Row>(sql`
    SELECT receipt.id,receipt.event_id,receipt.kind,receipt.source_version,receipt.created_at,receipt.read_at,pref.change_enabled
    FROM memberships member JOIN tenants tenant ON tenant.id=member.tenant_id
    LEFT JOIN local_notification_receipts receipt ON receipt.tenant_id=member.tenant_id AND receipt.membership_id=member.id
    LEFT JOIN local_notification_preferences pref ON pref.tenant_id=member.tenant_id AND pref.membership_id=member.id
    WHERE ${currentMember(scope)}
    ORDER BY receipt.created_at DESC,receipt.id DESC LIMIT 51
  `);
  const rows=result.rows;
  if(rows.length===0||rows.length>50)return null;
  const first=rows[0]!;
  const changeEnabled=first.change_enabled??true;
  if(typeof changeEnabled!=="boolean")return null;
  const receipts:Receipt[]=[];
  for(const row of rows){
    if(row.id===null){if(rows.length!==1)return null;continue;}
    if(!isUuid(row.id)||!row.event_id||!isUuid(row.event_id)||!row.source_version||
      !Number.isSafeInteger(row.source_version)||row.source_version<1||
      (row.kind!=="event_changed"&&row.kind!=="event_cancelled")||row.created_at===null)return null;
    const createdAt=new Date(row.created_at);
    if(!Number.isFinite(createdAt.getTime()))return null;
    receipts.push({id:row.id,eventId:row.event_id,kind:row.kind,version:row.source_version,createdAt,read:row.read_at!==null});
  }
  return {receipts,changeEnabled,unread:receipts.filter(r=>!r.read).length};
}

async function currentSource(scope:Scope,receipt:Pick<Receipt,"eventId"|"version">){
  try{
    const request=scope.access.request;
    const result=await createEventServices().reads.getEventForRead({tenantId:request.context.tenantId,eventId:receipt.eventId,
      viewer:{kind:"membership",context:request.context},tenantFacts:request.tenantFacts,now:new Date()});
    return result.outcome==="FOUND"&&result.event.id===receipt.eventId&&result.event.tenantId===request.context.tenantId&&
      result.event.version>=receipt.version?{title:result.event.title,id:result.event.id}:null;
  }catch{return null}
}

export async function readLocalNotificationBell(tenantSlug:string):Promise<number|null>{
  try{const scope=await currentScope(tenantSlug);return scope?(await ownRows(scope))?.unread??null:null;}
  catch{return null;}
}

export async function readLocalNotificationCentre(tenantSlug:string){
  try{
    const scope=await currentScope(tenantSlug);if(!scope)return null;
    const own=await ownRows(scope);if(!own)return null;
    const items:LocalNotificationItem[]=await Promise.all(own.receipts.map(async receipt=>{
      const source=await currentSource(scope,receipt);
      return {id:receipt.id,kind:receipt.kind,createdAt:receipt.createdAt,read:receipt.read,sourceTitle:source?.title??null};
    }));
    return {tenantSlug,tenantDisplayName:scope.access.request.tenantDisplayName,tenantTimezone:scope.access.request.tenantTimezone,
      unread:own.unread,changeEnabled:own.changeEnabled,items};
  }catch{return null}
}

export type LocalNotificationResult={kind:"updated"}|{kind:"opened";sourceId:string|null}|{kind:"unavailable"};
export async function applyLocalNotificationCommand(tenantSlug:string,command:LocalNotificationCommand):Promise<LocalNotificationResult>{
  try{
    const scope=await currentScope(tenantSlug);
    if(!scope)return {kind:"unavailable"};
    if(command.kind==="change_preference"){
      const changed=await db.execute<{enabled:boolean}>(sql`
        INSERT INTO local_notification_preferences(tenant_id,membership_id,change_enabled)
        SELECT member.tenant_id,member.id,${command.enabled}
        FROM memberships member JOIN tenants tenant ON tenant.id=member.tenant_id WHERE ${currentMember(scope)}
        ON CONFLICT (tenant_id,membership_id) DO UPDATE SET change_enabled=EXCLUDED.change_enabled
        RETURNING change_enabled AS enabled
      `);
      return changed.rows.length===1&&changed.rows[0]?.enabled===command.enabled?{kind:"updated"}:{kind:"unavailable"};
    }
    if(command.kind==="read_all"){
      await db.execute(sql`
        UPDATE local_notification_receipts receipt SET read_at=now()
        FROM memberships member,tenants tenant WHERE ${currentMember(scope)}
        AND receipt.tenant_id=member.tenant_id AND receipt.membership_id=member.id AND receipt.read_at IS NULL
      `);
      const read=await ownRows(scope);
      return read&&read.unread===0?{kind:"updated"}:{kind:"unavailable"};
    }
    const opened=await db.execute<{event_id:string;source_version:number}>(sql`
      UPDATE local_notification_receipts receipt SET read_at=COALESCE(receipt.read_at,now())
      FROM memberships member,tenants tenant WHERE ${currentMember(scope)}
      AND receipt.tenant_id=member.tenant_id AND receipt.membership_id=member.id AND receipt.id=${command.id}
      RETURNING receipt.event_id,receipt.source_version
    `);
    const row=opened.rows[0];
    if(opened.rows.length!==1||!row||!isUuid(row.event_id)||!Number.isSafeInteger(row.source_version))return {kind:"unavailable"};
    const source=await currentSource(scope,{eventId:row.event_id,version:row.source_version});
    return {kind:"opened",sourceId:source?.id??null};
  }catch{return {kind:"unavailable"};}
}
