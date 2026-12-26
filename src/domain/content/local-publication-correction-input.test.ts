import {describe,it,expect} from "vitest";
import {parseLocalCorrectionInput} from "./local-publication-correction-input";
function form(){const f=new FormData();f.set("title","Updated fictional notice");f.set("body","New time is 11.");f.set("reason","Corrected schedule");f.set("confirm","yes");return f}
describe("local ordinary publication correction form",()=>{
  it("accepts exactly title, body, short reason and explicit confirmation",()=>{
    expect(parseLocalCorrectionInput(form())).toEqual({title:"Updated fictional notice",body:"New time is 11.",reason:"Corrected schedule"});
  });
  it("retains original title and body whitespace so an exact no-op stays a no-op",()=>{
    const f=form();f.set("title","  Original title  ");f.set("body","\nOriginal body.\n");f.set("reason","  Correction reason  ");
    expect(parseLocalCorrectionInput(f)).toEqual({title:"  Original title  ",body:"\nOriginal body.\n",reason:"Correction reason"});
  });
  it("requires a reason and confirmation without accepting extra metadata",()=>{
    const noReason=form();noReason.set("reason"," ");expect(parseLocalCorrectionInput(noReason)).toBeNull();
    const missing=form();missing.delete("confirm");expect(parseLocalCorrectionInput(missing)).toBeNull();
    const extra=form();extra.set("publishAt","tomorrow");expect(parseLocalCorrectionInput(extra)).toBeNull();
  });
});
