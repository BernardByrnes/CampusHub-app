import { toNextJsHandler } from "better-auth/next-js";

import { getAuth, getLocalHostedStudentAuth, getRemoteHostedStudentAuth } from "@/server/auth/auth";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import {readLocalRegistrationBody,rebuildLocalRegistrationBody} from "@/server/auth/local-registration-body";
import {registrationEmail,registrationPassword} from "@/domain/auth/local-registration";
import {localRegistrationConfigured,localRegistrationFixture,serializeLocalRegistration} from "@/server/auth/local-registration-fixture";
import { localMfaFixture, serializeLocalMfa } from "@/server/auth/local-mfa-fixture";

function jsonResponse(body: Readonly<{ message: string }>, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

function providerResponseHeaders(response: Response): Headers {
  const headers = new Headers({ "Cache-Control": "private, no-store, max-age=0" });
  // Preserve individual provider cookies, including commas in Expires and
  // deletion/challenge cookies. Never forward provider body/credential headers
  // or stale content-length/encoding.
  for (const cookie of response.headers.getSetCookie()) {
    headers.append("Set-Cookie", cookie);
  }
  if (response.status === 429) {
    for (const name of ["X-Retry-After", "Retry-After"]) {
      const value = response.headers.get(name);
      if (value !== null && /^[0-9]+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0) {
        headers.set(name, value);
      }
    }
  }
  return headers;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function projectProviderResponse(response: Response, isTotp: boolean, registration=false): Promise<Response> {
  const headers = providerResponseHeaders(response);
  const unavailable = () => Response.json({ message: "Authentication is unavailable" }, { status: 502, headers });

  if (!response.ok) {
    // The browser needs only the meaningful HTTP status and rate-limit header.
    // Do not expose provider error text, redirect URLs, or credential metadata.
    if (response.status < 400 || response.status > 599) return unavailable();
    return Response.json({
      message: response.status >= 500 ? "Authentication is unavailable" : "Authentication request failed",
    }, { status: registration&&response.status>=400&&response.status<500&&response.status!==429?401:response.status, headers });
  }

  const mediaType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") return unavailable();
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return unavailable();
  }
  if (!record(body)) return unavailable();

  if ("twoFactorRedirect" in body && body.twoFactorRedirect !== false) {
    if (body.twoFactorRedirect !== true || isTotp || !Array.isArray(body.twoFactorMethods) || !body.twoFactorMethods.includes("totp")) return unavailable();
    return Response.json({ twoFactorRedirect: true, twoFactorMethods: ["totp"] }, { status: response.status, headers });
  }
  if (!record(body.user) || typeof body.user.id !== "string" || body.user.id.trim().length === 0) return unavailable();
  // The controlled form needs only its own account ID to navigate. The signed
  // provider cookie is HttpOnly; do not return raw bearer/session/user fields.
  return Response.json({ user: { id: body.user.id } }, { status: response.status, headers });
}

/** Controlled engineering sign-in and TOTP challenge only; no enrollment/reset routes. */
export async function POST(request: Request): Promise<Response> {
  if (process.env.CAMPUSHUB_HOSTED_TEST_MODE) return dispatchHostedStudentSignIn(request);
  const fixture = localMfaFixture(),registration=localRegistrationFixture();
  if(localRegistrationConfigured()){
    if(!registration)return jsonResponse({message:"Authentication is unavailable"},503);
    if(request.headers.get("host")!==new URL(registration.origin).host||request.headers.get("origin")!==registration.origin)return jsonResponse({message:"Authentication request failed"},403);
  }
  if (process.env.CAMPUSHUB_LOCAL_MFA === "1") {
    if (!fixture) return jsonResponse({ message: "Authentication is unavailable" }, 503);
    if (request.headers.get("host") !== new URL(fixture.origin).host ||
        request.headers.get("origin") !== fixture.origin) return jsonResponse({ message: "Authentication request failed" }, 403);
  }
  try {
    return await serializeLocalRegistration(()=>serializeLocalMfa(() => dispatchAuthPost(request, fixture !== null,registration!==null)));
  } catch {
    return jsonResponse({ message: "Authentication is unavailable" }, 503);
  }
}

async function dispatchHostedStudentSignIn(request: Request): Promise<Response> {
  try {
    const contract=readHostedStudentProofContract(process.env);
    if (!contract) return jsonResponse({message:"Authentication is unavailable"},503);
    if (new URL(request.url).pathname!=="/api/auth/sign-in/email") return jsonResponse({message:"Not found"},404);
    if (request.headers.get("origin")!==contract.origin) return jsonResponse({message:"Authentication request failed"},403);
    const body:unknown=await readLocalRegistrationBody(request);
    if (!record(body) || Object.keys(body).length!==3 || body.rememberMe!==false ||
        !registrationPassword(body.password) ||
        !["alpha-"+contract.run+"@example.invalid","beta-"+contract.run+"@example.invalid"].includes(typeof body.email==="string"?body.email:""))
      return jsonResponse({message:"Authentication request failed"},401);
    const auth=await (contract.mode==="remote"?getRemoteHostedStudentAuth(request.headers):getLocalHostedStudentAuth(request.headers));
    if (!auth) return jsonResponse({message:"Authentication is unavailable"},503);
    const narrowed=rebuildLocalRegistrationBody(request,{email:body.email,password:body.password,rememberMe:false});
    return await projectProviderResponse(await toNextJsHandler(auth).POST(narrowed),false,true);
  } catch { return jsonResponse({message:"Authentication is unavailable"},503); }
}

async function dispatchAuthPost(request: Request, localMfa: boolean, registration=false): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  const isTotp = pathname === "/api/auth/two-factor/verify-totp";
  if (pathname !== "/api/auth/sign-in/email" && !isTotp) {
    return jsonResponse({ message: "Not found" }, 404);
  }

  if(registration){
    let body:unknown;try{body=await readLocalRegistrationBody(request)}catch{return jsonResponse({message:"Authentication request failed"},401)}
    if(!record(body))return jsonResponse({message:"Authentication request failed"},401);
    if(isTotp){
      if(Object.keys(body).length!==1||typeof body.code!=="string"||!/^\d{6}$/.test(body.code))return jsonResponse({message:"Authentication request failed"},401);
      request=rebuildLocalRegistrationBody(request,{code:body.code});
    }else{
      if(Object.keys(body).length!==3||body.rememberMe!==false||!registrationEmail(body.email)||!registrationPassword(body.password))return jsonResponse({message:"Authentication request failed"},401);
      request=rebuildLocalRegistrationBody(request,{email:body.email,password:body.password,rememberMe:false});
    }
  } else {
    // The ordinary engineering login and TOTP route are also closed schemas.
    // Reuse the bounded native JSON reader, including its stream deadline, before
    // passing a fresh reviewed body to the provider. No arbitrary provider options.
    let body:unknown;try{body=await readLocalRegistrationBody(request)}catch{return jsonResponse({message:"Invalid authentication request"},400)}
    if(!record(body))return jsonResponse({message:"Invalid authentication request"},400);
    if(isTotp){
      if(Object.keys(body).length!==1||typeof body.code!=="string"||!/^\d{6}$/.test(body.code))return jsonResponse({message:"Invalid verification request"},400);
      request=rebuildLocalRegistrationBody(request,{code:body.code});
    }else{
      const keys=Object.keys(body);
      if(keys.some(key=>!["email","password","rememberMe"].includes(key))||
         !Object.hasOwn(body,"email")||!Object.hasOwn(body,"password")||
         typeof body.email!=="string"||body.email.length<3||body.email.length>254||!body.email.includes("@")||/[\u0000-\u001f\u007f]/u.test(body.email)||
         typeof body.password!=="string"||body.password.length===0||new TextEncoder().encode(body.password).length>256||
         (Object.hasOwn(body,"rememberMe")&&typeof body.rememberMe!=="boolean"))return jsonResponse({message:"Invalid authentication request"},400);
      request=rebuildLocalRegistrationBody(request,{email:body.email,password:body.password,...(typeof body.rememberMe==="boolean"?{rememberMe:body.rememberMe}:{})});
    }
  }
  let auth: ReturnType<typeof getAuth>;
  try {
    auth = getAuth();
  } catch {
    return jsonResponse({ message: "Authentication is unavailable" }, 503);
  }
  if (auth === null) {
    return jsonResponse({ message: "Authentication is unavailable" }, 503);
  }

  if (isTotp && localMfa) {
    const signed = await auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } });
    if (signed) return jsonResponse({ message: "Authentication request failed" }, 403);
  }

  try {
    return await projectProviderResponse(await toNextJsHandler(auth).POST(request), isTotp,registration);
  } catch {
    return jsonResponse({ message: "Authentication is unavailable" }, 503);
  }
}
