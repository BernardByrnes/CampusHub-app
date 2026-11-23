import { toNextJsHandler } from "better-auth/next-js";

import { getAuth } from "@/server/auth/auth";

function jsonResponse(body: Readonly<{ message: string }>, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

/** Only the controlled email/password sign-in endpoint is publicly routed. */
export async function POST(request: Request): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  if (pathname !== "/api/auth/sign-in/email") {
    return jsonResponse({ message: "Not found" }, 404);
  }

  const auth = getAuth();
  if (auth === null) {
    return jsonResponse({ message: "Authentication is unavailable" }, 503);
  }

  const response = await toNextJsHandler(auth).POST(request);
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store, max-age=0");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

