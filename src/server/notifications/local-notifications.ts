import "server-only";
import { sql } from "drizzle-orm";
import { isUuid } from "@/domain/identifiers/uuid";
import { NOTIFICATION_PAGE_SIZE, parseNotificationPageCursor, type NotificationListView } from "@/domain/notifications/local-notification-page";
import type { LocalNotificationCommand } from "@/domain/notifications/local-notification-command";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { createEventServices } from "@/server/events/create-event-services";
import { db } from "@/server/db/client";
import { localNotificationCentrePlans } from "./local-notifications-fixture";
import { localStudentEventProposalMode } from "@/server/events/local-student-event-proposal-mode";
import { assuranceAtLeast } from "@/domain/authorization/assurance-level";

type Kind="event_changed"|"event_cancelled";
type SummaryRow={total:string;unread:string;change_enabled:boolean|null};
type Row=SummaryRow&{id:string|null;event_id:string|null;kind:Kind|null;source_version:number|null;created_at:Date|string|null;read_at:Date|string|null;cursor_valid:boolean};
type Receipt=Readonly<{id:string;eventId:string;kind:Kind;version:number;createdAt:Date;read:boolean}>;
export type LocalNotificationItem=Readonly<{id:string;kind:Kind;createdAt:Date;read:boolean;sourceTitle:string|null}>;

async function currentScope(tenantSlug:string){
  const plans=localNotificationCentrePlans();
  const proposalMode=localStudentEventProposalMode();
  const fictionalTenant=proposalMode?.plans.find(p=>p.tenantSlug===tenantSlug);
  if(!plans?.some(p=>p.tenantSlug===tenantSlug)&&!fictionalTenant)return null;
  const access=await resolveStudentHomeContext({mode:"current",expectedTenantSlug:tenantSlug});
  if(access.status!=="READY")return null;
  const current=access.request.context;
  const plan=plans?.find(p=>p.tenantSlug===tenantSlug&&current.tenantId===p.tenantId&&current.membershipId===p.membershipId&&current.identitySubjectId===p.studentId);
  if(plan)return {access,plan};
  if(!proposalMode||!fictionalTenant||current.tenantId!==fictionalTenant.tenantId||!assuranceAtLeast(current.assuranceLevel,"L2"))return null;
  const identity=(await db.execute<{ db:string;current_login:string;session_login:string }>(sql`
    select current_database() db,current_user current_login,session_user session_login
  `)).rows;
  if(identity.length!==1||identity[0].db!==proposalMode.database||identity[0].current_login!==proposalMode.role||identity[0].session_login!==proposalMode.role)return null;
  return {access,plan:{tenantSlug,tenantId:current.tenantId,membershipId:current.membershipId,studentId:current.identitySubjectId}};
}
type Scope=NonNullable<Awaited<ReturnType<typeof currentScope>>>;

function currentMember(scope:Scope){
  const p=scope.plan;
  return sql`member.tenant_id=${p.tenantId} AND member.id=${p.membershipId} AND member.identity_subject_id=${p.studentId}
    AND member.lifecycle='verified' AND tenant.id=member.tenant_id AND tenant.status='active'`;
}
/** Count and keyset boundaries only within the current verified member's inbox.
 * A caller-supplied UUID identifies an already accessible receipt boundary, not
 * a tenant, member, timestamp, offset or authority. */
function countProjection(row:SummaryRow|undefined){
  if(!row||typeof row.total!=="string"||typeof row.unread!=="string"||
     !/^(0|[1-9][0-9]*)$/.test(row.total)||!/^(0|[1-9][0-9]*)$/.test(row.unread))return null;
  const total=Number(row.total),unread=Number(row.unread),changeEnabled=row.change_enabled??true;
  if(!Number.isSafeInteger(total)||!Number.isSafeInteger(unread)||unread>total||typeof changeEnabled!=="boolean")return null;
  return {total,unread,changeEnabled};
}
function scopedReceipt(){return sql`r.tenant_id=member.tenant_id AND r.membership_id=member.id`;}
function ownCounts(){return sql`SELECT count(*)::text total,count(*) FILTER (WHERE r.read_at IS NULL)::text unread
  FROM local_notification_receipts r WHERE ${scopedReceipt()}`;}
