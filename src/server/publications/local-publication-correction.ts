import "server-only";
import {and, desc, eq, isNull, lte, sql} from "drizzle-orm";
import {CAPABILITIES} from "@/domain/authorization/capability";
import {EnvironmentAuditIntegrityKeyProvider} from "@/domain/audit/audit-integrity-key-provider";
import {parseLocalCorrectionInput} from "@/domain/content/local-publication-correction-input";
import {isUuid} from "@/domain/identifiers/uuid";
import {db} from "@/server/db/client";
import {publications, type PublicationRow} from "@/server/db/schema/publication";
import {PostgresPrivilegedMutationAuthority} from "@/server/authorization/postgres-privileged-mutation-authority";
import {PostgresCapabilityAuthorizer} from "@/server/authorization/postgres-capability-authorizer";
import {DrizzleAuditEventRepository} from "@/server/repositories/audit-event-repository";
import {DrizzleGuildTermRepository} from "@/server/repositories/guild-term-repository";
import {DrizzleMembershipRepository} from "@/server/repositories/membership-repository";
import {DrizzleRoleGrantRepository} from "@/server/repositories/role-grant-repository";
import {DrizzleTenantRepository} from "@/server/repositories/tenant-repository";
import {getLocalPublicationPublisher} from "./local-publication-publishing";
import {localPublicationFixture} from "./local-publication-fixture";

type Publisher=NonNullable<Awaited<ReturnType<typeof getLocalPublicationPublisher>>>;
function requestFor(access:Publisher) {
  const c=access.context;
  return {actor:{identitySubjectId:c.identitySubjectId,tenantId:c.tenantId,membershipId:c.membershipId},
    context:{tenantStatus:c.tenantStatus,membershipStatus:c.membershipStatus,assuranceLevel:c.assuranceLevel},
    capability:CAPABILITIES.PUBLICATION_EDIT,
    scope:{tenantId:c.tenantId,module:"publication",resource:"publication"}} as const;
}
async function correctionPublisher(headers:Headers,slug:string) {
  if(!localPublicationFixture()?.revisionEnabled)return null;
  const access=await getLocalPublicationPublisher(headers,slug);
  if(!access)return null;
  const request=requestFor(access);
  const allowed=await new PostgresCapabilityAuthorizer({tenants:new DrizzleTenantRepository(),memberships:new DrizzleMembershipRepository(),
    guildTerms:new DrizzleGuildTermRepository(),roleGrants:new DrizzleRoleGrantRepository()}).authorize(request);
  return allowed.allowed?{access,request}:null;
}
function ordinary(access:Publisher) {
  return and(eq(publications.tenantId,access.context.tenantId),eq(publications.authorOfficeLabel,access.plan.officeLabel),
    eq(publications.lifecycle,"published"),eq(publications.audienceMode,"entire_tenant"),
    eq(publications.visibility,"MEMBERS"),eq(publications.priority,"standard"),
    isNull(publications.expiresAt),lte(publications.publishAt,new Date()));
}
function current(row:PublicationRow) {
  if(!row.publishAt)return null;
  return {id:row.id,title:row.title,body:row.body,version:row.version,authorOfficeLabel:row.authorOfficeLabel,publishAt:row.publishAt};
}

export async function readLocalPublishedPublications(headers:Headers,slug:string,id?:string) {
  if(id!==undefined&&!isUuid(id))return null;
  try{
    const publisher=await correctionPublisher(headers,slug);
    if(!publisher)return null;
    if(id){
      const rows=await db.select().from(publications).where(and(ordinary(publisher.access),eq(publications.id,id))).limit(1);
      return {items:rows[0]&&current(rows[0])?[current(rows[0])!]:[]};
    }
    const rows=await db.select().from(publications).where(ordinary(publisher.access)).orderBy(desc(publications.publishAt)).limit(20);
    return {items:rows.flatMap(row=>{const item=current(row);return item?[item]:[]})};
  }catch{return null}
}

export async function correctLocalPublishedPublication(headers:Headers,slug:string,id:string,version:number,form:FormData) {
  const input=parseLocalCorrectionInput(form);
  if(!isUuid(id)||!Number.isSafeInteger(version)||version<1||version>=2147483647||!input)return "invalid" as const;
  try{
    const publisher=await correctionPublisher(headers,slug);
    if(!publisher)return "stale" as const;
    const {access,request}=publisher;
    const audit=new DrizzleAuditEventRepository({database:db,keyProvider:new EnvironmentAuditIntegrityKeyProvider({
      AUDIT_INTEGRITY_KEY_VERSION:"1",AUDIT_INTEGRITY_KEY:Buffer.from(access.auditKey,"hex").toString("base64")})});
    return await db.transaction(async transaction=>{
      let previous:PublicationRow|undefined,unchanged=false;
      const result=await new PostgresPrivilegedMutationAuthority().run(transaction,{
        request,capability:CAPABILITIES.PUBLICATION_EDIT,moduleScope:"publication",resource:"publication",
        mfaSessionReference:access.reference,
        prepareResource:async()=>{
          const rows=await transaction.select().from(publications).where(and(ordinary(access),eq(publications.id,id))).for("update").limit(1);
          previous=rows[0];
          if(!previous)return "NOT_FOUND";
          if(previous.version!==version)return "VERSION_CONFLICT";
          unchanged=previous.title===input.title&&previous.body===input.body;
          return unchanged?"INVALID_STATE":true;
        },
        guardedMutation:async({databaseTime,actorMembershipId})=>{
          if(!previous||previous.version!==version)throw Error("Publication revision changed.");
          const next=version+1;
          await transaction.execute(sql`
            INSERT INTO local_publication_revisions(tenant_id,publication_id,previous_version,new_version,mutation,previous_title,previous_body,reason,actor_membership_id,recorded_at)
            VALUES(${access.context.tenantId},${id},${version},${next},'correct',${previous.title},${previous.body},${input.reason},${actorMembershipId},${databaseTime})
          `);
          const updated=await transaction.update(publications).set({title:input.title,body:input.body,version:next,updatedAt:databaseTime})
            .where(and(ordinary(access),eq(publications.id,id),eq(publications.version,version))).returning();
          const row=updated[0];
          if(updated.length!==1||!row||row.version!==next||row.lifecycle!=="published"||row.title!==input.title||row.body!==input.body||
             row.publishAt?.getTime()!==previous.publishAt?.getTime()||row.authorOfficeLabel!==previous.authorOfficeLabel||
             row.type!==previous.type||row.audienceMode!==previous.audienceMode||row.visibility!==previous.visibility||
             row.priority!==previous.priority||row.expiresAt!==previous.expiresAt)throw Error("Publication correction did not persist exactly.");
          await audit.appendLocalPublicationRevisionInTransaction(transaction,{tenantId:access.context.tenantId,actorMembershipId,
            publicationId:id,publicationVersion:next,occurredAt:databaseTime,eventType:"publication.corrected",
            eventFacts:{previousVersion:version,newVersion:next,lifecycle:"published"}});
          return true;
        }
      });
      if(!result.ok&&result.code==="PERSISTENCE_FAILED")throw Error("Publication correction rolled back.");
      return result.ok?"saved":unchanged?"unchanged":"stale";
    });
  }catch{return "failed" as const}
}
