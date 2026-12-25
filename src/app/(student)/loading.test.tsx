import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import StudentHomeLoading from "./loading";

describe("Student loading low-bandwidth fallback", () => {
  it("keeps the normal live loading state and gives a genuine noscript explanation", () => {
    const markup = renderToStaticMarkup(<StudentHomeLoading />);
    expect(markup).toContain('role="status"');
    expect(markup).toContain("Loading student content");
    expect(markup).toMatch(/<noscript>[\s\S]*JavaScript is turned off[\s\S]*reload this page[\s\S]*<\/noscript>/);
    expect(markup).not.toMatch(/<noscript>[\s\S]*(?:tenant=|redirect=|https?:\/\/)[\s\S]*<\/noscript>/);
  });
});
