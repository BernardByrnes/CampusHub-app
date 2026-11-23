import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hookState = vi.hoisted(() => ({ values: [] as unknown[] }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: vi.fn(() => [hookState.values.shift(), vi.fn()]),
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

import { SignInForm } from "./sign-in-form";

function renderForm(pending: boolean, error: string | null): string {
  hookState.values = [pending, error];
  return renderToStaticMarkup(createElement(SignInForm));
}

describe("SignInForm English copy", () => {
  beforeEach(() => {
    hookState.values = [];
  });

  it("renders the existing labels and submit copy with the same input names", () => {
    const html = renderForm(false, null);

    expect(html).toContain("Sign in");
    expect(html).toContain("Email");
    expect(html).toContain('name="email"');
    expect(html).toContain('type="email"');
    expect(html).toContain('autoComplete="username"');
    expect(html).toContain("Password");
    expect(html).toContain('name="password"');
    expect(html).toContain('type="password"');
    expect(html).toContain('type="submit">Sign in</button>');
  });

  it("renders the unchanged pending and alert copy", () => {
    const pendingHtml = renderForm(true, null);
    expect(pendingHtml).toContain("Signing in…");
    expect(pendingHtml).toContain('disabled=""');
    expect(pendingHtml).not.toContain('aria-describedby="sign-in-error"');
    expect(pendingHtml).not.toContain('id="sign-in-error"');

    const errorHtml = renderForm(false, "We couldn’t sign you in. Check your details and try again.");
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toMatch(/<form\b[^>]*aria-describedby="sign-in-error"/);
    expect(errorHtml).toMatch(/<p\b[^>]*id="sign-in-error"[^>]*role="alert"/);
    expect(errorHtml).toContain("We couldn’t sign you in. Check your details and try again.");
    expect(errorHtml).not.toContain("email address");
    expect(errorHtml).not.toContain("password is incorrect");
  });

  it("does not expose an error description before an error exists", () => {
    const html = renderForm(false, null);

    expect(html).not.toContain("aria-describedby");
    expect(html).not.toContain('id="sign-in-error"');
  });
});
