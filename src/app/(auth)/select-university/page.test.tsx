import {
  createElement,
  isValidElement,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authContent } from "@/components/auth/auth-content";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";

const actionState = vi.hoisted(() => ({
  error: null as string | null,
  pending: false,
  tenantSlug: "",
  submissionKind: "manual" as "manual" | "choice",
}));
const actionStubs = vi.hoisted(() => ({
  continueAction: vi.fn(),
  signOutAction: vi.fn(),
}));
const formStatusState = vi.hoisted(() => ({ pending: false }));
const focusState = vi.hoisted(() => ({
  ref: { current: null as HTMLElement | null },
  effect: undefined as (() => void) | undefined,
}));
const universitySelectionInstruction =
  "Enter the university code provided for your existing CampusHub account.";
const universitySlugFormatInstruction =
  "Use up to 80 characters. Use lowercase letters and digits, with single hyphens between groups.";
const universitySlugPattern = String.raw`\s*(?=[^\s]{1,80}\s*$)[a-z0-9]+(?:-[a-z0-9]+)*\s*`;

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useActionState: vi.fn(() => [
      actionState.error,
      actionStubs.continueAction,
      actionState.pending,
    ]),
    useState: vi.fn((initial: unknown) => initial === "manual" ? [
      actionState.submissionKind,
      (value: "manual" | "choice") => { actionState.submissionKind = value; },
    ] : [
      actionState.tenantSlug,
      (value: string) => { actionState.tenantSlug = value; },
    ]),
    useRef: vi.fn(() => focusState.ref),
    useEffect: vi.fn((effect: () => void) => {
      focusState.effect = effect;
    }),
  };
});
vi.mock("react-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-dom")>();
  return {
    ...actual,
    useFormStatus: vi.fn(() => ({
      pending: formStatusState.pending,
      data: null,
      method: null,
      action: null,
    })),
  };
});
vi.mock("@/server/auth/actions", () => ({
  selectUniversityAction: vi.fn(),
  signOutAction: actionStubs.signOutAction,
}));

import { signOutAction } from "@/server/auth/actions";
import { StudentSignOutSubmit } from "@/components/auth/student-sign-out-submit";
import SelectUniversityError from "./error";
import { SelectUniversityForm as SelectUniversityPage } from "@/components/auth/select-university-form";

describe("SelectUniversityError", () => {
  it("renders fixed selection recovery copy with an accessible fresh-GET link", () => {
    const syntheticError = new Error("synthetic secret failure details");
    const ErrorComponent: ComponentType<{ error: Error }> = SelectUniversityError;
    const html = renderToStaticMarkup(
      createElement(ErrorComponent, { error: syntheticError }),
    );
    const retryLink = html.match(/<a\b[^>]*>Try again<\/a>/)?.[0];

    expect(html).toContain(authContent.universitySelection.heading);
    const alertText = html.match(
      /<p\b(?=[^>]*\brole="alert")[^>]*>([\s\S]*?)<\/p>/,
    )?.[1];
    expect(alertText).toBe(authContent.universitySelection.retryMessage);
    expect(retryLink).toBeDefined();
    expect(retryLink).toContain('href="/select-university"');
    expect(retryLink).toContain("min-h-11");
    expect(retryLink).toContain("min-w-11");
    expect(retryLink).toContain("focus-visible:outline-2");
    expect(retryLink).toContain("focus-visible:outline-offset-4");
    expect(retryLink).toContain("focus-visible:outline-slate-950");
    expect(html).not.toContain(syntheticError.message);
    expect(html).not.toMatch(/<form\b/);
  });
});

function pageElement(error: string | null, pending: boolean): ReactElement {
  actionState.error = error;
  actionState.pending = pending;
  return SelectUniversityPage();
}

function renderPage(error: string | null, pending: boolean): string {
  return renderToStaticMarkup(pageElement(error, pending));
}

function statusTexts(html: string): string[] {
  return [
    ...html.matchAll(/<p class="sr-only" role="status">([\s\S]*?)<\/p>/g),
  ].map(([, text]) => text ?? "");
}

