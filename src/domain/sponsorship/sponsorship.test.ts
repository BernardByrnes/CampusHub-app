import { describe, expect, it } from "vitest";
import {
  approveSponsorshipDraft, createSponsorshipDraft, editSponsorshipDraft,
  normalizeSponsorDestination, parseSponsorshipMaterial, projectSponsorshipPlacement,
  resolveSponsorshipClick, suspendSponsorshipPlacement,
  type SponsorshipMaterial, type SponsorshipPlacement,
} from "./sponsorship";

const tenant = "10000000-0000-4000-8000-000000000001";
const otherTenant = "10000000-0000-4000-8000-000000000002";
const placementId = "20000000-0000-4000-8000-000000000001";
const sponsor = "30000000-0000-4000-8000-000000000001";
const campus = "40000000-0000-4000-8000-000000000001";
const otherCampus = "40000000-0000-4000-8000-000000000002";
const admin = "50000000-0000-4000-8000-000000000001";
const otherAdmin = "50000000-0000-4000-8000-000000000002";
const member = "60000000-0000-4000-8000-000000000001";
const material: SponsorshipMaterial = {
  tenantId: tenant, placementId, sponsorId: sponsor, sponsorVersion: 1,
  sponsorName: "Synthetic Cinema", category: "cinema", title: "A movie night",
  creativeRef: "70000000-0000-4000-8000-000000000001",
  ctaLabel: "See offer", destinationUrl: "https://cinema.example.invalid/offer",
  slot: "discover", audience: { kind: "university" },
  startsAt: "2026-12-25T09:00:00.000Z", endsAt: "2026-12-26T09:00:00.000Z",
};
const now = new Date("2026-12-25T10:00:00.000Z");
const currentPolicyVersion = "synthetic-policy-1";
const date = (value: string) => new Date(value);
const capability = {
  create: "sponsor.placement_create",
  approve: "sponsor.placement_approve",
  suspend: "sponsor.placement_suspend",
};
const authority = (version = 1, overrides: Record<string, unknown> = {}) => ({
  tenantId: tenant, placementId, version, actorId: admin, tenantActive: true,
  moduleEnabled: true, currentGuildAdmin: true, currentTerm: true, mfaCurrent: true,
  sensitiveReauthCurrent: true, currentCapabilities: Object.values(capability), ...overrides,
});
function policy(content = material, version = 1, purpose = "save", overrides: Record<string, unknown> = {}) {
  return {
    tenantId: tenant, placementId, version, purpose, material: content,
    policyVersion: currentPolicyVersion,
    checkedAt: "2026-12-25T08:00:00.000Z", expiresAt: "2026-12-27T00:00:00.000Z",
    categoryStatus: "eligible", creativeStatus: "eligible", destinationStatus: "eligible",
    platformProhibitedCategories: [], tenantProhibitedCategories: [],
    platformProhibitedDomains: [], tenantProhibitedDomains: [], ...overrides,
  };
}
function facts(content = material, version = 1, purpose = "save", overrides: Record<string, unknown> = {}) {
  return {
    currentPolicyVersion, policy: policy(content, version, purpose),
    sponsorRecord: {tenantId:content.tenantId,sponsorId:content.sponsorId,sponsorVersion:content.sponsorVersion,
      sponsorName:content.sponsorName,category:content.category},
    targetCampus: content.audience.kind === "campus"
      ? {tenantId: tenant, campusId: content.audience.campusId, active: true} : null,
    audienceEligibility: {tenantId: tenant, placementId, version, audience: content.audience, status: "eligible"},
    ...overrides,
  };
}
function affirmation(content = material, version = 1, overrides: Record<string, unknown> = {}) {
  return {tenantId: tenant, placementId, actorId: admin, draftVersion: version,
    material: content, policyVersion: currentPolicyVersion, affirmed: true, ...overrides};
}
function viewerFacts(content = material, version = 2, purpose = "serve", overrides: Record<string, unknown> = {}) {
  return {...facts(content, version, purpose),
    viewer: {tenantId: tenant, membershipId: member, eligible: true, tenantActive: true,
      moduleEnabled: true, verifiedCampusId: content.audience.kind === "campus" ? campus : null},
    frequencyEligibility: {tenantId: tenant, placementId, version, membershipId: member, purpose, status: "eligible"},
    ...overrides,
  };
}
function draft(content = material, clock = now) {
  const result = createSponsorshipDraft(content, authority(), facts(content), clock);
  expect(result.status).toBe("OK");
  if (result.status !== "OK") throw Error("Synthetic draft expected");
  return result.placement;
}
function approved(content = material, clock = now) {
  const result = approveSponsorshipDraft(draft(content, clock), 1, affirmation(content), authority(),
    facts(content, 1, "approve"), clock);
  expect(result.status).toBe("OK");
  if (result.status !== "OK") throw Error("Synthetic approved revision expected");
  return result.placement;
}

