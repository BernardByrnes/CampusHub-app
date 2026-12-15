import { toNextJsHandler } from "better-auth/next-js";

import { getAuth } from "@/server/auth/auth";

function jsonResponse(body: Readonly<{ message: string }>, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

/** Controlled engineering sign-in and TOTP challenge only; no enrollment/reset routes. */
export async function POST(request: Request): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  const isTotp = pathname === "/api/auth/two-factor/verify-totp";
  if (pathname !== "/api/auth/sign-in/email" && !isTotp) {
    return jsonResponse({ message: "Not found" }, 404);
  }

  const auth = getAuth();
  if (auth === null) {
    return jsonResponse({ message: "Authentication is unavailable" }, 503);
  }

  if (isTotp) {
    // The browser may submit a code, but cannot request trusted-device bypass
    // or any other provider option. The provider verifies its own challenge.
    let body: unknown;
    try {
      body = await request.clone().json();
    } catch {
      return jsonResponse({ message: "Invalid verification request" }, 400);
    }
    if (
      typeof body !== "object" || body === null ||
      Object.keys(body).length !== 1 ||
      !("code" in body) || typeof body.code !== "string" ||
      !/^\d{6}$/.test(body.code)
    ) {
      return jsonResponse({ message: "Invalid verification request" }, 400);
    }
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

