import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { encodePublicationCursor } from "@/domain/content/publication-collection";

const state = vi.hoisted(() => ({
  access: null as unknown,
  hosted: null as null|{mode:"local"|"remote"},
  contextOptions: [] as unknown[],
  contextRequests: [] as unknown[],
  detailFactoryModuleEvaluated: false,
  detailFactoriesCreated: 0,
  detailCalls: [] as unknown[],
  detailResult: null as unknown,
  detailThrows: false,
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (destination: string) => {
    throw new Error("REDIRECT:" + destination);
  },
}));

vi.mock("@/server/config/hosted-read-proof-contract",()=>({readHostedStudentProofContract:()=>state.hosted}));
vi.mock("@/server/context/student-home-context", () => ({
  resolveStudentHomeContext: async (input: unknown,_dependencies?:unknown,options?:unknown) => {
    state.contextRequests.push(input);
    state.contextOptions.push(options);
    return state.access;
  },
}));

vi.mock("@/server/auth/actions", () => ({
  signOutAction: vi.fn(),
}));

vi.mock("@/server/home/create-campus-home-service", () => {
  state.detailFactoryModuleEvaluated = true;
  return {
    createCampusHomeService: () => {
      state.detailFactoriesCreated += 1;
      return {
        getDetail: async (input: unknown) => {
          state.detailCalls.push(input);
          if (state.detailThrows) {
            throw new Error("PRIVATE_PUBLICATION_FAILURE_CANARY");
          }
          return state.detailResult;
        },
      };
    },
  };
});

const tenantId = "00000000-0000-4000-8000-000000000001";
const membershipId = "00000000-0000-4000-8000-000000000002";
const validPublicationId = "ABCDEF12-3456-4ABC-8DEF-1234567890AB";
const validReturnCursor = encodePublicationCursor({
  publishAt: new Date("2026-12-01T08:30:00.000Z"),
  id: "00000000-0000-4000-8000-000000000011",
});
if (validReturnCursor === null) {
  throw new Error("The synthetic return cursor must encode.");
}
const trustedRequest = {
  context: {
    identitySubjectId: "synthetic-student",
    tenantId,
    membershipId,
    tenantStatus: "active",
    membershipStatus: "verified",
    assuranceLevel: "L2",
  },
  tenantFacts: {
    tenantId,
    tenantStatus: "active",
    publicSurfacePermitted: false,
    onLeaveReadEnabled: false,
    alumniPublicReadEnabled: false,
  },
  tenantDisplayName: "Trusted Campus",
  tenantTimezone: "Africa/Nairobi",
} as const;

function foundPublication() {
  return {
    id: validPublicationId,
    type: "notice",
    priority: "standard",
    title: "Trusted update",
    excerpt: "A trusted publication excerpt.",
    authorOfficeLabel: "Registrar",
    publishedAt: new Date("2026-12-01T08:30:00.000Z"),
    publishedAtLabel: "1 Dec 2026, 11:30",
    body: "A trusted publication body.",
  };
}

function readyAccess() {
  return {
    status: "READY",
    tenantSlug: "trusted-campus",
    request: trustedRequest,
  };
}

function trackedMalformedParams() {
  let wasRead = false;
  const params = {
    then(resolve: (value: { publicationId: string }) => unknown) {
      wasRead = true;
      return Promise.resolve(resolve({ publicationId: "malformed" }));
    },
  } as unknown as Promise<{ publicationId: string }>;

  return { params, wasRead: () => wasRead };
}

function markup(output: unknown): string {
  return renderToStaticMarkup(output as never);
}

function expectState(output: unknown, componentName: string): void {
  expect(output).toMatchObject({ type: expect.any(Function) });
  expect((output as { type?: { name?: string } }).type?.name).toBe(
    componentName,
  );
}

function resetState(): void {
  state.access = { status: "DENIED" };
  state.hosted=null;state.contextOptions.length=0;
  state.contextRequests.length = 0;
  state.detailFactoryModuleEvaluated = false;
  state.detailFactoriesCreated = 0;
  state.detailCalls.length = 0;
  state.detailResult = null;
  state.detailThrows = false;
}

