import { localSponsorFixture } from "@/server/sponsorship/local-sponsor-fixture";
import { changeLocalSponsor } from "@/server/sponsorship/local-sponsorship";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store, max-age=0", "Referrer-Policy": "no-referrer" };
const fail = (status: number) => Response.json({ message: "Sponsorship request could not be completed." }, { status, headers });
async function body(request: Request): Promise<unknown> {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^[0-9]{1,4}$/.test(length) || Number(length) > 1024)) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(1024);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > bytes.length) { void reader.cancel().catch(()=>{}); return null; }
      bytes.set(value, size); size += value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0,size)));
  } catch { return null; } finally { reader.releaseLock(); }
}

export async function POST(request: Request) {
  const fixture = localSponsorFixture();
  if (!fixture) return fail(404);
  try {
    const internal = new URL(request.url), origin = new URL(fixture.origin);
    if (request.headers.get("host") !== origin.host || internal.protocol !== origin.protocol ||
        internal.port !== origin.port || !["localhost","127.0.0.1"].includes(internal.hostname) ||
        request.headers.get("origin") !== fixture.origin ||
        request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") return fail(403);
    const value = await body(request);
    if (!value) return fail(400);
    const result = await changeLocalSponsor(value);
    if (result && ["CREATED","CHANGED","NO_CHANGE"].includes(result.kind)) return Response.json({status:"DONE"},{headers});
    return fail(result?.kind === "VERSION_CONFLICT" ? 409 : 403);
  } catch { return fail(503); }
}