type SlugInput = ReactElement<{
  autoCapitalize: string;
  autoComplete: string;
  autoCorrect: string;
  name: string;
  onChange: (event: { currentTarget: { value: string } }) => void;
  pattern: string;
  required: boolean;
  spellCheck: boolean;
  title: string;
  type: string;
  value: string;
}>;

type FormElement = ReactElement<{
  action: unknown;
  children?: ReactNode;
  onSubmitCapture?: (event: {
    nativeEvent: { submitter: HTMLElement | null };
  }) => void;
}>;

type SignOutSubmitElement = ReactElement<{ idleLabel: string }>;

function findSlugInput(node: ReactNode): SlugInput | undefined {
  if (!isValidElement(node)) {
    return undefined;
  }

  const props = node.props as { children?: ReactNode; name?: string };
  if (node.type === "input" && props.name === "tenantSlug") {
    return node as SlugInput;
  }

  const children = Array.isArray(props.children) ? props.children : [props.children];
  for (const child of children) {
    const input = findSlugInput(child);
    if (input) return input;
  }

  return undefined;
}

function requireSlugInput(node: ReactNode): SlugInput {
  const input = findSlugInput(node);
  if (!input) throw new Error("University slug input was not rendered.");
  return input;
}

function requireSelectionForm(page: ReactNode): FormElement {
  if (!isValidElement(page)) {
    throw new Error("University selection page was not rendered.");
  }

  const pageChildren = (page.props as { children?: ReactNode }).children;
  const children = Array.isArray(pageChildren) ? pageChildren : [pageChildren];
  const selectionForm = children.find(
    (child) => isValidElement(child) && child.type === "form",
  );
  if (!isValidElement(selectionForm)) {
    throw new Error("University selection form was not rendered.");
  }

  return selectionForm as FormElement;
}

function renderedSlugInput(html: string): string {
  const input = html.match(/<input\b(?=[^>]*\bname="tenantSlug")[^>]*>/)?.[0];
  if (!input) throw new Error("University slug input markup was not rendered.");
  return input;
}

function expectSlugDescription(html: string, expectedDescription: string): void {
  const instruction = html.match(
    /<p\b(?=[^>]*\bid="university-selection-instruction")[^>]*>([\s\S]*?)<\/p>/,
  )?.[1];
  expect(instruction).toBe(
    `${universitySelectionInstruction} ${universitySlugFormatInstruction}`,
  );

  const describedBy = renderedSlugInput(html).match(
    /\baria-describedby="([^"]+)"/,
  )?.[1];
  expect(describedBy).toBe(expectedDescription);
}

function expectSignOutForm(page: ReactNode): void {
  if (!isValidElement(page)) {
    throw new Error("University selection page was not rendered.");
  }

  const pageChildren = (page.props as { children?: ReactNode }).children;
  const children = Array.isArray(pageChildren) ? pageChildren : [pageChildren];
  const forms = children.filter(
    (child) => isValidElement(child) && child.type === "form",
  ) as FormElement[];
  expect(forms).toHaveLength(2);

  const [selectionForm, signOutForm] = forms;
  if (!selectionForm || !signOutForm) {
    throw new Error("Both university selection forms were not rendered.");
  }

  const signOutSubmit = signOutForm.props.children;
  expect(isValidElement(signOutSubmit)).toBe(true);
  if (!isValidElement(signOutSubmit)) {
    throw new Error("Sign out submit component was not rendered.");
  }

  const submit = signOutSubmit as SignOutSubmitElement;
  expect(submit.type).toBe(StudentSignOutSubmit);
  expect(submit.props.idleLabel).toBe("Sign out");
  expect(signOutForm.props.action).toBe(signOutAction);
  expect(signOutForm).not.toBe(selectionForm);
  expect(selectionForm.props.action).toBe(actionStubs.continueAction);

  const slugInput = requireSlugInput(selectionForm);
  expect(slugInput.props.autoCapitalize).toBe("none");
  expect(slugInput.props.autoCorrect).toBe("off");
  expect(slugInput.props.autoComplete).toBe("off");
  expect(slugInput.props.name).toBe("tenantSlug");
  expect(slugInput.props.required).toBe(true);
  expect(slugInput.props.spellCheck).toBe(false);
  expect(slugInput.props.type).toBe("text");
}

