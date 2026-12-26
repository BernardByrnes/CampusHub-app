import { describe, expect, it } from "vitest";
import { parseLocalResultLifecycleCommand, parseLocalResultLifecycleForm } from "./local-result-lifecycle";

const id="00000000-0000-4000-8000-000000000001";
function form(data:Record<string,string>){
  const f=new FormData();for(const [key,value] of Object.entries(data))f.set(key,value);return f;
}
describe("ordinary local final score lifecycle input",()=>{
  it("binds saved result/version to explicitly confirmed publication",()=>{
    expect(parseLocalResultLifecycleForm("publish",id,2,form({confirm:"yes"}))).toEqual({kind:"publish",resultId:id,expectedVersion:2});
    expect(parseLocalResultLifecycleForm("publish",id,2,form({}))).toBeNull();
    expect(parseLocalResultLifecycleForm("publish",id,2,form({confirm:"yes",homeScore:"0"}))).toBeNull();
  });
  it("accepts a corrected score pair and short reason, including zero",()=>{
    expect(parseLocalResultLifecycleForm("correct",id,3,form({confirm:"yes",homeScore:"0",awayScore:"4",reason:"  Official score correction  "}))).toEqual({
      kind:"correct",resultId:id,expectedVersion:3,homeScore:0,awayScore:4,reason:"Official score correction"
    });
  });
  it("rejects incomplete or invalid ordinary form fields",()=>{
    const valid={confirm:"yes",homeScore:"0",awayScore:"4",reason:"Correction"};
    expect(parseLocalResultLifecycleForm("correct",id,3,form({...valid,awayScore:"-1"}))).toBeNull();
    expect(parseLocalResultLifecycleForm("correct",id,3,form({...valid,reason:" "}))).toBeNull();
    const duplicate=form(valid);duplicate.append("reason","second");expect(parseLocalResultLifecycleForm("correct",id,3,duplicate)).toBeNull();
  });
  it("normalizes only exact server-bound lifecycle command fields",()=>{
    expect(parseLocalResultLifecycleCommand({kind:"publish",resultId:id,expectedVersion:2})).toEqual({kind:"publish",resultId:id,expectedVersion:2});
    expect(parseLocalResultLifecycleCommand({kind:"correct",resultId:id,expectedVersion:3,homeScore:1,awayScore:0,reason:"Official correction"})).toEqual({kind:"correct",resultId:id,expectedVersion:3,homeScore:1,awayScore:0,reason:"Official correction"});
    expect(parseLocalResultLifecycleCommand({kind:"publish",resultId:id,expectedVersion:2147483647})).toBeNull();
  });
});