describe("strict static Sponsorship material and URL contract", () => {
  it("canonicalizes literal HTTPS hostname/default port and an IDNA hostname without fetching", () => {
    expect(normalizeSponsorDestination("HTTPS://CINEMA.Example.Invalid:443/offer")).toBe(material.destinationUrl);
    expect(normalizeSponsorDestination("https://bücher.example.invalid/offer")).toBe("https://xn--bcher-kva.example.invalid/offer");
  });
  it.each(["http://cinema.example.invalid", "https:cinema.example.invalid", "//cinema.example.invalid",
    "https://@cinema.example.invalid", "https://u:p@cinema.example.invalid", "https://cinema.example.invalid\\@evil.invalid",
    "https://cinema.example.invalid\n/x", " https://cinema.example.invalid", "https://cinema.example.invalid./",
    "https://127.0.0.1", "https://0x7f000001", "https://[::1]", "https://localhost",
    "https://app.local", "https://service.internal", "https://cinema.example.invalid:444/",
    "https://cinema.example.invalid:/", "https://cinema.example.invalid:0443/",
    "https://%63inema.example.invalid", "https://cinema.example.invalid/%0a", "https://singlelabel"])
    ("rejects ambiguous unsafe destination %s", url => expect(normalizeSponsorDestination(url)).toBeNull());
  it("normalizes material and protects exact immutable sponsor/audience revision", () => {
    const parsed = parseSponsorshipMaterial({...material, destinationUrl: "HTTPS://CINEMA.EXAMPLE.INVALID:443/offer"});
    expect(parsed).toEqual(material);
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed?.audience)).toBe(true);
  });
  it.each([
    {tenantId: ""}, {sponsorId: ""}, {placementId: "bad"}, {sponsorVersion: 0}, {sponsorVersion: 2147483648},
    {sponsorName: ""}, {title: " "}, {creativeRef: "https://remote.example.invalid/a.png"}, {ctaLabel: " "},
    {slot: "priority"}, {slot: "team"}, {audience: {kind: "verified_students"}},
    {audience: {kind: "university", assurance: "L2"}}, {audience: {kind: "campus", campusId: ""}},
    {audience: {kind: "campus", campusId: campus, behavior: "clicked"}},
    {startsAt: "2026-12-25"}, {startsAt: "2026-02-30T09:00:00.000Z"}, {startsAt: "2026-12-25T12:00:00+03:00"},
    {endsAt: material.startsAt}, {endsAt: "2026-12-24T09:00:00.000Z"}, {privateNote: "do not serialize"},
  ])("rejects malformed or held material %j", patch => expect(parseSponsorshipMaterial({...material,...patch})).toBeNull());
});

