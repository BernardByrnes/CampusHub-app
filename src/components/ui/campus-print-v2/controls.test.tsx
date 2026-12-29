import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CampusCheck, CampusIconButton, CampusStatus } from "../campus-controls";
import { CategoryFilters, CategoryPicker, ConfirmDialog, Drawer, ErrorSummary, Tabs, Toast, Tooltip } from "./controls";
import { Mark } from "./static";

const noop = () => {};

describe("Campus Print interactive primitives", () => {
  it("keeps the artwork key out of native fields, including the local filter", () => {
    const html = render(<CategoryFilters value="music" onChange={noop} />);
    expect(html.match(/type="radio"/g)).toHaveLength(8);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toContain('value="arts"');
    expect(html).toContain('data-art="music"');
    expect(html).not.toContain('value="music"');
  });

  it("connects the custom field to its error without replacing the selection", () => {
    const html = render(<CategoryPicker name="kind" value={{ id: "other", custom: " " }}
      customId="custom" customError="Enter a category." required onChange={noop} />);
    expect(html).toContain('name="kindCustom"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="custom-error"');
    expect(html).toContain('id="custom-error"');
    expect(html.match(/checked=""/g)).toHaveLength(1);
  });

  it("keeps the live region present before a message and avoids empty error summaries", () => {
    const empty = render(<Toast message="" dismiss={noop} />);
    expect(empty).toContain('role="status"');
    expect(empty).not.toContain("<button");
    expect(render(<Toast message="Details saved" dismiss={noop} />)).toContain('aria-label="Dismiss notification"');
    expect(render(<ErrorSummary errors={[]} />)).toBe("");
    const summary = render(<ErrorSummary errors={[{ id: "venue", text: "Enter a venue." }]} />);
    expect(summary).toContain('href="#venue"');
    expect(summary).toContain('tabindex="-1"');
  });

  it("uses a native dialog and puts cancellation ahead of confirmation", () => {
    const html = render(<ConfirmDialog open={false} title="Discard changes?" description="Your edits will be lost."
      cancel="Keep editing" action="Discard edits" onClose={noop} onConfirm={noop} />);
    expect(html).toMatch(/^<dialog /);
    expect(html).toContain("aria-describedby");
    expect(html).toMatch(/Keep editing.*Discard edits/);
    expect(html.match(/type="button"/g)).toHaveLength(2);
    expect(render(<Drawer title="Filters" open={false} onClose={noop}>Search</Drawer>))
      .toContain('aria-label="Close panel"');
  });

  it("keeps only the selected tab in keyboard order and preserves the other panel", () => {
    const html = render(<Tabs label="Campus news" items={[
      { label: "All", panel: "Everything" }, { label: "Unread", panel: "Nothing new" },
    ]} />);
    expect(html).toContain('role="tablist" aria-label="Campus news"');
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toContain('aria-selected="false" tabindex="-1"');
    expect(html).toContain('role="tabpanel" hidden=""');
    expect(render(<Tooltip label="Help" text="Times are local." />)).toMatch(/role="tooltip"[^>]*hidden=""/);
  });

  it("keeps native names, text alternatives and form semantics", () => {
    const html = render(<>
      <CampusCheck label="Reminders" kind="switch" name="reminders" defaultChecked />
      <CampusCheck label="I understand" required />
      <CampusIconButton label="Close"><Mark name="close" /></CampusIconButton>
      <CampusStatus variant="badge" as="span">Open</CampusStatus>
    </>);
    expect(html).toContain('role="switch"');
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html).toContain('type="button" aria-label="Close"');
    expect(html).toContain(">Open</span>");
  });
});