describe("Student Publication detail route guards", () => {
  beforeEach(() => {
    vi.resetModules();
    resetState();
  });

  it("rejects malformed IDs before loading the Publication detail service", async () => {
    state.access = readyAccess();
    const { default: route } = await import("./page");

    await expect(
      route({
        params: Promise.resolve({ publicationId: "not-a-publication-id" }),
        searchParams: Promise.resolve({ tenant: "trusted-campus" }),
      }),
    ).rejects.toThrow("NOT_FOUND");

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "trusted-campus" },
    ]);
    expect(state.detailFactoryModuleEvaluated).toBe(false);
    expect(state.detailFactoriesCreated).toBe(0);
    expect(state.detailCalls).toEqual([]);
  });

  it.each([
    ["AUTH_REQUIRED", "REDIRECT:/sign-in"],
    ["SELECTION_REQUIRED", "REDIRECT:/select-university"],
    ["DENIED", "NOT_FOUND"],
  ])("keeps %s ahead of malformed Publication ID handling", async (status, expected) => {
    state.access = { status };
    const { default: route } = await import("./page");
    const trackedParams = trackedMalformedParams();

    await expect(
      route({
        params: trackedParams.params,
        searchParams: Promise.resolve({ tenant: "requested-campus" }),
      }),
    ).rejects.toThrow(expected);

    expect(trackedParams.wasRead()).toBe(false);
    expect(state.detailFactoryModuleEvaluated).toBe(false);
    expect(state.detailFactoriesCreated).toBe(0);
    expect(state.detailCalls).toEqual([]);
  });

  it("passes a valid Publication ID unchanged with the trusted request", async () => {
    state.access = readyAccess();
    state.detailResult = {
      outcome: "FOUND",
      publication: foundPublication(),
    };
    const { default: route } = await import("./page");

    const output = await route({
      params: Promise.resolve({ publicationId: validPublicationId }),
      searchParams: Promise.resolve({
        tenant: "untrusted-campus",
        fromCursor: validReturnCursor,
      }),
    });

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "untrusted-campus" },
    ]);
    expect(state.detailFactoryModuleEvaluated).toBe(true);
    expect(state.detailFactoriesCreated).toBe(1);
    expect(state.detailCalls).toEqual([
      {
        ...trustedRequest,
        publicationId: validPublicationId,
        now: expect.any(Date),
      },
    ]);
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "trusted-campus",
      tenantDisplayName: "Trusted Campus",
      tenantTimezone: trustedRequest.tenantTimezone,
      publication: { id: validPublicationId, title: "Trusted update" },
      returnCursor: validReturnCursor,
    });
    const returnLink = markup(output).match(
      /<a\b(?=[^>]*href="([^"]+)")[^>]*>Back to Campus Home<\/a>/,
    );
    expect(returnLink?.[1]).toBe(
      `/?tenant=trusted-campus&amp;cursor=${validReturnCursor}`,
    );
  });

  it.each([
    { label: "absent", fromCursor: undefined },
    { label: "malformed", fromCursor: "not-a-valid-publication-cursor" },
    { label: "repeated", fromCursor: [validReturnCursor, validReturnCursor] },
    { label: "oversized", fromCursor: "x".repeat(513) },
  ])("returns to the first Campus Home page for an $label cursor", async ({
    fromCursor,
  }) => {
    state.access = readyAccess();
    state.detailResult = {
      outcome: "FOUND",
      publication: foundPublication(),
    };
    const { default: route } = await import("./page");
    const searchParams = {
      tenant: "untrusted-campus",
      ...(fromCursor === undefined ? {} : { fromCursor }),
    };

    const output = await route({
      params: Promise.resolve({ publicationId: validPublicationId }),
      searchParams: Promise.resolve(searchParams),
    });

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "untrusted-campus" },
    ]);
    expect(state.detailCalls).toEqual([
      {
        ...trustedRequest,
        publicationId: validPublicationId,
        now: expect.any(Date),
      },
    ]);
    const props = (output as { props: Record<string, unknown> }).props;
    expect(props.returnCursor).toBeUndefined();
    expect(props).toMatchObject({
      tenantSlug: "trusted-campus",
      tenantDisplayName: "Trusted Campus",
      publication: { id: validPublicationId, title: "Trusted update" },
    });
    const returnLink = markup(output).match(
      /<a\b(?=[^>]*href="([^"]+)")[^>]*>Back to Campus Home<\/a>/,
    );
    expect(returnLink?.[1]).toBe("/?tenant=trusted-campus");
  });

  it("uses not-found for a valid but missing Publication", async () => {
    state.access = readyAccess();
    state.detailResult = { outcome: "NOT_FOUND" };
    const { default: route } = await import("./page");

    await expect(
      route({
        params: Promise.resolve({ publicationId: validPublicationId }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NOT_FOUND");

    expect(state.detailFactoriesCreated).toBe(1);
    expect(state.detailCalls).toHaveLength(1);
    expect(state.detailCalls[0]).toMatchObject({
      ...trustedRequest,
      publicationId: validPublicationId,
      now: expect.any(Date),
    });
  });

  it("renders a generic unavailable fallback with one accessible route home", async () => {
    const { default: PublicationNotFound } = await import("./not-found");
    const html = markup(PublicationNotFound());
    const heading = html.match(/<h1\b[^>]*>(.*?)<\/h1>/)?.[1];
    const anchors = [
      ...html.matchAll(/<a\b(?=[^>]*href="([^"]*)")[^>]*>(.*?)<\/a>/g),
    ];
    const visibleText = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

    expect(heading).toBe("This publication is unavailable.");
    expect(visibleText).toBe(
      "This publication is unavailable. Back to Campus Home",
    );
    expect(anchors).toHaveLength(1);
    expect(anchors[0]?.[1]).toBe("/");
    expect(anchors[0]?.[2]).toBe("Back to Campus Home");
    expect(anchors[0]?.[0]).toContain("min-h-11");
    expect(anchors[0]?.[0]).toContain("min-w-11");
    expect(anchors[0]?.[0]).toContain("focus-visible:outline-2");
    expect(anchors[0]?.[0]).toContain("focus-visible:outline-offset-4");
    expect(anchors[0]?.[0]).toContain("focus-visible:outline-slate-950");
    expect(html).not.toContain(validPublicationId);
    expect(html).not.toContain("trusted-campus");
    expect(html).not.toContain(validReturnCursor);
    expect(html).not.toContain("PRIVATE_PUBLICATION_FAILURE_CANARY");
  });

  it("keeps the same-address retry when the detail service throws", async () => {
    state.access = readyAccess();
    state.detailThrows = true;
    const { default: route } = await import("./page");

    const output = await route({
      params: Promise.resolve({ publicationId: validPublicationId }),
      searchParams: Promise.resolve({
        tenant: "requested-campus",
        fromCursor: validReturnCursor,
        debug: "PRIVATE_QUERY_CANARY",
      }),
    });

    expectState(output, "CampusHomeErrorState");
    const html = markup(output);
    expect(html).toContain(
      `href="/?tenant=trusted-campus&amp;cursor=${encodeURIComponent(validReturnCursor)}"`,
    );
    expect(html).toMatch(/<a\b[^>]*href=""/);
    expect(html).toContain(">Try again</a>");
    expect(html).toContain(">Back to Campus Home</a>");
    expect(html).not.toContain(validPublicationId);
    expect(html).not.toContain("requested-campus");
    expect(html).not.toContain("PRIVATE_QUERY_CANARY");
    expect(html).not.toContain("untrusted-campus");
    expect(html).not.toContain("PRIVATE_PUBLICATION_FAILURE_CANARY");
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "requested-campus" },
    ]);
    expect(state.detailFactoriesCreated).toBe(1);
    expect(state.detailCalls).toHaveLength(1);
    expect(state.detailCalls[0]).toMatchObject({
      ...trustedRequest,
      publicationId: validPublicationId,
      now: expect.any(Date),
    });
  });

  it.each([
    { label: "absent", fromCursor: undefined },
    { label: "repeated", fromCursor: [validReturnCursor, validReturnCursor] },
    { label: "malformed", fromCursor: "not-a-valid-publication-cursor" },
  ])("returns to the resolved feed without a cursor when the $label cursor accompanies a read failure", async ({
    fromCursor,
  }) => {
    state.access = readyAccess();
    state.detailThrows = true;
    const { default: route } = await import("./page");
    const searchParams = {
      tenant: "requested-campus",
      unrelated: "PRIVATE_QUERY_CANARY",
      ...(fromCursor === undefined ? {} : { fromCursor }),
    };

    const output = await route({
      params: Promise.resolve({ publicationId: validPublicationId }),
      searchParams: Promise.resolve(searchParams),
    });

    expectState(output, "CampusHomeErrorState");
    const html = markup(output);
    expect(html).toContain('href="/?tenant=trusted-campus"');
    expect(html).toMatch(/<a\b[^>]*href=""/);
    expect(html).toContain(">Try again</a>");
    expect(html).toContain(">Back to Campus Home</a>");
    expect(html).not.toContain(validPublicationId);
    expect(html).not.toContain("requested-campus");
    expect(html).not.toContain("PRIVATE_QUERY_CANARY");
    expect(html).not.toContain("PRIVATE_PUBLICATION_FAILURE_CANARY");
    expect(state.detailFactoriesCreated).toBe(1);
    expect(state.detailCalls).toHaveLength(1);
  });

  it("keeps the root return before university resolution", async () => {
    state.access = { status: "UNAVAILABLE" };
    const { default: route } = await import("./page");

    const output = await route({
      params: Promise.resolve({ publicationId: validPublicationId }),
      searchParams: Promise.resolve({
        tenant: "requested-campus",
        fromCursor: validReturnCursor,
        unrelated: "PRIVATE_QUERY_CANARY",
      }),
    });

    expectState(output, "CampusHomeErrorState");
    const html = markup(output);
    expect(html).toContain('href="/"');
    expect(html).toMatch(/<a\b[^>]*href=""/);
    expect(html).toContain(">Try again</a>");
    expect(html).toContain(">Back to Campus Home</a>");
    expect(html).not.toContain(validPublicationId);
    expect(html).not.toContain("requested-campus");
    expect(html).not.toContain("PRIVATE_QUERY_CANARY");
    expect(html).not.toContain(validReturnCursor);
    expect(html).not.toContain("PRIVATE_PUBLICATION_FAILURE_CANARY");
    expect(state.detailFactoryModuleEvaluated).toBe(false);
    expect(state.detailCalls).toEqual([]);
  });
  it("uses each authorized Publication title in metadata with the trusted request", async () => {
    const { generateMetadata } = await import("./page");
    const publications = [
      {
        id: validPublicationId,
        title: "Trusted update",
        tenantHint: "requested-campus-one",
      },
      {
        id: "00000000-0000-4000-8000-000000000021",
        title: "A different trusted update",
        tenantHint: "requested-campus-two",
      },
    ];

    for (const publication of publications) {
      state.access = readyAccess();
      state.detailResult = {
        outcome: "FOUND",
        publication: {
          ...foundPublication(),
          id: publication.id,
          title: publication.title,
        },
      };

      await expect(
        generateMetadata({
          params: Promise.resolve({ publicationId: publication.id }),
          searchParams: Promise.resolve({ tenant: publication.tenantHint }),
        }),
      ).resolves.toEqual({ title: `${publication.title} | CampusHub` });
    }

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "requested-campus-one" },
      { mode: "current", expectedTenantSlug: "requested-campus-two" },
    ]);
    expect(state.detailFactoriesCreated).toBe(2);
    expect(state.detailCalls).toEqual(
      publications.map(({ id }) => ({
        ...trustedRequest,
        publicationId: id,
        now: expect.any(Date),
      })),
    );
  });

  it("keeps generic metadata without reading unresolved IDs or loading details", async () => {
    const { generateMetadata } = await import("./page");
    const { metadata: layoutMetadata } = await import("./layout");
    const unavailableStates = [
      "AUTH_REQUIRED",
      "SELECTION_REQUIRED",
      "DENIED",
      "UNAVAILABLE",
    ] as const;

    expect(layoutMetadata.title).toBe("Publication details | CampusHub");

    for (const status of unavailableStates) {
      state.access = { status };
      const trackedParams = trackedMalformedParams();
      const metadata = await generateMetadata({
        params: trackedParams.params,
        searchParams: Promise.resolve({
          tenant: "REQUEST_TENANT_CANARY",
          debug: "PRIVATE_QUERY_CANARY",
        }),
      });

      expect(metadata).toEqual({ title: "Publication details | CampusHub" });
      expect(JSON.stringify(metadata)).not.toContain("REQUEST_TENANT_CANARY");
      expect(JSON.stringify(metadata)).not.toContain("PRIVATE_QUERY_CANARY");
      expect(trackedParams.wasRead()).toBe(false);
    }

    state.access = readyAccess();
    const malformedParams = trackedMalformedParams();
    const malformedMetadata = await generateMetadata({
      params: malformedParams.params,
      searchParams: Promise.resolve({
        tenant: "REQUEST_TENANT_CANARY",
        debug: "PRIVATE_QUERY_CANARY",
      }),
    });

    expect(malformedMetadata).toEqual({
      title: "Publication details | CampusHub",
    });
    expect(malformedParams.wasRead()).toBe(true);
    expect(state.detailFactoryModuleEvaluated).toBe(false);
    expect(state.detailFactoriesCreated).toBe(0);
    expect(state.detailCalls).toEqual([]);
  });

  it("keeps generic metadata for missing and failed reads without exposing values", async () => {
    const { generateMetadata } = await import("./page");
    const readCases = [
      {
        detailResult: { outcome: "NOT_FOUND" },
        detailThrows: false,
      },
      {
        detailResult: {
          outcome: "FOUND",
          publication: {
            ...foundPublication(),
            title: "PRIVATE_PUBLICATION_CONTENT_CANARY",
          },
        },
        detailThrows: true,
      },
    ];

    for (const readCase of readCases) {
      state.access = readyAccess();
      state.detailResult = readCase.detailResult;
      state.detailThrows = readCase.detailThrows;
      const metadata = await generateMetadata({
        params: Promise.resolve({ publicationId: validPublicationId }),
        searchParams: Promise.resolve({
          tenant: "REQUEST_TENANT_CANARY",
          debug: "PRIVATE_QUERY_CANARY",
        }),
      });
      const serialized = JSON.stringify(metadata);

      expect(metadata).toEqual({ title: "Publication details | CampusHub" });
      expect(serialized).not.toContain("REQUEST_TENANT_CANARY");
      expect(serialized).not.toContain("PRIVATE_QUERY_CANARY");
      expect(serialized).not.toContain("PRIVATE_PUBLICATION_CONTENT_CANARY");
      expect(serialized).not.toContain("PRIVATE_PUBLICATION_FAILURE_CANARY");
    }

    expect(state.detailFactoriesCreated).toBe(2);
    expect(state.detailCalls).toEqual(
      readCases.map(() => ({
        ...trustedRequest,
        publicationId: validPublicationId,
        now: expect.any(Date),
      })),
    );
  });

});


