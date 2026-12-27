import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Publication } from "@/domain/content/publication";
import { createOrdinaryPublicationInput, editOrdinaryPublicationInput, reusableOrdinaryPublicationContent, parseReuseDraftVersion } from "./publication-draft-fields";
import { PublicationDraftForm } from "./publication-draft-form";

const draft: Publication = {
  id: "fixture-publication",
  tenantId: "fixture-tenant",
  version: 3,
  type: "news",
  title: "Library opening hours",
  body: "The library opens at eight.",
  priority: "standard",
  visibility: "MEMBERS",
  lifecycle: "draft",
  audienceMode: "entire_tenant",
  authorOfficeLabel: "Library Office",
  publishAt: null,
  expiresAt: new Date("2027-01-01T00:00:00Z"),
  createdAt: new Date("2026-12-01T00:00:00Z"),
  updatedAt: new Date("2026-12-02T00:00:00Z"),
};

function form(editing = false) {
  const data = new FormData();
  data.set("type", "news");
  data.set("title", "Campus update");
  data.set("body", "A new campus notice.");
  if (editing) data.set("expectedVersion", "2");
  return data;
}

describe("ordinary publication draft input", () => {
  it("uses existing domain defaults with server attribution", () => {
    expect(createOrdinaryPublicationInput(form(), "Library Office")).toEqual({
      type: "news", title: "Campus update", body: "A new campus notice.",
      priority: "standard", visibility: "MEMBERS", audienceMode: "entire_tenant",
      authorOfficeLabel: "Library Office", expiresAt: null,
    });
  });

  it.each(["tenantId", "membershipId", "authorOfficeLabel", "priority", "visibility", "audienceMode", "lifecycle", "publishAt"])(
    "rejects injected %s", (key) => {
      const data = form(); data.set(key, "forged");
      expect(createOrdinaryPublicationInput(data, "Library Office")).toBeNull();
    },
  );

  it("rejects duplicate, missing, blank, file and unsupported fields", () => {
    const duplicate = form(); duplicate.append("title", "Other");
    const missing = form(); missing.delete("body");
    const blank = form(); blank.set("title", "  ");
    const file = form(); file.set("body", new Blob(["x"]));
    const invalid = form(); invalid.set("type", "event");
    for (const data of [duplicate, missing, blank, file, invalid])
      expect(createOrdinaryPublicationInput(data, "Library Office")).toBeNull();
  });

  it("ignores transport metadata without forwarding it", () => {
    const data = form(); data.set("$ACTION_ID_fixture", "transport");
    expect(createOrdinaryPublicationInput(data, "Office")).not.toHaveProperty("$ACTION_ID_fixture");
  });

  it("preserves the stale submitted version and existing noneditable fields", () => {
    expect(editOrdinaryPublicationInput(form(true), draft)).toEqual({
      expectedVersion: 2, type: "news", title: "Campus update", body: "A new campus notice.",
      priority: draft.priority, visibility: draft.visibility, authorOfficeLabel: draft.authorOfficeLabel,
      expiresAt: draft.expiresAt,
    });
  });

  it.each(["0", "1.5", "01", "9007199254740992", "1e2", ""])(
    "rejects invalid version %s", (version) => {
      const data = form(true); data.set("expectedVersion", version);
      expect(editOrdinaryPublicationInput(data, draft)).toBeNull();
    },
  );

  it("does not repurpose targeted, priority, public or published content", () => {
    for (const current of [
      { ...draft, audienceMode: "targeted" as const },
      { ...draft, priority: "priority" as const },
      { ...draft, visibility: "PUBLIC" as const },
      { ...draft, lifecycle: "published" as const },
    ]) expect(editOrdinaryPublicationInput(form(true), current)).toBeNull();
  });
});

describe("PublicationDraftForm presentation", () => {
  const action = async () => "idle" as const;
  it("shows both types in a single ordinary draft editor without publish or authority fields", () => {
    const html = renderToStaticMarkup(<PublicationDraftForm authorOfficeLabel="Library Office" action={action} />);
    for (const text of ["New publication", "Notice", "News", "Save draft", "Entire university", "Library Office"])
      expect(html).toContain(text);
    for (const name of ["tenantId", "membershipId", "authorOfficeLabel", "priority", "visibility", "audienceMode", "expectedVersion"])
      expect(html).not.toContain('name="' + name + '"');
    expect(html).not.toContain(">Publish<");
  });

  it("shows the saved draft fields, version and accessible error", () => {
    const html = renderToStaticMarkup(<PublicationDraftForm authorOfficeLabel="Library Office" draft={draft} action={action} initialState="conflict" />);
    expect(html).toContain("Edit publication");
    expect(html).toContain(draft.title);
    expect(html).toContain(draft.body);
    expect(html).toContain('name="expectedVersion"');
    expect(html).toContain('value="3"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-describedby="publication-draft-error"');
    expect(html).toContain("Your unsaved text is still here");
    expect(html).toMatch(/<button[^>]*disabled/);
  });

  it("renders no form for an ineligible draft", () => {
    const html = renderToStaticMarkup(<PublicationDraftForm authorOfficeLabel="Office" draft={{ ...draft, lifecycle: "published" }} action={action} />);
    expect(html).not.toContain("<form");
    expect(html).toContain("not available");
  });
});

describe("reuse existing ordinary draft content", () => {
  it("projects only the editable content of the exact matching current own-office draft", () => {
    expect(reusableOrdinaryPublicationContent(draft,{tenantId:draft.tenantId,officeLabel:draft.authorOfficeLabel,version:3})).toEqual({
      type:draft.type,title:draft.title,body:draft.body,
    });
  });
  it("refuses stale, foreign-tenant, wrong-office and non-ordinary source rows", () => {
    const own={tenantId:draft.tenantId,officeLabel:draft.authorOfficeLabel,version:3};
    expect(reusableOrdinaryPublicationContent(draft,{...own,version:2})).toBeNull();
    expect(reusableOrdinaryPublicationContent(draft,{...own,tenantId:"other"})).toBeNull();
    expect(reusableOrdinaryPublicationContent(draft,{...own,officeLabel:"other"})).toBeNull();
    for (const source of [{...draft,lifecycle:"published" as const},{...draft,audienceMode:"targeted" as const},{...draft,visibility:"PUBLIC" as const}])
      expect(reusableOrdinaryPublicationContent(source,own)).toBeNull();
  });
  it("parses only a safe exact version in a reuse link", () => {
    expect(parseReuseDraftVersion("3")).toBe(3);
    for(const input of [undefined,["3"],"0","03","1.5","9007199254740992","1e2"])
      expect(parseReuseDraftVersion(input)).toBeNull();
  });
  it("renders copied unsaved content, not the source ID, version or expiry", () => {
    const html=renderToStaticMarkup(<PublicationDraftForm authorOfficeLabel="Current office" reusedContent={{type:draft.type,title:draft.title,body:draft.body}} action={async()=>"idle" as const}/>);
    expect(html).toContain("New publication");
    expect(html).toContain("separate unpublished draft");
    expect(html).toContain(draft.title);
    expect(html).toContain(draft.body);
    expect(html).toContain("Current office");
    expect(html).not.toContain(draft.id);
    expect(html).not.toContain('name="expectedVersion"');
    expect(html).not.toContain("Editing version");
    expect(html).not.toContain("Library Office");
    for(const field of ["type","title","body"]) {
      expect(html).toMatch(new RegExp('<label[^>]*for="[^"]*-'+field+'"[^>]*>[^<]+</label>'));
      expect(html).toMatch(new RegExp('id="[^"]*-'+field+'"'));
    }
  });
});
