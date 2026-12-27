import "server-only";
import {and,eq,isNull,sql} from "drizzle-orm";
import {CAPABILITIES} from "@/domain/authorization/capability";
import {EnvironmentAuditIntegrityKeyProvider} from "@/domain/audit/audit-integrity-key-provider";
import {parseLocalRetractionInput} from "@/domain/content/local-publication-retraction-input";
import {isUuid} from "@/domain/identifiers/uuid";
import {db} from "@/server/db/client";
import {publications,type PublicationRow} from "@/server/db/schema/publication";
import {PostgresPrivilegedMutationAuthority} from "@/server/authorization/postgres-privileged-mutation-authority";
import {PostgresCapabilityAuthorizer} from "@/server/authorization/postgres-capability-authorizer";
import {DrizzleAuditEventRepository} from "@/server/repositories/audit-event-repository";
import {DrizzleGuildTermRepository} from "@/server/repositories/guild-term-repository";
import {DrizzleMembershipRepository} from "@/server/repositories/membership-repository";
import {DrizzleRoleGrantRepository} from "@/server/repositories/role-grant-repository";
import {DrizzleTenantRepository} from "@/server/repositories/tenant-repository";
import {getLocalPublicationPublisher} from "./local-publication-publishing";
import {isLocalPublicationRetractionActor,localPublicationFixture} from "./local-publication-fixture";

