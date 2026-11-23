import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actionState = vi.hoisted(() => ({ error: null as string | null, pending: false }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useActionState: vi.fn(() => [actionState.error, vi.fn(), actionState.pending]),
  };
});
vi.mock("@/server/auth/actions", () => ({
  selectUniversityAction: vi.fn(),
}));

import SelectUniversityPage from "./page";

function renderPage(error: string | null, pending: boolean): string {
  actionState.error = error;
  actionState.pending = pending;
  return renderToStaticMarkup(createElement(SelectUniversityPage));
}

describe("SelectUniversityPage English copy", () => {
  beforeEach(() => {
    actionState.error = null;
    actionState.pending = false;
  });

  it("renders the existing heading, instruction, and accessible field name", () => {
    const html = renderPage(null, false);

    expect(html).toContain("Select your university");
    expect(html).toContain("Enter the university slug provided for your account.");
    expect(html).toContain("University slug");
    expect(html).toContain('name="tenantSlug"');
    expect(html).toContain('type="text"');
    expect(html).toContain('type="submit">Continue</button>');
  });

  it("renders the unchanged pending and generic error copy", () => {
    const pendingHtml = renderPage(null, true);
    expect(pendingHtml).toContain("Checking access…");
    expect(pendingHtml).toContain('disabled=""');
    expect(pendingHtml).not.toContain(
      'aria-describedby="university-selection-error"',
    );
    expect(pendingHtml).not.toContain('id="university-selection-error"');

    const errorHtml = renderPage(
      "We couldn’t verify that university. Check the slug and try again.",
      false,
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toMatch(
      /<input\b[^>]*aria-describedby="university-selection-error"/,
    );
    expect(errorHtml).toMatch(
      /<p\b[^>]*id="university-selection-error"[^>]*role="alert"/,
    );
    expect(errorHtml).toContain(
      "We couldn’t verify that university. Check the slug and try again.",
    );
  });

  it("does not expose an error description before an error exists", () => {
    const html = renderPage(null, false);

    expect(html).not.toContain("aria-describedby");
    expect(html).not.toContain('id="university-selection-error"');
  });
});
