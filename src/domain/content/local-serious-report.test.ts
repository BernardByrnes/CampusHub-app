import {describe,it,expect} from "vitest";import {parseSeriousInput,seriousStatusLabel} from "./local-serious-report";
const base={operation:"report",tenant:"moderation-alpha-0123456789abcdef",id:"123e4567-e89b-42d3-a456-426614174000",version:1,reason:"payment_requested",note:"  example  ",confirm:true};
describe("fictional serious report inputs",()=>{
 it("accepts bounded report and trims private note",()=>expect(parseSeriousInput(base)?.note).toBe("example"));
 it("accepts an explicit fresh evidence review, one appeal and independent review command",()=>{expect(parseSeriousInput({...base,operation:"review",reason:"check_fictional_evidence",note:null})).not.toBeNull();expect(parseSeriousInput({...base,operation:"appeal",reason:"new_information",note:null})).not.toBeNull();expect(parseSeriousInput({...base,operation:"appeal_review",reason:"check_fictional_evidence",note:null})).not.toBeNull()});
 it("rejects unknown choices, foreign shape, extra fields, stale invalid version, missing confirmation and oversized notes",()=>{for(const v of [{...base,reason:"auto_hold"},{...base,tenant:"real"},{...base,actor:"admin"},{...base,version:0},{...base,version:1.25},{...base,confirm:false},{...base,note:"x".repeat(301)},{...base,note:"\u0000"},{...base,operation:"appeal",note:"private",reason:"new_information"},{...base,operation:"review",reason:"payment_requested",note:null}])expect(parseSeriousInput(v)).toBeNull()});
 it("does not claim an appeal has restored an opportunity",()=>expect(seriousStatusLabel("appeal_referred")).toContain("follow-up"));
});
