import {describe,it,expect} from "vitest";
import {parsePollInput,pollDefinition,safeClosedPollResult} from "./local-poll";
const tenant="poll-alpha-0123456789abcdef",id="a0000000-0000-4000-8000-000000000001";
describe("local anonymous poll exact command and aggregate guard",()=>{
 it("normalizes bounded plain questions and two to four unique choices",()=>{
  expect(pollDefinition(" Which? ",[" One ","Two"])).toEqual({question:"Which?",options:["One","Two"]});
  for(const x of [["a"],["a"," A "],["a",""],["a","b","c","d","e"],["a","b\n"],["a",null]])expect(pollDefinition("Q",x)).toBeNull();
  expect(pollDefinition("x".repeat(181),["a","b"])).toBeNull();
 });
 it("requires one explicit current versioned vote, no actor/extra fields",()=>{
  const v={tenant,id,operation:"vote",confirmation:"yes",version:"2",choice:"0"};
  expect(parsePollInput(v)?.choice).toBe(0);
  for(const x of [{...v,subjectId:id},{...v,confirmation:"no"},{...v,version:"0"},{...v,version:2},{...v,choice:"4"},{...v,tenant:"outside"},{...v,id:"not-a-uuid"}])expect(parsePollInput(x)).toBeNull();
 });
 it("fixed create and transition shapes prohibit stray option, role or receipt",()=>{
  const v={tenant,operation:"create",confirmation:"yes",question:"Q",options:["One","Two"]};
  expect(parsePollInput(v)?.options).toEqual(["One","Two"]);
  expect(parsePollInput({...v,id})).toBeNull();
  expect(parsePollInput({tenant,operation:"close",confirmation:"yes",id,version:"2"})?.operation).toBe("close");
 });
 it("all closed output is withheld on a small option or complement, malformed totals or absent floor",()=>{
  expect(safeClosedPollResult([2,2],4,2,2)).toEqual({counts:[2,2],total:4});
  for(const a of [[[1,3],4,2,2],[[0,4],4,2,2],[[2,2],5,2,2],[[2,2],4,undefined,2],[[2,2],4,2,3],[[2,2,1],5,2,3],[[2,-1],1,2,2],[[2,"2"],4,2,2]])expect(safeClosedPollResult(a[0],a[1],a[2],a[3] as number)).toBeNull();
 });
});