async function ownSummary(scope:Scope){
  const result=await db.execute<SummaryRow>(sql`
    SELECT counts.total,counts.unread,pref.change_enabled
    FROM memberships member JOIN tenants tenant ON tenant.id=member.tenant_id
    LEFT JOIN local_notification_preferences pref ON pref.tenant_id=member.tenant_id AND pref.membership_id=member.id
    CROSS JOIN LATERAL (${ownCounts()}) counts WHERE ${currentMember(scope)}
  `);
  return result.rows.length===1?countProjection(result.rows[0]):null;
}
async function ownRows(scope:Scope,view:NotificationListView,afterId:string|null){
  const after=afterId===null?sql`TRUE`:sql`(r.created_at,r.id) < (
    SELECT b.created_at,b.id FROM local_notification_receipts b
    WHERE b.tenant_id=member.tenant_id AND b.membership_id=member.id AND b.id=${afterId}::uuid)`;
  const boundary=afterId===null?sql`TRUE`:sql`EXISTS(SELECT 1 FROM local_notification_receipts b
    WHERE b.tenant_id=member.tenant_id AND b.membership_id=member.id AND b.id=${afterId}::uuid)`;
  const result=await db.execute<Row>(sql`
    SELECT receipt.id,receipt.event_id,receipt.kind,receipt.source_version,receipt.created_at,receipt.read_at,
      pref.change_enabled,counts.total,counts.unread,${boundary} AS cursor_valid
    FROM memberships member JOIN tenants tenant ON tenant.id=member.tenant_id
    LEFT JOIN local_notification_preferences pref ON pref.tenant_id=member.tenant_id AND pref.membership_id=member.id
    CROSS JOIN LATERAL (${ownCounts()}) counts
    LEFT JOIN LATERAL (
      SELECT r.id,r.event_id,r.kind,r.source_version,r.created_at,r.read_at
      FROM local_notification_receipts r
      WHERE ${scopedReceipt()} AND ${view==="unread"?sql`r.read_at IS NULL`:sql`TRUE`} AND ${after}
      ORDER BY r.created_at DESC,r.id DESC LIMIT ${NOTIFICATION_PAGE_SIZE+1}
    ) receipt ON true
    WHERE ${currentMember(scope)}
    ORDER BY receipt.created_at DESC,receipt.id DESC
  `);
  const rows=result.rows,first=rows[0],summary=countProjection(first);
  if(!first||!summary||rows.length>NOTIFICATION_PAGE_SIZE+1||rows.some(r=>r.cursor_valid!==true||
     r.total!==first.total||r.unread!==first.unread||r.change_enabled!==first.change_enabled))return null;
  const receipts:Receipt[]=[];
  for(const row of rows){
    if(row.id===null){if(rows.length!==1)return null;continue;}
    if(!isUuid(row.id)||!row.event_id||!isUuid(row.event_id)||!row.source_version||
      !Number.isSafeInteger(row.source_version)||row.source_version<1||
      (row.kind!=="event_changed"&&row.kind!=="event_cancelled")||row.created_at===null)return null;
    const createdAt=new Date(row.created_at);
    if(!Number.isFinite(createdAt.getTime())||(view==="unread"&&row.read_at!==null))return null;
    receipts.push({id:row.id,eventId:row.event_id,kind:row.kind,version:row.source_version,createdAt,read:row.read_at!==null});
  }
  if(new Set(receipts.map(r=>r.id)).size!==receipts.length)return null;
  const page=receipts.slice(0,NOTIFICATION_PAGE_SIZE);
  return {...summary,receipts:page,nextAfterId:receipts.length>NOTIFICATION_PAGE_SIZE?page.at(-1)!.id:null};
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
  try{const scope=await currentScope(tenantSlug);return scope?(await ownSummary(scope))?.unread??null:null;}
  catch{return null;}
}

export async function readLocalNotificationCentre(tenantSlug:string,view:NotificationListView="all",cursor?:unknown){
  try{
    if(view!=="all"&&view!=="unread")return null;
    const parsed=parseNotificationPageCursor(cursor);if(!parsed.valid)return null;
    const scope=await currentScope(tenantSlug);if(!scope)return null;
    const own=await ownRows(scope,view,parsed.afterId);if(!own)return null;
    const items:LocalNotificationItem[]=await Promise.all(own.receipts.map(async receipt=>{
      const source=await currentSource(scope,receipt);
      return {id:receipt.id,kind:receipt.kind,createdAt:receipt.createdAt,read:receipt.read,sourceTitle:source?.title??null};
    }));
    return {tenantSlug,tenantDisplayName:scope.access.request.tenantDisplayName,tenantTimezone:scope.access.request.tenantTimezone,
      unread:own.unread,total:own.total,changeEnabled:own.changeEnabled,nextAfterId:own.nextAfterId,items};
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
      const read=await ownSummary(scope);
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
