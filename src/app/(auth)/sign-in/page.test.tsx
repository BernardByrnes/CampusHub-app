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
});
