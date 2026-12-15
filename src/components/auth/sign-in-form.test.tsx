import { createElement, Fragment, isValidElement, type FormEvent, type FormHTMLAttributes } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hookState = vi.hoisted(() => ({
  values: [] as unknown[],
  cursor: 0,
  refs: [] as Array<{ current: unknown }>,
  refCursor: 0,
  effect: null as (() => void) | null,
  router: { replace: vi.fn(), refresh: vi.fn() },
}));
const transitionState = vi.hoisted(() => ({ pending: false, starts: 0 }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: vi.fn((initialValue: unknown) => {
      const index = hookState.cursor++;
      hookState.values[index] ??= initialValue;
      return [
        hookState.values[index],
        (value: unknown) => {
          hookState.values[index] = value;
        },
      ];
    }),
    useRef: vi.fn((initialValue: unknown) => {
      const index = hookState.refCursor++;
      hookState.refs[index] ??= { current: initialValue };
      return hookState.refs[index];
    }),
    useEffect: vi.fn((effect: () => void) => {
      hookState.effect = effect;
    }),
    useTransition: vi.fn(() => [
      transitionState.pending,
      (callback: () => void) => {
        transitionState.starts += 1;
        transitionState.pending = true;
        callback();
      },
    ]),
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => hookState.router,
}));

import { SignInForm } from "./sign-in-form";

function renderForm(pending: boolean, error: string | null): string {
  hookState.values = [pending, error];
  return renderCurrentForm();
}

function renderCurrentForm(): string {
  hookState.cursor = 0;
  hookState.refCursor = 0;
  return renderToStaticMarkup(createElement(SignInForm));
}

type SignInSubmit = (event: FormEvent<HTMLFormElement>) => Promise<void>;

function prepareSubmit(submitter: HTMLElement | null = null, mfaRequired = false): {
  event: FormEvent<HTMLFormElement>;
  submit: SignInSubmit;
} {
  hookState.values = [false, null, mfaRequired];
  hookState.cursor = 0;
  hookState.refs = [];
  hookState.refCursor = 0;
  hookState.effect = null;
  const form = SignInForm();
  const submit = (form.props as FormHTMLAttributes<HTMLFormElement>).onSubmit as
    | SignInSubmit
    | undefined;
  if (!submit) {
    throw new Error("SignInForm did not attach its submit handler.");
  }

  const formData = new FormData();
  formData.set("email", "student@example.edu");
  formData.set("password", "synthetic-password");
  formData.set("code", "123456");
  vi.stubGlobal(
    "FormData",
    vi.fn(function SyntheticFormData() {
      return formData;
    }),
  );

  return {
    event: {
      preventDefault: vi.fn(),
      currentTarget: {} as HTMLFormElement,
      nativeEvent: { submitter },
    } as unknown as FormEvent<HTMLFormElement>,
    submit,
  };
}

function expectAssociatedAlert(html: string, message: string): void {
  expect(html).toContain('role="alert"');
  expect(html).toMatch(/<form\b[^>]*aria-describedby="sign-in-error"/);
  expect(html).toMatch(/<p\b[^>]*id="sign-in-error"[^>]*role="alert"/);
  expect(html).toContain(message);
  expectSignInFieldsReadOnly(html, false);
  expect(html).not.toContain('disabled=""');
}

const retryMessage =
  "Sign-in is temporarily unavailable. Please try again in a moment.";
const rateLimitMessage =
  "Too many sign-in attempts. Wait a minute and try again.";
const errorMessage =
  "We couldn’t sign you in. Check your details and try again.";

function statusText(html: string): string {
  const statusRegions = [
    ...html.matchAll(/<p class="sr-only" role="status">([\s\S]*?)<\/p>/g),
  ];
  expect(statusRegions).toHaveLength(1);
  return statusRegions[0][1];
}

function namedInputMarkup(html: string, name: "email" | "password"): string {
  const input = html.match(
    new RegExp(`<input\\b(?=[^>]*\\bname="${name}")[^>]*>`, "i"),
  )?.[0];
  if (!input) throw new Error(`The ${name} input was not rendered.`);
  return input;
}

