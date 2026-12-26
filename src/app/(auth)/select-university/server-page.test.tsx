import { beforeEach, describe, expect, it, vi } from "vitest";
import { type ReactElement } from "react";
const h = vi.hoisted(() => ({ connection: vi.fn(), read: vi.fn(), redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: h.connection }));
vi.mock("@/server/auth/local-university-join", () => ({ localUniversityJoinFixture: () => null }));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("@/server/auth/read-own-university-choices", () => ({ readOwnUniversityChoices: h.read }));
vi.mock("@/components/auth/select-university-form", () => ({ SelectUniversityForm: vi.fn() }));

import SelectUniversityPage from "./page";
import { SelectUniversityForm } from "@/components/auth/select-university-form";

beforeEach(() => {
  vi.resetAllMocks();
  h.connection.mockResolvedValue(undefined);
  h.redirect.mockImplementation(() => { throw new Error("redirected"); });
});
describe("request-bound university selector", () => {
  it("takes no subject/tenant input and delegates only choice DTOs to form", async () => {
    const choices = [{ slug: "a", displayName: "A" }, { slug: "b", displayName: "B" }];
    h.read.mockResolvedValue({ status: "READY", choices, incomplete: true });
    const page = await (SelectUniversityPage as (...args: unknown[]) => Promise<ReactElement>)({ searchParams: { subject: "foreign", tenant: "foreign" } });
    expect(h.connection).toHaveBeenCalledOnce();
    expect(h.read).toHaveBeenCalledExactlyOnceWith();
    expect(page.type).toBe(SelectUniversityForm);
    expect(page.props).toEqual({ choices, incomplete: true, unavailable: false });
  });
  it("requires real authenticated identity before serializing choices", async () => {
    h.read.mockResolvedValue({ status: "AUTH_REQUIRED" });
    await expect(SelectUniversityPage()).rejects.toThrow("redirected");
    expect(h.redirect).toHaveBeenCalledExactlyOnceWith("/sign-in");
  });
  it("failed read gives only neutral manual choice fallback", async () => {
    h.read.mockResolvedValue({ status: "UNAVAILABLE" });
    const page = await SelectUniversityPage();
    expect(page.props).toEqual({ choices: [], incomplete: false, unavailable: true });
  });
});
