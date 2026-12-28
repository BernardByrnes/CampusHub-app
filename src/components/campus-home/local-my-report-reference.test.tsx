import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { copyOwnReportReference, LocalMyReportReference } from "./local-my-report-reference";

const reference = "c983777a-cc10-43a5-a4bf-e31ec98cad22";

describe("private My Reports receipt reference", () => {
  it("only writes the exact existing reference to the clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await copyOwnReportReference(reference, { writeText })).toBe(true);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(reference);
  });

  it("does not claim success when the clipboard is unavailable", async () => {
    expect(await copyOwnReportReference(reference)).toBe(false);
  });

  it("does not claim success when clipboard permission is refused", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("Permission refused"));
    expect(await copyOwnReportReference(reference, { writeText })).toBe(false);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(reference);
  });

  it("leaves the private reference selectable before hydration without a dead button", () => {
    const html = renderToStaticMarkup(<LocalMyReportReference reference={reference} />);
    expect(html).toContain(reference);
    expect(html).toContain("select-text");
    expect(html).not.toContain("<button");
  });
});