function expectFieldsReferenceAlert(html: string, referenceAlert: boolean): void {
  for (const name of ["email", "password"] as const) {
    const input = namedInputMarkup(html, name);
    if (referenceAlert) {
      expect(input).toContain('aria-describedby="sign-in-error"');
    } else {
      expect(input).not.toContain('aria-describedby="sign-in-error"');
    }
  }
}

function expectFieldsNotIndividuallyInvalid(html: string): void {
  for (const name of ["email", "password"] as const) {
    expect(namedInputMarkup(html, name)).not.toMatch(/\saria-invalid(?:\s|=|>)/i);
  }
}

function expectSignInFieldsReadOnly(html: string, readOnly: boolean): void {
  for (const name of ["email", "password"] as const) {
    const input = namedInputMarkup(html, name);
    if (readOnly) {
      expect(input).toMatch(/\sreadonly(?:\s|=|>)/i);
      expect(input).not.toMatch(/\sdisabled(?:\s|=|>)/i);
    } else {
      expect(input).not.toMatch(/\sreadonly(?:\s|=|>)/i);
      expect(input).not.toMatch(/\sdisabled(?:\s|=|>)/i);
    }
  }
}

describe("SignInForm English copy", () => {
  beforeEach(() => {
    hookState.values = [];
    hookState.cursor = 0;
    hookState.refs = [];
    hookState.refCursor = 0;
    hookState.effect = null;
    transitionState.pending = false;
    transitionState.starts = 0;
    hookState.router.replace.mockReset();
    hookState.router.refresh.mockReset();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders the existing labels and submit copy with the same input names", () => {
    const html = renderForm(false, null);

    expect(statusText(html)).toBe("");
    expect(html).toContain("Sign in");
    expect(html).toContain("Email");
    expect(html).toContain('name="email"');
    expect(html).toContain('type="email"');
    expect(html).toContain('autoComplete="username"');
    expectSignInFieldsReadOnly(html, false);
    expectFieldsReferenceAlert(html, false);
    expect(html).toContain("Password");
    expect(html).toContain('name="password"');
    expect(html).toContain('type="password"');
    expect(html).toContain('type="submit">Sign in</button>');
  });

  it("renders the unchanged pending and alert copy", () => {
    const pendingHtml = renderForm(true, null);
    expect(statusText(pendingHtml)).toBe("Signing in…");
    expect(pendingHtml).toContain("Signing in…");
    expectSignInFieldsReadOnly(pendingHtml, true);
    expect(pendingHtml).toContain('disabled=""');
    expect(pendingHtml).not.toContain('aria-describedby="sign-in-error"');
    expect(pendingHtml).not.toContain('id="sign-in-error"');
    expectFieldsReferenceAlert(pendingHtml, false);

    const errorHtml = renderForm(false, "We couldn’t sign you in. Check your details and try again.");
    expect(statusText(errorHtml)).toBe("");
    expectSignInFieldsReadOnly(errorHtml, false);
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
    expectFieldsReferenceAlert(html, false);
  });

  it.each([
    { retryAfter: undefined, expectedMessage: rateLimitMessage, label: "no header" },
    {
      retryAfter: "12",
      expectedMessage: "Too many sign-in attempts. Wait 12 seconds and try again.",
      label: "12 seconds",
    },
    {
      retryAfter: "1",
      expectedMessage: "Too many sign-in attempts. Wait 1 second and try again.",
      label: "one second",
    },
    { retryAfter: "0", expectedMessage: rateLimitMessage, label: "zero" },
    { retryAfter: "1.5", expectedMessage: rateLimitMessage, label: "fractional" },
    {
      retryAfter: "9007199254740992",
      expectedMessage: rateLimitMessage,
      label: "unsafe integer",
    },
  ])("tells students to wait after HTTP 429 with $label and allows manual retry", async ({
    retryAfter,
    expectedMessage,
  }) => {
    const responseBodyCanary = "private-rate-limit-response-canary";
    const fetchStub = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(responseBodyCanary, {
        status: 429,
        headers: retryAfter ? { "X-Retry-After": retryAfter } : undefined,
      }),
    );
    vi.stubGlobal("fetch", fetchStub);
    const { event, submit } = prepareSubmit();

    await submit(event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(hookState.values).toEqual([false, expectedMessage, false]);
    const html = renderCurrentForm();
    expectAssociatedAlert(html, expectedMessage);
    expectFieldsReferenceAlert(html, false);
    expect(html).toContain(
      `<p class="text-sm text-red-800" id="sign-in-error" role="alert">${expectedMessage}</p>`,
    );
    expect(statusText(html)).toBe("");
    expect(html).toMatch(/<button\b[^>]*type="submit"[^>]*>Sign in<\/button>/);
    expect(html).not.toContain(errorMessage);
    expect(html).not.toContain(responseBodyCanary);
    expect(hookState.router.replace).not.toHaveBeenCalled();
    expect(hookState.router.refresh).not.toHaveBeenCalled();
  });

  it.each([408, 503])(
    "shows a retry message after HTTP %i and re-enables sign-in",
    async (status) => {
      const fetchStub = vi.fn<typeof fetch>().mockResolvedValue(
        new Response("private server response", { status }),
      );
      vi.stubGlobal("fetch", fetchStub);
      const { event, submit } = prepareSubmit();

      const completion = submit(event);
      expect(hookState.values[0]).toBe(true);
      await completion;

      expect(event.preventDefault).toHaveBeenCalledOnce();
      expect(hookState.values).toEqual([false, retryMessage, false]);
      const html = renderCurrentForm();
      expectAssociatedAlert(html, retryMessage);
      expectFieldsReferenceAlert(html, false);
      expect(html).toMatch(/<button\b[^>]*type="submit"[^>]*>Sign in<\/button>/);
      expect(html).not.toContain("private server response");
      expect(hookState.router.replace).not.toHaveBeenCalled();
      expect(hookState.router.refresh).not.toHaveBeenCalled();
    },
  );

  it("shows a retry message after a rejected fetch and re-enables sign-in", async () => {
    const fetchStub = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("private network details"));
    vi.stubGlobal("fetch", fetchStub);
    const { event, submit } = prepareSubmit();

    await submit(event);

    expect(hookState.values).toEqual([false, retryMessage, false]);
    const html = renderCurrentForm();
    expectAssociatedAlert(html, retryMessage);
    expect(html).not.toContain("private network details");
    expect(hookState.router.replace).not.toHaveBeenCalled();
    expect(hookState.router.refresh).not.toHaveBeenCalled();
  });

  it("keeps the generic check-your-details message for HTTP 401", async () => {
    const fetchStub = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("private authentication details", { status: 401 }),
    );
    vi.stubGlobal("fetch", fetchStub);
    const { event, submit } = prepareSubmit();

    await submit(event);

    expect(hookState.values).toEqual([false, errorMessage, false]);
    const html = renderCurrentForm();
    expectAssociatedAlert(html, errorMessage);
    expectFieldsReferenceAlert(html, true);
    expectFieldsNotIndividuallyInvalid(html);
    expect(html).not.toContain(retryMessage);
    expect(html).not.toContain("private authentication details");
    expect(hookState.router.replace).not.toHaveBeenCalled();
    expect(hookState.router.refresh).not.toHaveBeenCalled();
  });

  it("aborts a stalled sign-in after 30 seconds and allows manual retry", async () => {
    vi.useFakeTimers();
    let requestSignal: AbortSignal | undefined;
    const fetchStub = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
      const signal = init?.signal;
      if (!signal) {
        throw new Error("Expected sign-in fetch to receive an abort signal.");
      }
      requestSignal = signal;
      return new Promise<Response>((_resolve, reject) => {
        signal.addEventListener(
          "abort",
          () => reject(new DOMException("The request was aborted.", "AbortError")),
          { once: true },
        );
      });
    });
    vi.stubGlobal("fetch", fetchStub);
    const { event, submit } = prepareSubmit();

    const completion = submit(event);
    expect(hookState.values[0]).toBe(true);

    await vi.advanceTimersByTimeAsync(29_999);

    expect(requestSignal?.aborted).toBe(false);
    expect(hookState.values[0]).toBe(true);
    const pendingHtml = renderCurrentForm();
    expect(statusText(pendingHtml)).toBe("Signing in…");
    expectSignInFieldsReadOnly(pendingHtml, true);
    expect(pendingHtml).toContain('disabled=""');

    await vi.advanceTimersByTimeAsync(1);
    await completion;

    expect(requestSignal?.aborted).toBe(true);
    expect(hookState.values).toEqual([false, retryMessage, false]);
    const html = renderCurrentForm();
    expectAssociatedAlert(html, retryMessage);
    expect(statusText(html)).toBe("");
    expect(hookState.router.replace).not.toHaveBeenCalled();
    expect(hookState.router.refresh).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "HTML 200",
      makeResponse: () =>
        new Response("<p>private-html-response-canary</p>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
      bodyCanary: "private-html-response-canary",
    },
    {
      label: "bodyless 204",
      makeResponse: () => new Response(null, { status: 204 }),
      bodyCanary: null,
    },
  ])(
    "keeps the student on Sign in after an unexpected successful $label response",
    async ({ makeResponse, bodyCanary }) => {
      const fetchStub = vi.fn<typeof fetch>().mockImplementation(() =>
        Promise.resolve(makeResponse()),
      );
      vi.stubGlobal("fetch", fetchStub);
      const { event, submit } = prepareSubmit();

      await submit(event);

      expect(hookState.values).toEqual([false, retryMessage, false]);
      const html = renderCurrentForm();
      expectAssociatedAlert(html, retryMessage);
      expectFieldsReferenceAlert(html, false);
      expectFieldsNotIndividuallyInvalid(html);
      expect(html).toMatch(/<button\b[^>]*type="submit"[^>]*>Sign in<\/button>/);
      if (bodyCanary) expect(html).not.toContain(bodyCanary);
      expect(transitionState.starts).toBe(0);
      expect(hookState.router.replace).not.toHaveBeenCalled();
      expect(hookState.router.refresh).not.toHaveBeenCalled();
    },
  );

  it("clears the request timeout after an early response", async () => {
    vi.useFakeTimers();
    let requestSignal: AbortSignal | undefined;
    const fetchStub = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
      requestSignal = init?.signal ?? undefined;
      return Promise.resolve(
        new Response(JSON.stringify({ user: { id: "fixture" } }), {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchStub);
    const { event, submit } = prepareSubmit();

    await submit(event);

    expect(vi.getTimerCount()).toBe(0);
    expect(requestSignal).toBeDefined();
    expect(requestSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(requestSignal?.aborted).toBe(false);
    expect(hookState.values).toEqual([false, null, false]);
    expect(hookState.router.replace).toHaveBeenCalledExactlyOnceWith(
      "/select-university",
    );
    expect(hookState.router.refresh).toHaveBeenCalledOnce();
  });

  it("navigates to university selection after a successful response", async () => {
    const fetchStub = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ user: { id: "fixture" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchStub);
    const { event, submit } = prepareSubmit();

    await submit(event);

    expect(hookState.values).toEqual([false, null, false]);
    expect(transitionState.starts).toBe(1);
    expect(transitionState.pending).toBe(true);
    const navigationPendingHtml = renderCurrentForm();
    expect(navigationPendingHtml).not.toContain('role="alert"');
    expect(statusText(navigationPendingHtml)).toBe("Signing in…");
    expectSignInFieldsReadOnly(navigationPendingHtml, true);
    expect(navigationPendingHtml).toContain('disabled=""');
    expect(hookState.router.replace).toHaveBeenCalledExactlyOnceWith(
      "/select-university",
    );
    expect(hookState.router.refresh).toHaveBeenCalledOnce();

    transitionState.pending = false;
    const settledHtml = renderCurrentForm();
    expect(statusText(settledHtml)).toBe("");
    expectSignInFieldsReadOnly(settledHtml, false);
    expect(settledHtml).not.toContain('disabled=""');
  });

  it("remounts credential fields on both password and MFA stage transitions", () => {
    function stage(required: boolean) {
      hookState.values = [false, null, required];
      hookState.cursor = 0;
      hookState.refCursor = 0;
      const children: unknown = SignInForm().props.children;
      if (!Array.isArray(children) || !isValidElement(children[0])) {
        throw new Error("Missing credential-stage element");
      }
      expect(children[0].type).toBe(Fragment);
      return children[0].key;
    }
    const password = stage(false);
    const challenge = stage(true);
    expect(password).not.toBeNull();
    expect(challenge).not.toBeNull();
    expect(challenge).not.toBe(password);
    expect(stage(false)).toBe(password);
  });

  it("shows a code challenge without navigating on password-only MFA response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      twoFactorRedirect: true, twoFactorMethods: ["totp"],
    })));
    const { event, submit } = prepareSubmit();
    await submit(event);
    expect(hookState.values).toEqual([false, null, true]);
    expect(hookState.router.replace).not.toHaveBeenCalled();
    const html = renderCurrentForm();
    expect(html).toContain('name="code"');
    expect(html).toContain('autoComplete="one-time-code"');
    expect(html).toContain("Verify code");
    expect(html).not.toContain('name="password"');
  });

  it("submits only the code and navigates only after successful challenge", async () => {
    const fetchStub = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ user: { id: "fixture" } }));
    vi.stubGlobal("fetch", fetchStub);
    const { event, submit } = prepareSubmit(null, true);
    await submit(event);
    expect(fetchStub.mock.calls[0]?.[0]).toBe("/api/auth/two-factor/verify-totp");
    expect(JSON.parse(String(fetchStub.mock.calls[0]?.[1]?.body))).toEqual({ code: "123456" });
    expect(hookState.router.replace).toHaveBeenCalledExactlyOnceWith("/select-university");
  });

  it("keeps failed verification in the challenge state", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    const { event, submit } = prepareSubmit(null, true);
    await submit(event);
    expect(hookState.values[2]).toBe(true);
    expect(renderCurrentForm()).toContain("We couldn’t verify the code");
    expect(hookState.router.replace).not.toHaveBeenCalled();
  });

  it("restores the focused submit button after failure only when focus fell to the body", async () => {
    const body = {} as HTMLElement;
    let activeElement: Element | null = body;
    const ownerDocument = {
      body,
      get activeElement() {
        return activeElement;
      },
    } as Document;
    const button = {
      ownerDocument,
      isConnected: true,
      focus: vi.fn(),
    } as unknown as HTMLButtonElement;
    button.focus = vi.fn(() => {
      activeElement = button;
    });
    const input = {
      ownerDocument,
      isConnected: true,
      focus: vi.fn(() => {
        activeElement = input;
      }),
    } as unknown as HTMLInputElement;
    const pendingResponses: Array<(response: Response) => void> = [];
    const fetchStub = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          pendingResponses.push(resolve);
        }),
    );
    vi.stubGlobal("fetch", fetchStub);

    activeElement = button;
    const firstAttempt = prepareSubmit(button);
    const firstCompletion = firstAttempt.submit(firstAttempt.event);
    expect(hookState.values[0]).toBe(true);

    activeElement = body;
    renderCurrentForm();
    hookState.effect?.();
    expect(activeElement).toBe(body);
    expect(button.focus).not.toHaveBeenCalled();

    const resolveFirstResponse = pendingResponses.shift();
    if (!resolveFirstResponse) {
      throw new Error("The first sign-in request did not start.");
    }
    resolveFirstResponse(new Response(null, { status: 408 }));
    await firstCompletion;

    renderCurrentForm();
    hookState.effect?.();
    expect(button.focus).toHaveBeenCalledOnce();
    expect(activeElement).toBe(button);

    activeElement = button;
    const secondAttempt = prepareSubmit(button);
    const secondCompletion = secondAttempt.submit(secondAttempt.event);
    activeElement = input;
    renderCurrentForm();
    hookState.effect?.();
    expect(activeElement).toBe(input);

    const resolveSecondResponse = pendingResponses.shift();
    if (!resolveSecondResponse) {
      throw new Error("The second sign-in request did not start.");
    }
    resolveSecondResponse(new Response(null, { status: 408 }));
    await secondCompletion;

    renderCurrentForm();
    hookState.effect?.();
    expect(activeElement).toBe(input);
    expect(button.focus).toHaveBeenCalledOnce();
  });
});
