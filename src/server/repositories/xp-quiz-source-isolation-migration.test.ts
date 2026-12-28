import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {describe,expect,it} from "vitest";

const read=(name:string)=>readFileSync(resolve(process.cwd(),"drizzle",name),"utf8").replace(/\r\n/g,"\n");
const baseSql=read("0028_quiz_persistence_review_candidate.sql");
const fixSql=read("0031_quiz_source_isolation_review_candidate.sql");

describe("forward Quiz source dispatch preserves restricted ordinary RSVP",()=>{
 it("skips the private Quiz query for non-Quiz claims and keeps the original exact check",()=>{
   const from=baseSql.indexOf("CREATE FUNCTION public.quiz_require_typed()");
   const to=baseSql.indexOf("CREATE CONSTRAINT TRIGGER quiz_claim_requires_typed",from);
   expect(from).toBeGreaterThanOrEqual(0);
   expect(to).toBeGreaterThan(from);
   const original=baseSql.slice(from,to).trim();
   const expected=original.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION").replace(
     " IF NEW.source_kind::text='daily_quiz_completion' AND NOT EXISTS(",
     " IF NEW.source_kind::text<>'daily_quiz_completion' THEN\n   RETURN NEW;\n END IF;\n IF NOT EXISTS(",
   );
   expect(fixSql.slice(fixSql.indexOf("CREATE OR REPLACE FUNCTION")).trim()).toBe(expected);
   expect(fixSql).not.toMatch(/\b(?:grant|revoke|security definer|drop trigger|alter table)\b/i);
   expect(baseSql.slice(to)).toMatch(/^CREATE CONSTRAINT TRIGGER quiz_claim_requires_typed AFTER INSERT ON public\.xp_source_claims\n\s*DEFERRABLE INITIALLY DEFERRED/);
 });
 it("registers only an additive function migration with unchanged structural snapshot",()=>{
   const journal=JSON.parse(read("meta/_journal.json"));
   const previous=JSON.parse(read("meta/0030_snapshot.json"));
   const updated=JSON.parse(read("meta/0031_snapshot.json"));
   expect(journal.entries.at(-2).tag).toBe("0030_sponsorship_authority_audit_review_candidate");
   expect(journal.entries.at(-1)).toEqual(expect.objectContaining({idx:31,version:"7",breakpoints:true,tag:"0031_quiz_source_isolation_review_candidate"}));
   expect(journal.entries.at(-1).when).toBeGreaterThan(journal.entries.at(-2).when);
   expect(updated.prevId).toBe(previous.id);
   expect(updated.id).not.toBe(previous.id);
   expect({...updated,id:previous.id,prevId:previous.prevId}).toEqual(previous);
 });
});
