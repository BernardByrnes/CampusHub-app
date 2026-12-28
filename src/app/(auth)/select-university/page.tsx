import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { SelectUniversityForm } from "@/components/auth/select-university-form";
import { localUniversityJoinFixture } from "@/server/auth/local-university-join";
import { localMfaFixture } from "@/server/auth/local-mfa-fixture";
import { readOwnUniversityChoices } from "@/server/auth/read-own-university-choices";
import {localGuildAnalyticsActor,localGuildAnalyticsFixture} from "@/server/analytics/local-guild-analytics-fixture";
import {localProfileFixture} from "@/server/membership/local-profile-fixture";
import {localDerivedReviewActor} from "@/server/membership/local-derived-review-fixture";
import {localPendingMembershipActor,localPendingMembershipFixture} from "@/server/membership/local-pending-membership-fixture";
import {localRegistrationFixture} from "@/server/auth/local-registration-fixture";
import {localTenantSetupFixture} from "@/server/tenancy/local-tenant-setup-fixture";
import {localGovernanceFixture} from "@/server/governance/local-governance-fixture";
import {localOpportunityFixture} from "@/server/opportunities/local-opportunity-fixture";
import {localModerationFixture} from "@/server/publications/local-moderation-fixture";
import {localAffiliationActor,localAffiliationFixture} from "@/server/membership/local-affiliation-fixture";

export default async function SelectUniversityPage() {
  await connection();
  if(localRegistrationFixture()){
    const pending=await (await import("@/server/auth/local-registration")).readLocalRegistrationPending(await headers());
    if(pending)redirect("/registration-campus?tenant="+encodeURIComponent(pending.tenant));
  }
  const result = await readOwnUniversityChoices();
  if (result.status === "AUTH_REQUIRED") redirect("/sign-in");

  const fixture = localUniversityJoinFixture();
  const showJoin = fixture !== null && (await headers()).get("host") === new URL(fixture.origin).host;
  const mfa = localMfaFixture();
  const showSecurity = mfa !== null && (await headers()).get("host") === new URL(mfa.origin).host;
  const showPendingRequest=localPendingMembershipFixture()!==null&&(await localPendingMembershipActor(await headers()))!==null;
  const reviewActor=localProfileFixture()?.reviewEnabled?await localDerivedReviewActor(await headers()):null;
  const rosterView=localPendingMembershipFixture()?.plan.rosterReviews?await (await import("@/server/membership/local-roster-review")).readLocalRosterReview(await headers()):null;
  const roster=rosterView?.status==="ready"?rosterView:null;
  const bulkView=localPendingMembershipFixture()?.bulkEnabled?await (await import("@/server/membership/local-roster-review")).readLocalBulkRosterQueue(await headers()):null;
  const bulk=bulkView?.status==="ready"?bulkView:null;
  const affiliation=localAffiliationFixture(),affiliationActor=affiliation?await localAffiliationActor(await headers()):null;
    const derivedView=affiliation?.integrated?await (await import("@/server/membership/local-derived-review")).readLocalDerivedReview(await headers()):null;
    const integratedDerived=derivedView?.status==="ready"?derivedView:null;
    const renewalView=affiliation?.integrated?await (await import("@/server/membership/local-affiliation-currentness")).readLocalCurrentnessReviewer(await headers()):null;
    const renewalReviewer=renewalView?.status==="ready"?renewalView:null;
  const catalogueView=localPendingMembershipFixture()?.catalogueEnabled?await (await import("@/server/membership/local-catalogue-settings")).readLocalCatalogueSettings(await headers()):null;
  const catalogue=catalogueView?.status==="ready"?catalogueView:null;
  const setupView=localTenantSetupFixture()?await (await import("@/server/tenancy/local-tenant-setup")).readLocalTenantSetup(await headers()):null;
  const setup=setupView?.status==="ready"?setupView:null;
  const governance=localGovernanceFixture()?await (await import("@/server/governance/local-governance")).readLocalGovernance(await headers()):null;
  const opportunity=localOpportunityFixture()?await (await import("@/server/opportunities/local-opportunity-review")).readLocalOpportunityReview(await headers()):null;
  const reportAdmin=localModerationFixture()?await (await import("@/server/publications/local-moderation")).readLocalModerationView(await headers(),undefined,"admin"):null;
  const analyticsActor=localGuildAnalyticsFixture()?await localGuildAnalyticsActor(await headers()):null;

  return (
    <SelectUniversityForm
      choices={result.status === "READY" ? result.choices : []}
      incomplete={result.status === "READY" && result.incomplete}
      unavailable={result.status === "UNAVAILABLE"}
      {...(showJoin || showSecurity || showPendingRequest || reviewActor || analyticsActor || roster || catalogue || bulk || affiliationActor || integratedDerived || renewalReviewer || setup || governance || opportunity || reportAdmin ? { extra: <div className="grid gap-3">
          {reportAdmin && <Link href={"/reports-admin?tenant="+encodeURIComponent(reportAdmin.tenant)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">University Reports</Link>}
          {opportunity&&<Link href={"/publisher/opportunity-review?tenant="+encodeURIComponent(opportunity.tenant)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">Opportunity review</Link>}
          {governance&&<Link href={"/university-admin?tenant="+encodeURIComponent(governance.tenant)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">University admin</Link>}
          {setup && <Link href={"/tenant-setup?tenant="+encodeURIComponent(setup.tenant)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">Fictional university setup</Link>}
          {affiliationActor && <Link href="/membership-renewal" prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">Check membership currentness</Link>}
          {integratedDerived && <Link href={"/profile-review?tenant="+encodeURIComponent(integratedDerived.tenant)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">{integratedDerived.kind==="student"?"Request academic correction":"Review fictional academic correction"}</Link>}
          {renewalReviewer && <Link href={"/membership-currentness-review?tenant="+encodeURIComponent(renewalReviewer.tenant)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">Review fictional renewal</Link>}
          {bulk && <Link href={"/membership-review-queue?tenant="+encodeURIComponent(bulk.tenant)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">Membership review queue</Link>}
          {catalogue && <Link href={"/academic-catalogue?tenant="+encodeURIComponent(catalogue.tenant)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">Academic catalogue settings</Link>}
          {roster && <Link href={"/membership-roster-review?tenant="+encodeURIComponent(roster.tenant)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">{roster.kind==="student"?"Membership request status":"Review fictional roster match"}</Link>}
          {analyticsActor && <Link href={"/guild-overview?tenant="+encodeURIComponent(analyticsActor.plan.tenantSlug)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">Fictional Guild overview</Link>}
          {reviewActor && <Link href={"/profile-review?tenant="+encodeURIComponent(reviewActor.plan.tenantSlug)} prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">{reviewActor.kind==="student"?"Request or check membership review":"Review fictional membership requests"}</Link>}
          {showPendingRequest && <Link href="/membership-request" prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">Request university membership</Link>}
        {showJoin && <Link href="/join-university" prefetch={false}
          className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">
          Join a university with a code
        </Link>}
        {showSecurity && <Link href="/account-security" prefetch={false}
          className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">
          Account security
        </Link>}
      </div> } : {})}
    />
  );
}