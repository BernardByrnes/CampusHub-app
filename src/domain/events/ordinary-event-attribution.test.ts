import {describe,expect,it} from "vitest";
import {parseAttributionChoice} from "./ordinary-event-attribution";
function form(entries:[string,string][]){const result=new FormData();for(const [key,value] of entries)result.append(key,value);return result}
describe("existing event organiser choice",()=>{
  it("accepts the actual finite select values",()=>{
    expect(parseAttributionChoice(form([["choice","existing"]]))).toBe("existing");
    expect(parseAttributionChoice(form([["choice","none"]]))).toBe("none");
  });
  it("does not accept an arbitrary identifier or ambiguous choice",()=>{
    expect(parseAttributionChoice(form([["choice","11111111-1111-4111-8111-111111111111"]]))).toBeNull();
    expect(parseAttributionChoice(form([["choice","existing"],["choice","none"]]))).toBeNull();
    expect(parseAttributionChoice(form([]))).toBeNull();
  });
});
