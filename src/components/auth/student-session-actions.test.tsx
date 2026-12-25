import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn() }));
import { signOutAction } from "@/server/auth/actions";
import { StudentSessionActions } from "./student-session-actions";
import { StudentUniversitySwitchLink } from "./student-university-switch-link";
import { StudentSignOutSubmit } from "./student-sign-out-submit";

describe("shared student campus session actions", () => {
  it("uses the existing fixed switch and exact server sign-out, no tenant or account form authority", () => {
    const el = StudentSessionActions();
    const children = (el.props as { children: ReactNode[] }).children;
    expect(children[0]).toMatchObject({ type: StudentUniversitySwitchLink });
    const form = children[1] as ReactElement<{ action: unknown; children: ReactNode }>;
    expect(form.type).toBe("form");
    expect(form.props.action).toBe(signOutAction);
    expect(isValidElement(form.props.children)).toBe(true);
    expect(form.props.children).toMatchObject({ type: StudentSignOutSubmit, props: { idleLabel: "Sign out" } });
    const html = renderToStaticMarkup(el);
    expect(html).toContain('href="/select-university"');
    expect(html).toContain(">Switch university</a>");
    expect(html).toContain(">Sign out</button>");
    expect(html).toContain("min-h-11");
    expect(html).toContain("focus-visible:outline-2");
    expect(html).not.toContain('name="tenantSlug"');
    expect(html).not.toContain('name="identitySubjectId"');
    expect(html.match(/<form\b/g)).toHaveLength(1);
  });
});
