import {describe,expect,it} from "vitest";
import {parseLocalRetractionInput} from "./local-publication-retraction-input";
const valid=()=>{const f=new FormData();f.append("reason","  fictional correction  ");f.append("confirm","yes");return f;};
describe("local retraction intent",()=>{
 it("requires exactly one affirmative confirmation and trims the bounded reason",()=>{
   expect(parseLocalRetractionInput(valid())).toEqual({reason:"fictional correction"});
   const f=valid();f.append("confirm","yes");expect(parseLocalRetractionInput(f)).toBeNull();
   const g=valid();g.delete("confirm");expect(parseLocalRetractionInput(g)).toBeNull();
 });
 it.each([""," ","x".repeat(301),"a\u0000b"])("rejects invalid reason %s",reason=>{const f=valid();f.set("reason",reason);expect(parseLocalRetractionInput(f)).toBeNull()});
 it.each(["reason","tenantId","version","body","title"])("rejects noncanonical or duplicate input %s",field=>{const f=valid();f.append(field,"value");expect(parseLocalRetractionInput(f)).toBeNull()});
});
