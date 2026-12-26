import {
  allowLocalUniversityJoinAttempt,
  currentLocalUniversityJoinActor,
  executeLocalUniversityJoin,
  localUniversityJoinFixture,
  readLocalUniversityJoinInput,
} from "@/server/auth/local-university-join";

export const runtime = "nodejs";

function json(value: object, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const deny = (status: number) => json({ message: "This join request is unavailable." }, status);

export async function POST(request: Request) {
  try {
    const fixture = localUniversityJoinFixture();
    if (!fixture) return deny(404);
    const origin = new URL(fixture.origin);
    const internal = new URL(request.url);
    if (request.headers.get("host") !== origin.host ||
        internal.protocol !== origin.protocol || internal.port !== origin.port ||
        !["localhost", "127.0.0.1"].includes(internal.hostname)) return deny(404);
    if (request.headers.get("origin") !== fixture.origin ||
        request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return deny(403);
    const actor = await currentLocalUniversityJoinActor(request.headers);
    if (!actor) return deny(401);
    if (!allowLocalUniversityJoinAttempt(actor)) return deny(429);
    const input = await readLocalUniversityJoinInput(request);
    if (!input) return deny(400);
    const result = await executeLocalUniversityJoin(fixture, actor, input);
    return result === null ? deny(400) : json(result);
  } catch {
    return deny(503);
  }
}
