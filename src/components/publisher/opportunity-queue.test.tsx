import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OpportunityQueue } from "./opportunity-queue";
import { filterOpportunityQueueRows, opportunityReviewStateLabel } from "./opportunity-queue-filter";

const rows = [
  { id:"a",title:"Internship placement",category:"internship",content:<a href="/publisher/opportunities?draft=a">Edit placement</a> },
  { id:"b",title:"Scholarship support",category:"scholarship",content:<a href="/publisher/opportunities?draft=b">Edit scholarship</a> },
];
describe("authorized opportunity queue presentation",()=>{
  it("filters the current received title/type without reranking or broader data",()=>{
    expect(filterOpportunityQueueRows(rows,"placement","all",["internship","scholarship"])).toEqual([rows[0]]);
    expect(filterOpportunityQueueRows(rows,"","scholarship",["internship","scholarship"])).toEqual([rows[1]]);
    expect(filterOpportunityQueueRows(rows,"foreign","all",["internship","scholarship"])).toEqual([]);
  });
  it("server renders all currently authorized drafts and older count, no dead controls before hydration",()=>{
    const html=renderToStaticMarkup(<OpportunityQueue mode="drafts" entries={rows} hasOlder emptyMessage="No drafts"/>);
    expect(html).toContain("2+ shown");
    expect(html).toContain("Edit placement");
    expect(html).toContain("Edit scholarship");
    expect(html).not.toContain('type="search"');
  });
  it("does not hide, replace or invent any review action in server markup",()=>{
    const review=[{id:"a",title:"Reviewed placement",category:"published",content:<article><h2>Reviewed placement</h2><button type="button">Recheck current publication</button></article>}];
    const html=renderToStaticMarkup(<OpportunityQueue mode="review" entries={review} emptyMessage="No opportunities"/>);
    expect(html).toContain("Reviewed placement");
    expect(html).toContain("Recheck current publication");
    expect(html).not.toContain("Publish checked version");
    expect(html).not.toContain('type="search"');
  });
  it("keeps empty authorized page honest and uses typed lifecycle labels",()=>{
    expect(renderToStaticMarkup(<OpportunityQueue mode="drafts" entries={[]} emptyMessage="No ordinary opportunity drafts yet."/>)).toContain("No ordinary opportunity drafts yet.");
    expect(opportunityReviewStateLabel("suspended")).toBe("Withheld");
    expect(opportunityReviewStateLabel("under_review")).toBe("Under review");
  });
});
