import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({ enabled: false }));

vi.mock("@/server/auth/auth", () => ({
  getAuth: () => (authState.enabled ? {} : null),
}));
vi.mock("@/components/auth/sign-in-form", () => ({
  SignInForm: () => null,
}));

import SignInPage from "./page";

describe("SignInPage English copy", () => {
  it("renders the existing unavailable state", () => {
    authState.enabled = false;
    const html = renderToStaticMarkup(createElement(SignInPage));

    expect(html).toContain("Sign-in is unavailable");
    expect(html).toContain(
      "CampusHub authentication is not enabled in this environment.",
    );
    expect(html).toContain('href="/transparency"');
    expect(html).toContain("How CampusHub handles information");
  });

  it("renders the existing sign-in heading and instruction when Auth is enabled", () => {
    authState.enabled = true;
    const html = renderToStaticMarkup(createElement(SignInPage));

    expect(html).toContain("Sign in");
    expect(html).toContain("Use the account provided for this CampusHub environment.");
    expect(html).toContain('href="/transparency"');
    expect(html).toContain("How CampusHub handles information");
  });

  it("shows the fictional-only notice in the separate valid local production proof, not signup", () => {
    authState.enabled = false;
    const run = "abcdef0123456789";
    const vars = {NODE_ENV:"production",CAMPUSHUB_AUTH_ENGINEERING_MODE:"false",CAMPUSHUB_HOSTED_TEST_MODE:"local-proof",CAMPUSHUB_AUTH_URL:"https://127.0.0.1:41799",CAMPUSHUB_AUTH_SECRET:"a".repeat(64),DATABASE_URL:"postgresql://campushub_hosted_student_"+run+":"+"b".repeat(64)+"@127.0.0.1:57891/campushub_hosted_local_"+run+"_auth_test"};
    try {
      for(const [key,value] of Object.entries(vars))vi.stubEnv(key,value);
      const html=renderToStaticMarkup(createElement(SignInPage));
      expect(html).toContain("Fictional local hosted-test proof");
      expect(html).toContain("no new registration or real student records");
      expect(html).not.toContain("Create a fictional account");
      expect(html).not.toContain("Sign-in is unavailable");
    } finally {vi.unstubAllEnvs();}
  });
});
