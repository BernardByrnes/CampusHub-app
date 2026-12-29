import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import StudentLayout from "./layout";
import StudentHomeLoading from "./loading";

describe("persistent public student route frame",()=>{
  it("keeps a neutral generic brand and navigation outside the route fallback without implying membership",()=>{
    const html=renderToStaticMarkup(<StudentLayout><StudentHomeLoading/></StudentLayout>);
    expect(html).toContain('data-campus-pending-chrome="true"');
    expect(html).toContain('aria-label="Campus navigation while loading"');
    expect(html).toContain('href="/"');
    expect(html).toContain('href="/events"');
    expect(html).toContain('data-campus-loading-shell="true"');
    expect(html.indexOf('data-campus-pending-chrome="true"')).toBeLessThan(html.indexOf('data-campus-loading-shell="true"'));
    expect(html).not.toMatch(/tenant=|studentId|membershipId|Sign out|Fictional Alpha|aria-current="page"/);
    expect(html).toContain('aria-label="Dark mode"');
    expect(html).toContain("Loading student content");
  });
  it("does not provide any authenticated UI or data in the persistent layout itself",()=>{
    const html=renderToStaticMarkup(<StudentLayout><main data-probe="unavailable">Unavailable</main></StudentLayout>);
    expect(html).toContain('data-campus-pending-chrome="true"');
    expect(html).toContain('data-probe="unavailable"');
    expect(html).not.toMatch(/tenant=|Your profile|Sign out|data-campus-loading-shell/);
  });
});