function expectSignOutMarkup(
  html: string,
  label: "Sign out" | "Signing out…",
  pending: boolean,
): void {
  const button = html.match(
    /<button\b(?=[^>]*\btype="submit")[^>]*>(?:Sign out|Signing out…)<\/button>/,
  )?.[0];
  expect(button).toContain(`>${label}</button>`);
  expect(button).toContain("min-h-11");
  expect(button).toContain("min-w-11");
  expect(button).toContain("focus-visible:outline-2");
  expect(button).toContain("focus-visible:outline-offset-4");
  expect(button).toContain("focus-visible:outline-slate-950");
  if (pending) {
    expect(button).toMatch(/\sdisabled(?:\s|=|>)/);
  } else {
    expect(button).not.toMatch(/\sdisabled(?:\s|=|>)/);
  }
}

describe("SelectUniversityPage English copy", () => {
  beforeEach(() => {
    actionState.error = null;
    actionState.pending = false;
    actionState.tenantSlug = "";
    actionState.submissionKind = "manual";
    formStatusState.pending = false;
    focusState.ref.current = null;
    focusState.effect = undefined;
  });

  it("restores Continue focus only after an inline rejection when submission owned focus", () => {
    const body = {} as HTMLElement;
    let activeElement: Element | null = body;
    const ownerDocument = {
      body,
      get activeElement() {
        return activeElement;
      },
    } as Document;
    const makeSubmitter = () => {
      const submitter = {
        ownerDocument,
        isConnected: true,
        focus: vi.fn(() => {
          activeElement = submitter;
        }),
      } as unknown as HTMLButtonElement;
      return submitter;
    };
    const selectionError =
      "We couldn’t verify that university. Check the code and try again.";
    const captureSubmitter = (submitter: HTMLElement) => {
      const page = pageElement(null, false);
      expectSignOutForm(page);
      const onSubmitCapture = requireSelectionForm(page).props.onSubmitCapture;
      if (!onSubmitCapture) {
        throw new Error("University selection submit capture was not rendered.");
      }
      onSubmitCapture({ nativeEvent: { submitter } });
    };
    const runEffect = (error: string | null, pending: boolean) => {
      pageElement(error, pending);
      if (!focusState.effect) {
        throw new Error("University selection focus effect was not captured.");
      }
      focusState.effect();
    };

    const continueButton = makeSubmitter();
    activeElement = continueButton;
    captureSubmitter(continueButton);
    expect(focusState.ref.current).toBe(continueButton);

    activeElement = body;
    runEffect(null, true);
    expect(activeElement).toBe(body);
    expect(continueButton.focus).not.toHaveBeenCalled();
    expect(focusState.ref.current).toBe(continueButton);

    runEffect(selectionError, false);
    expect(continueButton.focus).toHaveBeenCalledOnce();
    expect(activeElement).toBe(continueButton);
    expect(focusState.ref.current).toBeNull();
    focusState.effect?.();
    expect(continueButton.focus).toHaveBeenCalledOnce();

    const otherControl = {} as HTMLElement;
    const buttonWithOtherControlFocused = makeSubmitter();
    activeElement = buttonWithOtherControlFocused;
    captureSubmitter(buttonWithOtherControlFocused);
    activeElement = otherControl;
    runEffect(selectionError, false);
    expect(activeElement).toBe(otherControl);
    expect(buttonWithOtherControlFocused.focus).not.toHaveBeenCalled();

    const unfocusedSubmitter = makeSubmitter();
    activeElement = otherControl;
    captureSubmitter(unfocusedSubmitter);
    expect(focusState.ref.current).toBeNull();
    activeElement = body;
    runEffect(selectionError, false);
    expect(unfocusedSubmitter.focus).not.toHaveBeenCalled();

    const disconnectedSubmitter = makeSubmitter();
    activeElement = disconnectedSubmitter;
    captureSubmitter(disconnectedSubmitter);
    Object.defineProperty(disconnectedSubmitter, "isConnected", {
      configurable: true,
      value: false,
    });
    activeElement = body;
    runEffect(selectionError, false);
    expect(disconnectedSubmitter.focus).not.toHaveBeenCalled();

    const successfulSubmitter = makeSubmitter();
    activeElement = successfulSubmitter;
    captureSubmitter(successfulSubmitter);
    activeElement = body;
    runEffect(null, false);
    expect(successfulSubmitter.focus).not.toHaveBeenCalled();
    expect(focusState.ref.current).toBeNull();
  });

  it("renders the existing heading, instruction, and accessible field name", () => {
    const page = pageElement(null, false);
    const html = renderToStaticMarkup(page);

    expectSignOutForm(page);
    expectSignOutMarkup(html, "Sign out", false);
    expect(statusTexts(html)).toEqual(["", ""]);
    expectSlugDescription(html, "university-selection-instruction");
    const slugInputHtml = renderedSlugInput(html);
    expect(html).toContain("Select your university");
    expect(html).toContain("Enter the university code provided for your existing CampusHub account.");
    expect(html).toContain("University code");
    expect(html).toContain('name="tenantSlug"');
    expect(html).toContain('type="text"');
    expect(html).toContain('value=""');
    expect(slugInputHtml).toContain('autoComplete="off"');
    expect(slugInputHtml).toContain('autoCapitalize="none"');
    expect(slugInputHtml).toContain('autoCorrect="off"');
    expect(slugInputHtml).toContain('spellCheck="false"');
    expect(html).toContain('type="submit">Continue</button>');
  });

  it("explains and natively validates the university slug format", () => {
    const page = pageElement(null, false);
    const html = renderToStaticMarkup(page);
    const slugInput = requireSlugInput(page);
    const slugInputHtml = renderedSlugInput(html);
    const pattern = new RegExp(`^(?:${slugInput.props.pattern})$`, "v");
    const examples = [
      "nairobi-university",
      "  nairobi-university \t",
      "a".repeat(80),
      "a".repeat(81),
      "Nairobi-University",
      "nairobi university",
      "nairobi_university",
      "nairobi--university",
      " \t\n ",
    ];

    expectSlugDescription(html, "university-selection-instruction");
    expect(slugInput.props.pattern).toBe(universitySlugPattern);
    expect(slugInput.props.title).toBe(universitySlugFormatInstruction);
    expect(slugInputHtml).toContain(`pattern="${universitySlugPattern}"`);
    expect(slugInputHtml).toContain(`title="${universitySlugFormatInstruction}"`);
    expect(html).toContain(universitySlugFormatInstruction);

    for (const value of examples) {
      expect(pattern.test(value)).toBe(isValidTenantSlug(value.trim()));
    }
  });

  it("announces pending sign-out while keeping the Continue form independent", () => {
    formStatusState.pending = true;
    const page = pageElement(null, false);
    const html = renderToStaticMarkup(page);

    expectSignOutForm(page);
    expectSignOutMarkup(html, "Signing out…", true);
    expect(statusTexts(html)).toEqual(["", "Signing out…"]);

    const continueButton = html.match(
      /<button\b(?=[^>]*\btype="submit")[^>]*>Continue<\/button>/,
    )?.[0];
    expect(continueButton).toBeDefined();
    expect(continueButton).not.toMatch(/\sdisabled(?:\s|=|>)/);
  });

  it("preserves the typed slug after a rejected selection and keeps it editable", () => {
    const typedSlug = "nairobi-univeristy";
    const correctedSlug = "nairobi-university";
    const selectionError =
      "We couldn’t verify that university. Check the code and try again.";

    const initialHtml = renderPage(null, false);
    const initialSlugInputHtml = renderedSlugInput(initialHtml);
    expect(initialSlugInputHtml).toContain('value=""');
    expect(initialSlugInputHtml).not.toMatch(/\s(?:readOnly|readonly)(?:\s|=|>)/);
    expect(initialSlugInputHtml).not.toContain("aria-invalid");

    const input = requireSlugInput(SelectUniversityPage());
    input.props.onChange({ currentTarget: { value: typedSlug } });
    expect(renderPage(null, false)).toContain(`value="${typedSlug}"`);

    const rejectedPage = pageElement(selectionError, false);
    const rejectedHtml = renderToStaticMarkup(rejectedPage);
    expectSignOutForm(rejectedPage);
    expect(rejectedHtml).toContain(`value="${typedSlug}"`);
    expect(renderedSlugInput(rejectedHtml)).toContain('aria-invalid="true"');
    expectSlugDescription(
      rejectedHtml,
      "university-selection-error university-selection-instruction",
    );
    expect(rejectedHtml).toMatch(
      /<input\b[^>]*aria-describedby="university-selection-error university-selection-instruction"/,
    );

    const retryInput = requireSlugInput(SelectUniversityPage());
    retryInput.props.onChange({ currentTarget: { value: correctedSlug } });
    const pendingRetryPage = pageElement(selectionError, true);
    const pendingRetryHtml = renderToStaticMarkup(pendingRetryPage);
    expectSignOutForm(pendingRetryPage);
    const pendingRetrySlugInputHtml = renderedSlugInput(pendingRetryHtml);
    expect(pendingRetrySlugInputHtml).toContain(`value="${correctedSlug}"`);
    expect(pendingRetrySlugInputHtml).not.toContain("aria-invalid");
    expect(pendingRetrySlugInputHtml).toContain('readOnly=""');
    expect(pendingRetrySlugInputHtml).not.toContain('disabled=""');
    expectSlugDescription(
      pendingRetryHtml,
      "university-selection-instruction",
    );
    expect(statusTexts(pendingRetryHtml)).toEqual(["Checking access…", ""]);
    expect(pendingRetryHtml).toContain("Checking access…");
    expect(pendingRetryHtml).toContain('disabled=""');
    expect(pendingRetryHtml).not.toContain('role="alert"');
    expect(pendingRetryHtml).not.toContain(
      'aria-describedby="university-selection-error"',
    );
    expect(pendingRetryHtml).not.toContain('id="university-selection-error"');

    const settledRejectionPage = pageElement(selectionError, false);
    const settledRejectionHtml = renderToStaticMarkup(settledRejectionPage);
    expectSignOutForm(settledRejectionPage);
    const settledRejectionSlugInputHtml = renderedSlugInput(settledRejectionHtml);
    expect(settledRejectionSlugInputHtml).toContain(`value="${correctedSlug}"`);
    expect(settledRejectionSlugInputHtml).not.toMatch(/\s(?:readOnly|readonly)(?:\s|=|>)/);
    expectSlugDescription(
      settledRejectionHtml,
      "university-selection-error university-selection-instruction",
    );
    expect(settledRejectionHtml).toContain('role="alert"');
    expect(settledRejectionHtml).toMatch(
      /<input\b[^>]*aria-describedby="university-selection-error university-selection-instruction"/,
    );

    const editableInputAfterRejection = requireSlugInput(settledRejectionPage);
    const editedSlug = "nairobi-university-updated";
    editableInputAfterRejection.props.onChange({
      currentTarget: { value: editedSlug },
    });
    const editedRejectionHtml = renderPage(selectionError, false);
    expect(renderedSlugInput(editedRejectionHtml)).toContain(`value="${editedSlug}"`);
  });

  it("shows retry guidance for a temporarily unavailable selection and keeps the typed slug ready to retry", () => {
    const typedSlug = "nairobi-university";
    const retryMessage =
      "University selection is temporarily unavailable. Please try again in a moment.";

    const input = requireSlugInput(SelectUniversityPage());
    input.props.onChange({ currentTarget: { value: typedSlug } });

    const page = pageElement(retryMessage, false);
    const html = renderToStaticMarkup(page);
    expectSignOutForm(page);
    expect(html).toContain(`value="${typedSlug}"`);
    expect(renderedSlugInput(html)).not.toContain("aria-invalid");
    expect(html).toContain(`id="university-selection-error" role="alert">${retryMessage}</p>`);
    expectSlugDescription(
      html,
      "university-selection-error university-selection-instruction",
    );
    expect(html).toMatch(
      /<input\b[^>]*aria-describedby="university-selection-error university-selection-instruction"/,
    );
    expect(statusTexts(html)).toEqual(["", ""]);

    const continueButton = html.match(
      /<button\b(?=[^>]*\btype="submit")[^>]*>Continue<\/button>/,
    )?.[0];
    expect(continueButton).toBeDefined();
    expect(continueButton).not.toMatch(/\sdisabled(?:\s|=|>)/);
  });

  it("renders the unchanged pending and generic error copy", () => {
    const pendingHtml = renderPage(null, true);
    expectSlugDescription(pendingHtml, "university-selection-instruction");
    expect(statusTexts(pendingHtml)).toEqual(["Checking access…", ""]);
    expect(pendingHtml).toContain("Checking access…");
    expect(pendingHtml).toContain('disabled=""');
    expect(pendingHtml).not.toContain(
      'aria-describedby="university-selection-error"',
    );
    expect(pendingHtml).not.toContain('id="university-selection-error"');

    const errorHtml = renderPage(
      "We couldn’t verify that university. Check the code and try again.",
      false,
    );
    expect(statusTexts(errorHtml)).toEqual(["", ""]);
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toMatch(
      /<input\b[^>]*aria-describedby="university-selection-error university-selection-instruction"/,
    );
    expect(errorHtml).toMatch(
      /<p\b[^>]*id="university-selection-error"[^>]*role="alert"/,
    );
    expect(errorHtml).toContain(
      "We couldn’t verify that university. Check the code and try again.",
    );
  });

  it("always references the instruction and includes an error description first", () => {
    const html = renderPage(null, false);

    expectSlugDescription(html, "university-selection-instruction");
    expect(html).not.toContain('id="university-selection-error"');

    const errorHtml = renderPage(
      "We couldn’t verify that university. Check the code and try again.",
      false,
    );
    expectSlugDescription(
      errorHtml,
      "university-selection-error university-selection-instruction",
    );
  });
});

