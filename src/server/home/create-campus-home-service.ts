import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import {localModerationConfigured,localModerationFixture} from "@/server/publications/local-moderation-fixture";
import { localPublicationFixture } from "@/server/publications/local-publication-fixture";
import type { PublicationContentExposure } from "@/domain/authorization/publication-read-contract";

import type { PublicationExposureResolver } from "@/application/content/publication-read-resolvers";
import {
  PersistedPublicationAudienceBatchResolver,
  PersistedPublicationAudienceResolver,
} from "@/application/content/publication-read-resolvers";
import { CampusHomeService,type CampusHomeRequest } from "@/application/content/campus-home";
import { ListPublicationsService } from "@/application/content/list-publications";
import { ReadPublicationService } from "@/application/content/read-publication";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { DrizzlePublicationRepository } from "@/server/repositories/publication-repository";
import { createEventServices } from "@/server/events/create-event-services";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";

/**
 * Ordinary historical archives remain readable under the canonical policy.
 * In the exact local revision fixture, an actual persisted retraction is a
 * separate exposure fact. This read-side check remains active even if the
 * local retraction write flag is disabled; it never changes real exposure.
 */
function createPublicationExposureResolver(): PublicationExposureResolver {
  return {
    async resolveExposure(publications) {
      const outcomes = new Map<string, PublicationContentExposure>(
        publications.map(publication=>[publication.id,"READABLE"]),
      );
      const moderation=localModerationFixture();
      if(localModerationConfigured()&&!moderation)return new Map(publications.map(p=>[p.id,"SUPPRESSED" as const]));
      if(moderation){
        const {readLocalModerationExposure}=await import("@/server/publications/local-moderation");
        for(const publication of publications){
          if(moderation.plans.some(p=>p.tenantId===publication.tenantId&&p.noticeIds.includes(publication.id))&&!await readLocalModerationExposure(publication.tenantId,publication.id))outcomes.set(publication.id,"SUPPRESSED");
        }
        return outcomes;
      }
      const fixture=localPublicationFixture();
      if(!fixture?.revisionEnabled||fixture.reportEnabled)return outcomes;
      for(const publication of publications){
        if(publication.lifecycle!=="archived")continue;
        const plan=fixture.plans.find(candidate=>candidate.tenantId===publication.tenantId);
        if(!plan)continue;
        try{
          // Search for ANY tenant-local retract marker. Do not filter away
          // outdated or inconsistent actor/version evidence as ordinary archive.
          const result=await db.execute<{
            previous_version:number;new_version:number;actor_membership_id:string;mutation:string;
          }>(sql`SELECT previous_version,new_version,actor_membership_id,mutation
            FROM local_publication_revisions
            WHERE tenant_id=${publication.tenantId} AND publication_id=${publication.id}
              AND mutation='retract' ORDER BY new_version DESC LIMIT 2`);
          if(!Array.isArray(result.rows)){outcomes.set(publication.id,"SUPPRESSED");continue;}
          const exact=result.rows.length===1&&result.rows[0]?.mutation==="retract"&&
            result.rows[0].previous_version===publication.version-1&&result.rows[0].new_version===publication.version&&
            result.rows[0].actor_membership_id===plan.publisherMembershipId;
          // Inconsistent marker evidence is deliberately fail-closed. A
          // successful empty lookup alone preserves ordinary historical archive.
          const inconsistent=result.rows.length>0&&!exact;
          if(exact||inconsistent)outcomes.set(publication.id,"SUPPRESSED");
        }catch{outcomes.set(publication.id,"SUPPRESSED")}
      }
      return outcomes;
    },
  };
}

export function createCampusHomeService(request?:CampusHomeRequest): CampusHomeService {
  const publications = new DrizzlePublicationRepository();
  const hosted=readHostedStudentProofContract(process.env)!==null;
    const memberships = hosted&&request?.sameRequestAudienceReader?request.sameRequestAudienceReader:new DrizzleMembershipRepository();
  const exposureResolver = createPublicationExposureResolver();
  const audienceResolver = new PersistedPublicationAudienceResolver({
    publications,
    memberships,
  });
  const audienceBatchResolver = new PersistedPublicationAudienceBatchResolver({
    publications,
    memberships,
  });
  const eventServices = createEventServices(hosted?request:undefined);

  return new CampusHomeService({
    listPublications: new ListPublicationsService({
      publications,
      exposureResolver,
      audienceBatchResolver,
    }),
    readPublication: new ReadPublicationService({
      publications,
      exposureResolver,
      audienceResolver,
    }),
    events: eventServices.reads,
    parallelIndependentReads: hosted,
  });
}