describe("synthetic exact scoped draft / approve / suspend decisions", () => {
  it("creates one draft and same current authorized Admin explicitly approves; no second actor required", () => {
    const initial = draft();
    expect(initial).toMatchObject({lifecycle:"draft",version:1,creatorId:admin,approval:null});
    expect(projectSponsorshipPlacement(initial, viewerFacts(material,1),now)).toBeNull();
    const next = approved();
    expect(next).toMatchObject({lifecycle:"approved",version:2,creatorId:admin,approval:{
      actorId:admin,draftVersion:1,approvedVersion:2,policyVersion:currentPolicyVersion,
      approvedAt:now.toISOString(),material,
    }});
    expect(Object.isFrozen(next)).toBe(true);
    expect(Object.isFrozen(next.approval?.material)).toBe(true);
  });
  it("requires separately scoped current create and approval capabilities, sensitive reauth at approval only", () => {
    expect(createSponsorshipDraft(material, authority(1,{currentCapabilities:[capability.approve]}),facts(),now).status).toBe("DENIED");
    expect(createSponsorshipDraft(material, authority(1,{sensitiveReauthCurrent:false}),facts(),now).status).toBe("OK");
    const initial = draft();
    for (const override of [{currentCapabilities:[capability.create]}, {currentCapabilities:[capability.approve]},
      {mfaCurrent:false}, {sensitiveReauthCurrent:false}, {tenantActive:false}, {moduleEnabled:false},
      {currentGuildAdmin:false}, {currentTerm:false}, {tenantId:otherTenant}, {placementId:sponsor}, {version:2}]) {
      expect(approveSponsorshipDraft(initial,1,affirmation(),authority(1,override),facts(material,1,"approve"),now).status).toBe("DENIED");
    }
    // A different independently authorized approver remains possible; not mandatory.
    expect(approveSponsorshipDraft(initial,1,affirmation(material,1,{actorId:otherAdmin}),
      authority(1,{actorId:otherAdmin,currentCapabilities:[capability.approve]}),facts(material,1,"approve"),now).status).toBe("OK");
  });
  it.each(["gambling","sports-betting","alcohol","tobacco","vaping","predatory-lending","unlicensed-lending","get-rich-quick",
    "academic-fraud","adult-content","unsafe-medical-claims","unlicensed-medical-claims","age-inappropriate-products","recruitment-application-fees"])
    ("hard blocks known prohibited canonical category even with synthetic positive receipt: %s", category => {
      const candidate = {...material, category};
      expect(createSponsorshipDraft(candidate,authority(),facts(candidate),now).status).toBe("POLICY_BLOCKED");
    });
  it("union of Platform and Tenant domain/category denials, suffix boundary not substring", () => {
    for (const override of [{platformProhibitedCategories:["cinema"]},{tenantProhibitedCategories:["cinema"]},
      {platformProhibitedDomains:["example.invalid"]},{tenantProhibitedDomains:["cinema.example.invalid"]}]) {
      expect(createSponsorshipDraft(material,authority(),facts(material,1,"save",{policy:policy(material,1,"save",override)}),now).status).toBe("POLICY_BLOCKED");
    }
    expect(createSponsorshipDraft(material,authority(),facts(material,1,"save",
      {policy:policy(material,1,"save",{tenantProhibitedDomains:["ema.example.invalid","cinema.example.invalid.evil.invalid"]})}),now).status).toBe("OK");
  });
  it.each([{categoryStatus:"unknown"},{creativeStatus:"blocked"},{destinationStatus:"unknown"},{tenantProhibitedDomains:null},
    {policyVersion:"stale"},{expiresAt:now.toISOString()},{checkedAt:"2026-12-26T00:00:00.000Z"},
    {version:2},{tenantId:otherTenant},{placementId:sponsor},{purpose:"approve"},
    {material:{...material,sponsorName:"Different sponsor"}},{material:{...material,sponsorVersion:2}},
    {material:{...material,destinationUrl:"https://different.example.invalid"}},{material:{...material,creativeRef:member}},
    {material:{...material,startsAt:"2026-12-25T09:30:00.000Z"}}])
    ("save fails closed for malformed, stale or mismatched exact evidence %j", patch => {
      expect(createSponsorshipDraft(material,authority(),facts(material,1,"save",{policy:policy(material,1,"save",patch)}),now).status).toBe("POLICY_BLOCKED");
    });
  it("requires current same-Tenant Sponsor identity and immutable revision on save", () => {
    const base=facts();
    for(const sponsorRecord of [null,{...base.sponsorRecord,tenantId:otherTenant},
      {...base.sponsorRecord,sponsorId:otherAdmin},{...base.sponsorRecord,sponsorName:"Unbound name"},
      {...base.sponsorRecord,sponsorVersion:2},{...base.sponsorRecord,category:"telecom"}]){
      expect(createSponsorshipDraft(material,authority(),{...base,sponsorRecord},now).status).toBe("DENIED");
    }
  });
  it("requires exact campus target, not silently broadened", () => {
    const local: SponsorshipMaterial = {...material,audience:{kind:"campus",campusId:campus}};
    expect(createSponsorshipDraft(local,authority(),facts(local),now).status).toBe("OK");
    for(const targetCampus of [null,{tenantId:otherTenant,campusId:campus,active:true},
      {tenantId:tenant,campusId:otherCampus,active:true},{tenantId:tenant,campusId:campus,active:false}]) {
      expect(createSponsorshipDraft(local,authority(),facts(local,1,"save",{targetCampus}),now).status).toBe("DENIED");
    }
  });
  it("draft edit increments version, invalidates old policy receipt/affirmation, no edit of approved", () => {
    const initial = draft();
    const changed = {...material, title:"A different movie night", sponsorVersion:2};
    expect(editSponsorshipDraft(initial,1,changed,authority(),facts(changed,2,"save",{policy:policy(material)}),now).status).toBe("POLICY_BLOCKED");
    const result = editSponsorshipDraft(initial,1,changed,authority(),facts(changed,2,"save"),now);
    expect(result.status).toBe("OK");
    if(result.status!=="OK")throw Error("Expected edited draft");
    expect(result.placement).toMatchObject({version:2,lifecycle:"draft",material:changed,approval:null});
    expect(approveSponsorshipDraft(result.placement,2,affirmation(),authority(2),facts(changed,2,"approve"),now).status).toBe("DENIED");
    expect(approveSponsorshipDraft(result.placement,2,affirmation(changed,2),authority(2),facts(changed,2,"approve"),now).status).toBe("OK");
    expect(editSponsorshipDraft(approved(),2,changed,authority(2),facts(changed,3,"save"),now).status).toBe("INVALID_STATE");
    expect(editSponsorshipDraft(initial,0,changed,authority(),facts(changed,2,"save"),now).status).toBe("VERSION_CONFLICT");
    expect(initial.material.title).toBe(material.title);
    const sameVersionChangedSponsor={...material,sponsorName:"Different cinema"};
    expect(editSponsorshipDraft(initial,1,sameVersionChangedSponsor,authority(),facts(sameVersionChangedSponsor,2),now).status).toBe("DENIED");
    expect(editSponsorshipDraft(result.placement,2,material,authority(2),facts(material,3),now).status).toBe("DENIED");
  });
  it("approval requires actual affirmation and exact current eligible audience; unknown cannot pass", () => {
    const initial = draft();
    for (const patch of [{affirmed:false},{actorId:otherAdmin},{policyVersion:"old"},{material:{...material,sponsorName:"Swapped"}},
      {draftVersion:2},{tenantId:otherTenant}]) {
      expect(approveSponsorshipDraft(initial,1,affirmation(material,1,patch),authority(),facts(material,1,"approve"),now).status).toBe("DENIED");
    }
    for(const status of ["unknown","blocked"]){
      const evidence = facts(material,1,"approve");
      expect(approveSponsorshipDraft(initial,1,affirmation(),authority(),{...evidence,
        audienceEligibility:{...evidence.audienceEligibility,status}},now).status).toBe("DENIED");
    }
    expect(approveSponsorshipDraft(initial,1,affirmation(),authority(),facts(material,1,"save"),now).status).toBe("POLICY_BLOCKED");
    expect(approveSponsorshipDraft(initial,1,affirmation(),authority(),facts(material,1,"approve",{sponsorRecord:null}),now).status).toBe("DENIED");
    expect(approveSponsorshipDraft(initial,1,affirmation(),authority(),facts(material,1,"approve",
      {policy:policy(material,1,"approve",{tenantProhibitedCategories:["cinema"]})}),now).status).toBe("POLICY_BLOCKED");
    expect(approveSponsorshipDraft(initial,1,affirmation(),authority(),facts(material,1,"approve"),date(material.endsAt)).status).toBe("INVALID_STATE");
  });
  it("suspends scheduled/live approved on exact current version, does not require create/approval or stepup, no resume", () => {
    const scheduled = {...material,startsAt:"2026-12-26T08:00:00.000Z"};
    for(const current of [approved(),approved(scheduled)]){
      const actor = authority(2,{currentCapabilities:[capability.suspend],sensitiveReauthCurrent:false,moduleEnabled:false});
      expect(suspendSponsorshipPlacement(current,1,actor,now).status).toBe("VERSION_CONFLICT");
      const result=suspendSponsorshipPlacement(current,2,actor,now);
      expect(result.status).toBe("OK");
      if(result.status!=="OK")throw Error("Expected suspension");
      expect(result.placement).toMatchObject({version:3,lifecycle:"suspended",approval:current.approval});
      expect(projectSponsorshipPlacement(result.placement,viewerFacts(current.material,3),now)).toBeNull();
      expect(approveSponsorshipDraft(result.placement,3,affirmation(current.material,3),authority(3),facts(current.material,3,"approve"),now).status).toBe("INVALID_STATE");
    }
  });
  it("denies version overflow before state change", () => {
    const max = {...draft(),version:2147483647} as SponsorshipPlacement;
    expect(editSponsorshipDraft(max,2147483647,material,authority(2147483647),facts(material,2147483647,"save"),now).status).toBe("INVALID_STATE");
    // Approval must leave one version available for mandatory safety suspension.
    const nearlyMax={...draft(),version:2147483646} as SponsorshipPlacement;
    expect(approveSponsorshipDraft(nearlyMax,2147483646,affirmation(material,2147483646),authority(2147483646),
      facts(material,2147483646,"approve"),now).status).toBe("INVALID_STATE");
  });
});