describe("own-account choice presentation", () => {
  beforeEach(() => {
    actionState.error = null;
    actionState.pending = false;
    actionState.tenantSlug = "";
    actionState.submissionKind = "manual";
    formStatusState.pending = false;
  });
  it("offers one independent existing selection action per visible choice plus manual fallback and sign out", () => {
    const choices = [{ slug: "a", displayName: "A & Co" }, { slug: "b", displayName: "<B>" }];
    const html = renderToStaticMarkup(SelectUniversityPage({ choices }));
    expect(html).toContain("Your universities");
    expect(html).toContain("A &amp; Co");
    expect(html).toContain("&lt;B&gt;");
    expect(html).toContain('name="tenantSlug"');
    expect(html.match(/<form\b/g)).toHaveLength(4);
    expect(html).toContain("University code");
    expect(html).toContain("Sign out");
    expect(html).not.toContain("foreign");
    const choiceForms = html.match(/<form\b[^>]*>[\s\S]*?<\/form>/g)?.slice(0, 2) ?? [];
    expect(choiceForms[0]).toContain('type="hidden"');
    expect(choiceForms[0]).toContain('value="a"');
    expect(choiceForms[1]).toContain('value="b"');
    expect(choiceForms.every(f => (f.match(/name="tenantSlug"/g) ?? []).length === 1)).toBe(true);
  });
  it("disambiguates identical own university names using their already allowed codes", () => {
    const html = renderToStaticMarkup(SelectUniversityPage({ choices: [{ slug: "campus-a", displayName: "Campus" }, { slug: "campus-b", displayName: "Campus" }] }));
    expect(html).toContain(">campus-a</span>");
    expect(html).toContain(">campus-b</span>");
  });
  it("keeps fallback available on incomplete/unavailable choice read without sensitive explanation", () => {
    const html = renderToStaticMarkup(SelectUniversityPage({ choices: [], unavailable: true }));
    expect(html).toContain("You can still use your university code below.");
    expect(html).toContain("University code");
    expect(html).not.toContain("Your universities");
    expect(renderToStaticMarkup(SelectUniversityPage({ choices: [{ slug: "a", displayName: "A" }], incomplete: true }))).toContain("You can still use your university code below.");
  });
  it("all choice submits disabled while pending and tied to current safe error after denial", () => {
    const choices = [{ slug: "a", displayName: "A" }];
    actionState.pending = true;
    const waiting = renderToStaticMarkup(SelectUniversityPage({ choices }));
    expect(waiting.match(/<button\b[^>]*>A<\/button>/)?.[0]).toContain("disabled");
    actionState.pending = false;
    actionState.error = authContent.universitySelection.errorMessage;
    actionState.submissionKind = "choice";
    const rejected = renderToStaticMarkup(SelectUniversityPage({ choices }));
    expect(rejected.match(/<button\b[^>]*>A<\/button>/)?.[0]).toContain('aria-describedby="university-selection-error"');
    expect(rejected).toContain(authContent.universitySelection.choiceErrorMessage);
    expect(rejected.indexOf("university-selection-error\" role=\"alert")).toBeLessThan(rejected.indexOf("university-selection-instruction"));
    expect(rejected).toContain("Or use your university code.");
    expect(rejected.match(/id="university-selection-error"/g)).toHaveLength(1);
    expect(rejected.match(/<input\b(?=[^>]*type="text")[^>]*>/)?.[0]).not.toContain("aria-invalid");
    actionState.submissionKind = "manual";
    const manualRejected = renderToStaticMarkup(SelectUniversityPage({ choices }));
    expect(manualRejected).toContain(authContent.universitySelection.errorMessage);
    expect(manualRejected).not.toContain(authContent.universitySelection.choiceErrorMessage);
  });
});


