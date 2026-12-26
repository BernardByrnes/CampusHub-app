import "server-only";

import type { CampusHomePublicationDetail } from "@/application/content/campus-home";
import { sql } from "drizzle-orm";
import { isUuid } from "@/domain/identifiers/uuid";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { db } from "@/server/db/client";
import { createCampusHomeService } from "@/server/home/create-campus-home-service";
import { localPublicationFixture } from "./local-publication-fixture";

import { parseLocalReportInput } from "@/domain/content/local-publication-report-input";

export type LocalReportResult = "received" | "stale" | "invalid" | "failed";

async function localReportContext(tenantSlug: string) {
  const fixture = localPublicationFixture();
  if (!fixture?.reportEnabled) return null;
  const plan = fixture.plans.find(item => item.tenantSlug === tenantSlug);
  if (!plan?.studentId || !plan.studentMembershipId) return null;
  const access = await resolveStudentHomeContext({ mode: "current", expectedTenantSlug: tenantSlug });
  if (access.status !== "READY") return null;
  const current = access.request.context;
  if (current.tenantId !== plan.tenantId || current.identitySubjectId !== plan.studentId ||
      current.membershipId !== plan.studentMembershipId) return null;
  return { access, plan: { ...plan, studentId: plan.studentId, studentMembershipId: plan.studentMembershipId } };
}

type ReportContext = NonNullable<Awaited<ReturnType<typeof localReportContext>>>;
function currentReportPublication(ctx: ReportContext, publicationId: string) {
  const p = ctx.plan;
  return sql`
    FROM publications publication
      JOIN tenants tenant ON tenant.id=publication.tenant_id
      JOIN memberships member ON member.tenant_id=tenant.id
    WHERE tenant.id=${p.tenantId} AND tenant.status='active'
      AND member.id=${p.studentMembershipId}
      AND member.identity_subject_id=${p.studentId} AND member.lifecycle='verified'
      AND publication.id=${publicationId}
      AND publication.lifecycle='published' AND publication.visibility='MEMBERS'
      AND publication.audience_mode='entire_tenant' AND publication.priority='standard'
      AND publication.author_office_label=${p.officeLabel}
      AND publication.publish_at<=now()
      AND (publication.expires_at IS NULL OR publication.expires_at>now())
  `;
}

type CurrentRow = { version: number; type: string; title: string; body: string; published_at: Date; received: boolean };
async function currentRow(ctx: ReportContext, publicationId: string) {
  const p = ctx.plan;
  const result = await db.execute<CurrentRow>(sql`
    SELECT publication.version, publication.type, publication.title, publication.body, publication.publish_at AS published_at,
      EXISTS (SELECT 1 FROM local_publication_reports receipt
        WHERE receipt.tenant_id=publication.tenant_id AND receipt.publication_id=publication.id
          AND receipt.publication_version=publication.version AND receipt.membership_id=${p.studentMembershipId}) AS received
      ${currentReportPublication(ctx, publicationId)}
  `);
  return result.rows[0] ?? null;
}

function matchesDisplay(row: CurrentRow, detail: CampusHomePublicationDetail) {
  return row.type===detail.type && row.title===detail.title && row.body===detail.body &&
    new Date(row.published_at).getTime()===detail.publishedAt.getTime();
}

/** Only the exact fictional ordinary publication currently rendered by the canonical student reader. */
export async function readLocalPublicationReport(tenantSlug: string, detail: CampusHomePublicationDetail) {
  if (!isUuid(detail.id)) return null;
  try {
    const context = await localReportContext(tenantSlug);
    if (!context) return null;
    const row = await currentRow(context,detail.id);
    return row && matchesDisplay(row,detail) ? { version: row.version, received: row.received } : null;
  } catch { return null; }
}

export async function submitLocalPublicationReport(tenantSlug: string, publicationId: string, version: number, form: FormData): Promise<LocalReportResult> {
  if (!isUuid(publicationId) || !Number.isSafeInteger(version) || version < 1) return "invalid";
  const report = parseLocalReportInput(form);
  if (!report) return "invalid";
  try {
    const context = await localReportContext(tenantSlug);
    if (!context) return "stale";
    const canonical = await createCampusHomeService().getDetail({...context.access.request, publicationId, now:new Date()});
    if (canonical.outcome !== "FOUND") return "stale";
    const row = await currentRow(context,publicationId);
    if (!row || row.version!==version || !matchesDisplay(row,canonical.publication)) return "stale";
    if (row.received) return "received";
    // One statement takes a fresh current published version and eligible student.
    // Existing exact version receipt cannot be replaced by a duplicate request.
    const result = await db.execute<{ inserted: number }>(sql`
      INSERT INTO local_publication_reports (tenant_id,publication_id,publication_version,membership_id,reason,note)
        SELECT publication.tenant_id,publication.id,publication.version,member.id,${report.reason},${report.note}
        ${currentReportPublication(context,publicationId)}
        AND publication.version=${version}
        ON CONFLICT (tenant_id,publication_id,publication_version,membership_id) DO NOTHING
        RETURNING 1 AS inserted
    `);
    if(result.rows.length===1)return "received";
    const existing = await currentRow(context,publicationId);
    return existing && existing.version===version && existing.received ? "received" : "stale";
  } catch { return "failed"; }
}
