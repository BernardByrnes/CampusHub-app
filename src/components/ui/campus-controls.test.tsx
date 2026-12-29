import Link from "next/link";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CampusButton, CampusCard, CampusInput, CampusLabel, CampusPager, CampusSelect, CampusStatus, CampusTextarea } from "./campus-controls";

describe("Campus Print native controls", () => {
  it("keeps native label association, validation, autocomplete and default values without wrapper markup", () => {
    const html = renderToStaticMarkup(<CampusLabel htmlFor="profile" stacked>
      Programme <CampusInput id="profile" name="programme" defaultValue="Computing" required autoComplete="off"
        aria-describedby="programme-hint" maxLength={80} />
    </CampusLabel>);
    expect(html).toMatch(/^<label for="profile"/);
    expect(html).toContain('<input');
    for (const token of ['id="profile"','name="programme"','value="Computing"','required=""',
       'autoComplete="off"','aria-describedby="programme-hint"','maxLength="80"','min-h-11','rounded-xl'])expect(html).toContain(token);
  });

  it("keeps select options, read-only content, and native data and form semantics", () => {
    const html=renderToStaticMarkup(<>
      <CampusSelect id="campus" name="campus" required form="filters" defaultValue="alpha">
        <option value="alpha">Alpha</option><option value="beta">Beta</option>
      </CampusSelect>
      <CampusTextarea name="reason" readOnly required defaultValue="An existing reason" rows={3}/>
      <CampusButton type="submit" form="filters" name="direction" value="next" variant="outline"
        disabled aria-busy="true">Next page</CampusButton>
    </>);
    for (const token of ["<select",'<option value="alpha" selected="">Alpha</option>',"<textarea",'readOnly=""',
      'rows="3"',">An existing reason</textarea>",'<button type="submit"','disabled=""','aria-busy="true"',
      'form="filters"','name="direction"','value="next"'])expect(html).toContain(token);
  });

  it("keeps article/list/region and status elements, names and focus hooks exact", () => {
    const html=renderToStaticMarkup(
      <CampusCard as="article" variant="list" aria-labelledby="title" className="p-5">
        <CampusStatus variant="event" id="title" role="status">Cancelled</CampusStatus>
        <CampusStatus as="span" variant="unread">Unread</CampusStatus>
        <CampusPager aria-label="Event pages" variant="collection"><Link href="/events">First page</Link></CampusPager>
      </CampusCard>
    );
    expect(html).toMatch(/^<article aria-labelledby="title"/);
    expect(html).toContain('<p id="title" role="status"');
    expect(html).toContain('>Cancelled</p>');
    expect(html).toContain('>Unread</span>');
    expect(html).toContain('<nav aria-label="Event pages"');
    expect(html).toContain('<a href="/events">First page</a>');
    expect(renderToStaticMarkup(<CampusButton type="button" variant="compactOutline">Dismiss</CampusButton>))
      .toContain("focus-visible:outline-offset-4");
  });
});