describe("known membership choice makes manual code visibly optional",()=>{
 beforeEach(()=>{actionState.error=null;actionState.pending=false;actionState.tenantSlug="";actionState.submissionKind="manual";formStatusState.pending=false;});
 it("promotes direct selection and collapses the independent manual fallback when the complete list contains one campus",()=>{
   const html=renderToStaticMarkup(SelectUniversityPage({choices:[{slug:"fictional-alpha",displayName:"Fictional Alpha"}]}));
   expect(html).toContain("Choose your university to continue. You do not need a code.");
   const disclosure=html.match(/<details\b[^>]*>[\s\S]*?<\/details>/)?.[0];
   expect(disclosure).toBeDefined();expect(disclosure?.match(/^<details[^>]*>/)?.[0]).not.toMatch(/\sopen(?:=|>|\s)/);
   expect(disclosure).toContain("University code");expect(disclosure).toContain("Or use your university code.");
   expect(html.indexOf("Fictional Alpha")).toBeLessThan(html.indexOf("<details"));
   const choiceForm=html.match(/<form\b[^>]*>[\s\S]*?<\/form>/)?.[0];expect(choiceForm).toContain('type="hidden"');expect(choiceForm).toContain('value="fictional-alpha"');
 });
 it("leaves manual input directly visible when discovery is incomplete, unavailable or empty",()=>{
   for(const props of [{choices:[]},{choices:[],unavailable:true},{choices:[{slug:"a",displayName:"A"}],incomplete:true}]){
     const html=renderToStaticMarkup(SelectUniversityPage(props));
     expect(html).not.toContain("<details");expect(html).toContain("University code");
   }
 });
 it("reopens the optional manual fallback after a manual rejection rather than hiding an error",()=>{
   actionState.error=authContent.universitySelection.errorMessage;actionState.submissionKind="manual";
   const html=renderToStaticMarkup(SelectUniversityPage({choices:[{slug:"a",displayName:"A"}]}));
   expect(html.match(/<details\b[^>]*>/)?.[0]).toMatch(/\sopen(?:=|>|\s)/);expect(html).toContain('role="alert"');
 });
});
