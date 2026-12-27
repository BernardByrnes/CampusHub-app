import { beforeEach, describe, expect, it, vi } from "vitest";
import { Children, isValidElement, type ReactElement } from "react";
const h = vi.hoisted(() => ({ connection: vi.fn(), read: vi.fn(), redirect: vi.fn(), headers: vi.fn(), pending: vi.fn(), pendingActor: vi.fn(), roster: vi.fn(), bulk: vi.fn(), affiliationFixture: vi.fn(), affiliationActor: vi.fn() }));
vi.mock("@/server/membership/local-affiliation-fixture", () => ({localAffiliationFixture:h.affiliationFixture,localAffiliationActor:h.affiliationActor}));
vi.mock("next/headers", () => ({ headers: h.headers, cookies: vi.fn() }));
vi.mock("@/server/membership/local-pending-membership-fixture", () => ({ localPendingMembershipFixture:h.pending, localPendingMembershipActor:h.pendingActor }));
vi.mock("@/server/membership/local-roster-review", () => ({ readLocalRosterReview:h.roster, readLocalBulkRosterQueue:h.bulk }));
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
  h.headers.mockResolvedValue(new Headers({host:"127.0.0.1:61234"}));
  h.pending.mockReturnValue(null); h.pendingActor.mockResolvedValue(null);
  h.affiliationFixture.mockReturnValue(null); h.affiliationActor.mockResolvedValue(null);
  h.roster.mockResolvedValue({status:"unavailable"}); h.bulk.mockResolvedValue({status:"unavailable"});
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
  it("renders the own scoped bulk membership link only for an available signed bulk queue", async () => {
    h.read.mockResolvedValue({status:"READY",choices:[],incomplete:false});
    h.pending.mockReturnValue({bulkEnabled:true,plan:{rosterReviews:[{}]}});
    h.bulk.mockResolvedValue({status:"ready",tenant:"bulk-alpha-0123456789abcdef",label:"Fictional Alpha",rows:[]});
    const page=await SelectUniversityPage();
    const links=Children.toArray(page.props.extra.props.children).filter(isValidElement) as ReactElement<{href:string;children:unknown;prefetch?:boolean}>[];
    expect(links).toContainEqual(expect.objectContaining({props:expect.objectContaining({href:"/membership-review-queue?tenant=bulk-alpha-0123456789abcdef",children:"Membership review queue",prefetch:false})}));
    expect(h.bulk).toHaveBeenCalledWith(expect.any(Headers));
    h.bulk.mockResolvedValue({status:"unavailable"});
    expect((await SelectUniversityPage()).props.extra).toBeUndefined();
    h.roster.mockResolvedValue({status:"ready",kind:"student",tenant:"bulk-alpha-0123456789abcdef"});
    const own=(await SelectUniversityPage()).props.extra;
    const ownLinks=Children.toArray(own.props.children).filter(isValidElement) as ReactElement<{href:string;children:unknown}>[];
    expect(ownLinks).toContainEqual(expect.objectContaining({props:expect.objectContaining({children:"Membership request status"})}));
    expect(ownLinks.some(l=>l.props.children==="Membership review queue")).toBe(false);
  });
  it("mounts exact own currentness link only for signed admitted local fixture subject",async()=>{
    h.read.mockResolvedValue({status:"READY",choices:[],incomplete:false});
    h.affiliationFixture.mockReturnValue({origin:"http://127.0.0.1:61234"});
    h.affiliationActor.mockResolvedValue({subjectId:"own-fictional"});
    const page=await SelectUniversityPage();
    const links=Children.toArray(page.props.extra.props.children).filter(isValidElement) as ReactElement<{href:string;children:unknown}>[];
    expect(links).toContainEqual(expect.objectContaining({props:expect.objectContaining({href:"/membership-renewal",children:"Check membership currentness"})}));
    h.affiliationActor.mockResolvedValue(null);
    expect((await SelectUniversityPage()).props.extra).toBeUndefined();
    h.affiliationFixture.mockReturnValue(null);
    expect((await SelectUniversityPage()).props.extra).toBeUndefined();
  });
});
