import {describe,expect,it} from "vitest";
import {parseLocalModerationInput} from "./local-moderation";
const tenant="moderation-alpha-0123456789abcdef",id="6126ad9a-81a1-4e2a-9012-7dde178093b3";
describe("fictional moderation intent",()=>{
 it("accepts exact scoped ordinary notice reason and strips whitespace only",()=>{
  const v={kind:"notice",tenant,publication:id,version:1,reason:"incorrect_information",note:" Example  "};
  expect(parseLocalModerationInput(v)).toEqual({...v,note:"Example"});
  for(const unsafe of [{...v,version:0},{...v,version:1.5},{...v,note:"a".repeat(301)},{...v,publication:"foreign"},{...v,tenant:"actual-university"},{...v,reporter:id},{...v,note:"x\u0000"}])expect(parseLocalModerationInput(unsafe)).toBeNull();
 });
 it("admits a complaint about only a fixed local admin slot",()=>{
  const v={kind:"complaint",tenant,target:"primary",reason:"unfair_treatment"};
  expect(parseLocalModerationInput(v)).toEqual(v);
  expect(parseLocalModerationInput({...v,target:id})).toBeNull();expect(parseLocalModerationInput({...v,subject:id})).toBeNull();
 });
 it("requires exact case/version, explicit confirmation and compatible outcome",()=>{
  const v={kind:"decision",tenant,caseId:id,version:1,action:"dismiss",reason:"no_action_needed",confirm:true};
  expect(parseLocalModerationInput(v)).toEqual({kind:"decision",tenant,caseId:id,version:1,action:"dismiss",reason:"no_action_needed"});
  expect(parseLocalModerationInput({...v,action:"hold",reason:"content_requires_review"})).not.toBeNull();
  for(const unsafe of [{...v,confirm:false},{...v,confirm:"yes"},{...v,action:"hold"},{...v,reason:"content_requires_review"},{...v,caseId:"bad"},{...v,publication:id},{...v,version:0}])expect(parseLocalModerationInput(unsafe)).toBeNull();
 });
});
