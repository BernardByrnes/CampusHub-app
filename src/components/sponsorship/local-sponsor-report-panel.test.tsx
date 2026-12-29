import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {LocalSponsorReportPanel,type LocalSponsorReportContext} from "./local-sponsor-report-panel";
const context:LocalSponsorReportContext={university:"Fictional University Alpha",campaign:"Fictional film evening",sponsor:"Fictional Cinema",startsAt:"2026-12-01T01:00:00Z",startLabel:"1 Dec 2026, 04:00 EAT",endsAt:"2026-12-02T01:00:00Z",endLabel:"2 Dec 2026, 04:00 EAT",checkedAt:"2026-12-03T01:00:00Z",checkedLabel:"3 Dec 2026, 04:00 EAT"};
describe("private local Campaign report preview",()=>{
  it("includes exact context and pre-masked counts but no print, share or export action",()=>{
    const html=renderToStaticMarkup(<LocalSponsorReportPanel metrics={{status:"ready",views:31,clicks:10,clickThroughRate:10/31}} context={context}/>);
    for(const v of ["Fictional University Alpha","Fictional film evening","Fictional Cinema","Whole campaign window","Snapshot checked at",">31<",">10<",">32.3%<","Private local preview only"])expect(html).toContain(v);
    expect(html).not.toMatch(/<(a|button|form)\b/);
  });
  it("withholds all numerical cells together in the suppressed snapshot",()=>{
    const html=renderToStaticMarkup(<LocalSponsorReportPanel metrics={{status:"suppressed"}} context={context}/>);
    expect(html).toContain("Report withheld");
    expect(html).toContain("Fictional film evening");
    expect(html).not.toMatch(/>Views<|>Clicks<|>Click-through rate</);
  });
  it("never displays orphan counts without a complete context, nor identity in unavailable/pending states",()=>{
    for(const [metrics,ctx] of [[{status:"ready",views:31,clicks:10,clickThroughRate:10/31},null],[{status:"unavailable"},context],[{status:"pending"},context]] as const){
      const html=renderToStaticMarkup(<LocalSponsorReportPanel metrics={metrics} context={ctx}/>);
      expect(html).not.toMatch(/Fictional film evening|>Views<|>Clicks<|>Click-through rate</);
      expect(html).toMatch(/report is unavailable|Report may be available/);
    }
  });
});