type Access=NonNullable<Awaited<ReturnType<typeof getLocalPublicationPublisher>>>;
function requestFor(access:Access){
 const c=access.context;
 return {actor:{identitySubjectId:c.identitySubjectId,tenantId:c.tenantId,membershipId:c.membershipId},
   context:{tenantStatus:c.tenantStatus,membershipStatus:c.membershipStatus,assuranceLevel:c.assuranceLevel},
   capability:CAPABILITIES.PUBLICATION_RETRACT,scope:{tenantId:c.tenantId,module:"publication",resource:"publication"}} as const;
}
async function retractionPublisher(headers:Headers,slug:string){
 if(!localPublicationFixture()?.retractionEnabled)return null;
 const access=await getLocalPublicationPublisher(headers,slug);if(!access)return null;
 const request=requestFor(access);
 if(!isLocalPublicationRetractionActor(request.actor))return null;
 const authorizer=new PostgresCapabilityAuthorizer({tenants:new DrizzleTenantRepository(),memberships:new DrizzleMembershipRepository(),
   guildTerms:new DrizzleGuildTermRepository(),roleGrants:new DrizzleRoleGrantRepository()});
 return (await authorizer.authorize(request)).allowed?{access,request}:null;
}
function ordinary(access:Access,id:string){
 return and(eq(publications.tenantId,access.context.tenantId),eq(publications.id,id),eq(publications.authorOfficeLabel,access.plan.officeLabel),
   eq(publications.lifecycle,"published"),eq(publications.audienceMode,"entire_tenant"),eq(publications.visibility,"MEMBERS"),
   eq(publications.priority,"standard"),isNull(publications.expiresAt),sql`${publications.publishAt} <= clock_timestamp()`);
}
function options(publisher:NonNullable<Awaited<ReturnType<typeof retractionPublisher>>>){
 return {request:publisher.request,capability:CAPABILITIES.PUBLICATION_RETRACT,moduleScope:"publication" as const,resource:"publication",mfaSessionReference:publisher.access.reference};
}
export async function canRetractLocalPublications(headers:Headers,slug:string):Promise<boolean>{
 try{
   const publisher=await retractionPublisher(headers,slug);if(!publisher)return false;
   const result=await db.transaction(tx=>new PostgresPrivilegedMutationAuthority().run(tx,{...options(publisher),
     prepareResource:async()=>true,guardedMutation:async()=>true}));
   return result.ok;
 }catch{return false}
}
export type LocalRetractionPreview=Readonly<{id:string;title:string;body:string;version:number;authorOfficeLabel:string;publishAt:Date}>;
export async function readLocalRetractionPreview(headers:Headers,slug:string,id:string):Promise<LocalRetractionPreview|null>{
 if(!isUuid(id))return null;
 try{
   const publisher=await retractionPublisher(headers,slug);if(!publisher)return null;
   return await db.transaction(async tx=>{
     let previous:PublicationRow|undefined;
     const result=await new PostgresPrivilegedMutationAuthority().run(tx,{...options(publisher),
       prepareResource:async()=>{
         [previous]=await tx.select().from(publications).where(ordinary(publisher.access,id)).for("share").limit(1);
         return previous?.publishAt?true:"NOT_FOUND";
       },
       guardedMutation:async({databaseTime})=>{
         if(!previous?.publishAt||previous.publishAt>databaseTime)throw Error("Retraction preview unavailable.");
         return {id:previous.id,title:previous.title,body:previous.body,version:previous.version,authorOfficeLabel:previous.authorOfficeLabel,publishAt:previous.publishAt};
       }});
     return result.ok?result.value:null;
   });
 }catch{return null}
}
export async function retractLocalPublishedPublication(headers:Headers,slug:string,id:string,version:number,form:FormData){
 const input=parseLocalRetractionInput(form);
 if(!isUuid(id)||!Number.isSafeInteger(version)||version<1||version>=2147483647||!input)return "invalid" as const;
 try{
   const publisher=await retractionPublisher(headers,slug);if(!publisher)return "stale" as const;
   const {access}=publisher;
   const audit=new DrizzleAuditEventRepository({database:db,keyProvider:new EnvironmentAuditIntegrityKeyProvider({
     AUDIT_INTEGRITY_KEY_VERSION:"1",AUDIT_INTEGRITY_KEY:Buffer.from(access.auditKey,"hex").toString("base64")})});
   return await db.transaction(async tx=>{
     let previous:PublicationRow|undefined;
     const result=await new PostgresPrivilegedMutationAuthority().run(tx,{...options(publisher),
       prepareResource:async()=>{
         [previous]=await tx.select().from(publications).where(ordinary(access,id)).for("update").limit(1);
         if(!previous)return "NOT_FOUND";
         return previous.version===version?true:"VERSION_CONFLICT";
       },
       guardedMutation:async({databaseTime,actorMembershipId})=>{
         if(!previous?.publishAt||previous.version!==version||previous.publishAt>databaseTime)throw Error("Publication revision changed.");
         const next=version+1;
         await tx.execute(sql`INSERT INTO local_publication_revisions(tenant_id,publication_id,previous_version,new_version,mutation,previous_title,previous_body,reason,actor_membership_id,recorded_at)
           VALUES(${access.context.tenantId},${id},${version},${next},'retract',${previous.title},${previous.body},${input.reason},${actorMembershipId},${databaseTime})`);
         const rows=await tx.update(publications).set({lifecycle:"archived",version:next,updatedAt:databaseTime})
           .where(and(ordinary(access,id),eq(publications.version,version))).returning();
         const row=rows[0];
         if(rows.length!==1||!row||row.id!==id||row.tenantId!==previous.tenantId||row.version!==next||row.lifecycle!=="archived"||
           row.title!==previous.title||row.body!==previous.body||row.type!==previous.type||row.priority!==previous.priority||
           row.visibility!==previous.visibility||row.audienceMode!==previous.audienceMode||row.authorOfficeLabel!==previous.authorOfficeLabel||
           row.publishAt?.getTime()!==previous.publishAt.getTime()||row.expiresAt!==null||
           row.createdAt.getTime()!==previous.createdAt.getTime()||row.updatedAt.getTime()!==databaseTime.getTime())
           throw Error("Retraction did not persist exactly.");
         await audit.appendLocalPublicationRevisionInTransaction(tx,{tenantId:access.context.tenantId,actorMembershipId,
           publicationId:id,publicationVersion:next,occurredAt:databaseTime,eventType:"publication.retracted",
           eventFacts:{previousVersion:version,newVersion:next,lifecycle:"archived"}});
         return true;
       }});
     // PMAFB catches a guarded persistence exception; throw here to ensure that
     // preceding revision and archive writes are rolled back rather than committed.
     if(!result.ok&&result.code==="PERSISTENCE_FAILED")throw Error("Retraction rolled back.");
     return result.ok?"saved":"stale";
   });
 }catch{return "failed" as const}
}
