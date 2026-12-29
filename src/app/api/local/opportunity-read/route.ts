import { parseOpportunityBoardFilter } from "@/domain/opportunities/opportunity-search";
import { isUuid } from "@/domain/identifiers/uuid";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { localHostedOpportunityOrigin } from "@/server/opportunities/local-hosted-opportunity-mode";
import { readStudentOpportunities } from "@/server/opportunities/read-student-opportunities";

export const runtime = "nodejs";
const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
const fail = (status: number) => Response.json({ message: "This opportunity search is not available." }, { status, headers });
const LIMIT = 1024;

async function boundedBody(request: Request): Promise<unknown> {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d{1,4}$/.test(length) || Number(length) > LIMIT)) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(LIMIT);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > LIMIT) { void reader.cancel().catch(() => {}); return null; }
      bytes.set(value, size);
      size += value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
  } catch { return null; } finally { reader.releaseLock(); }
}

/** POST keeps the search text out of URLs and referrers. This route performs
 * no writes and returns only the same authorized, bounded summaries as the page. */
export async function POST(request: Request) {
  const origin = localHostedOpportunityOrigin();
  if (!origin) return fail(404);
  if (request.headers.get("host") !== new URL(origin).host || request.headers.get("origin") !== origin ||
      request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") return fail(403);

  const value = await boundedBody(request);
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail(400);
  const wire = value as Record<string, unknown>;
  const fields = ["tenant", "type", "keyword", "afterId"];
  if (Object.keys(wire).length !== fields.length || !fields.every(field => Object.hasOwn(wire, field)) ||
      typeof wire.tenant !== "string" || !isValidTenantSlug(wire.tenant) ||
      (wire.afterId !== null && !isUuid(wire.afterId))) return fail(400);
  const filter = parseOpportunityBoardFilter(wire.type, wire.keyword);
  if (!filter?.terms.length) return fail(400);

  const result = await readStudentOpportunities({
    expectedTenantSlug: wire.tenant,
    page: { afterId: wire.afterId, type: filter.type, keyword: filter.terms.join(" ") },
  });
  if (result.status === "INVALID_PAGE") return fail(409);
  if (result.status !== "COLLECTION" || !("hostedReadOnly" in result) || !result.hostedReadOnly || !result.pagination) {
    return fail(result.status === "UNAVAILABLE" ? 503 : 403);
  }
  return Response.json({
    opportunities: result.opportunities,
    complete: result.complete,
    nextAfterId: result.pagination.nextAfterId,
  }, { headers });
}