describe("admitted fictional hosted publication detail",()=>{
 beforeEach(()=>{vi.resetModules();resetState()});
 it.each(["local","remote"] as const)("uses the existing fresh hosted student context and visible read-only disclosure for %s",async mode=>{
   state.hosted={mode};state.access=readyAccess();state.detailResult={outcome:"FOUND",publication:foundPublication()};
   const {default:route}=await import("./page");
   const html=markup(await route({params:Promise.resolve({publicationId:validPublicationId}),searchParams:Promise.resolve({tenant:"trusted-campus",fromView:"updates",fromQ:"trusted"})}));
   expect(state.contextOptions).toEqual([{localHostedReadOnly:true}]);expect(state.detailCalls).toHaveLength(1);
   expect(html).toContain("A trusted publication body.");expect(html).toContain(mode==="remote"?"Fictional hosted-test proof":"Fictional local hosted-test proof");expect(html).toContain("This notice is read-only.");expect(html).not.toContain("Report publication");
   expect(html).toContain("view=updates&amp;q=trusted");
 });
 it("keeps denied or anonymous context before any detail query",async()=>{
   state.hosted={mode:"remote"};state.access={status:"AUTH_REQUIRED"};const {default:route}=await import("./page");
   await expect(route({params:Promise.resolve({publicationId:validPublicationId}),searchParams:Promise.resolve({tenant:"trusted-campus"})})).rejects.toThrow("REDIRECT:/sign-in");
   expect(state.contextOptions).toEqual([{localHostedReadOnly:true}]);expect(state.detailCalls).toEqual([]);
 });
});