describe("unexposed synthetic student projection and click recheck", () => {
  it("exact start inclusive/end exclusive; safe labelled card contains no URL or private/student data", () => {
    const current=approved(material,date("2026-12-25T08:30:00.000Z"));
    expect(projectSponsorshipPlacement(approved(),viewerFacts(),date(material.startsAt))).toBeNull(); // approved only later
    expect(projectSponsorshipPlacement(current,viewerFacts(),date(material.startsAt))).toEqual({
      placementId,label:"Sponsored",sponsorName:material.sponsorName,title:material.title,creativeRef:material.creativeRef,
      ctaLabel:material.ctaLabel,audienceExplanation:"Shown to students at this university.",
    });
    expect(projectSponsorshipPlacement(current,viewerFacts(),date("2026-12-25T08:59:59.999Z"))).toBeNull();
    expect(projectSponsorshipPlacement(current,viewerFacts(),date(material.endsAt))).toBeNull();
    expect(resolveSponsorshipClick(current,viewerFacts(material,2,"click"),now)).toBe(material.destinationUrl);
    expect(resolveSponsorshipClick(current,viewerFacts(),now)).toBeNull();
  });
  it("requires fresh exact policy, immutable approved Sponsor and material, and current tenant/member/module", () => {
    const current=approved();
    const changes=[{currentPolicyVersion:"new-policy"},
      {policy:policy(material,2,"serve",{expiresAt:now.toISOString()})},
      {policy:policy(material,2,"serve",{destinationStatus:"blocked"})},
      {viewer:{...viewerFacts().viewer,tenantId:otherTenant}},
      {viewer:{...viewerFacts().viewer,eligible:false}},
      {viewer:{...viewerFacts().viewer,moduleEnabled:false}},
      {sponsorRecord:{...facts().sponsorRecord,sponsorVersion:2}},
      {audienceEligibility:{...viewerFacts().audienceEligibility,status:"unknown"}},
      {frequencyEligibility:{...viewerFacts().frequencyEligibility,status:"blocked"}},
      {frequencyEligibility:{...viewerFacts().frequencyEligibility,membershipId:otherAdmin}}];
    for(const changed of changes)expect(projectSponsorshipPlacement(current,viewerFacts(material,2,"serve",changed),now)).toBeNull();
    const swapped={...current,material:{...material,sponsorVersion:2,sponsorName:"Swapped"}} as SponsorshipPlacement;
    expect(projectSponsorshipPlacement(swapped,viewerFacts(swapped.material),now)).toBeNull();
    expect(resolveSponsorshipClick(swapped,viewerFacts(swapped.material,2,"click"),now)).toBeNull();
    expect(resolveSponsorshipClick(current,viewerFacts(material,2,"click",
      {viewer:{...viewerFacts().viewer,moduleEnabled:false}}),now)).toBeNull();
  });
  it("exact campus membership and active target required, no fallback", () => {
    const local: SponsorshipMaterial={...material,audience:{kind:"campus",campusId:campus}};
    const current=approved(local);
    expect(projectSponsorshipPlacement(current,viewerFacts(local),now)?.audienceExplanation).toBe("Shown to students at this campus.");
    for(const verifiedCampusId of [null,otherCampus]){
      const base=viewerFacts(local);
      expect(projectSponsorshipPlacement(current,{...base,viewer:{...base.viewer,verifiedCampusId}},now)).toBeNull();
    }
    expect(projectSponsorshipPlacement(current,viewerFacts(local,2,"serve",{targetCampus:null}),now)).toBeNull();
  });
});
