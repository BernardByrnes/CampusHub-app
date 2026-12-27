import {describe,it,expect} from "vitest";
import {parseOwnYearCorrection,planOwnYearCorrection,profileYearOptions} from "./own-profile-year-correction";
const version="2026-12-27T08:01:02.123456Z";
const config={minimumYear:1,maximumYear:6};
describe("own academic year correction: optional/self-declared only",()=>{
 it("validates exact version, tenant hint and optional year string without accepting derived inputs",()=>{
  expect(parseOwnYearCorrection({tenant:"profile-alpha-fixture",version,year:"3"})).toEqual({tenant:"profile-alpha-fixture",version,year:3});
  expect(parseOwnYearCorrection({tenant:"profile-alpha-fixture",version,year:""})).toEqual({tenant:"profile-alpha-fixture",version,year:null});
  for(const year of ["0","-1","1.0","1e1","01"," 2",2,"99999",null])expect(parseOwnYearCorrection({tenant:"profile-alpha-fixture",version,year})).toBeNull();
  for(const x of [{tenant:"profile-alpha-fixture",version:"stale",year:"2"},{tenant:"",version,year:"2"},{tenant:"profile-alpha-fixture",version,year:"2",provenance:"institution_verified"}])expect(parseOwnYearCorrection(x)).toBeNull();
 });
 it("uses exact tenant range, no guessed default or unbounded UI options",()=>{
  expect(profileYearOptions(config)).toEqual([1,2,3,4,5,6]);
  expect(profileYearOptions({minimumYear:3,maximumYear:5})).toEqual([3,4,5]);
  for(const invalid of [null,{minimumYear:0,maximumYear:6},{minimumYear:4,maximumYear:2},{minimumYear:1,maximumYear:10000}])expect(profileYearOptions(invalid)).toEqual([]);
 });
 it("assigns strictly self_declared or optional; no change/no-op, bad range, inconsistent and derived values denied",()=>{
  expect(planOwnYearCorrection(null,"optional",3,config)).toEqual({kind:"change",value:3,provenance:"self_declared"});
  expect(planOwnYearCorrection(3,"self_declared",null,config)).toEqual({kind:"change",value:null,provenance:"optional"});
  expect(planOwnYearCorrection(3,"self_declared",4,config)).toEqual({kind:"change",value:4,provenance:"self_declared"});
  expect(planOwnYearCorrection(3,"self_declared",3,config)).toEqual({kind:"unchanged"});
  expect(planOwnYearCorrection(null,"optional",null,config)).toEqual({kind:"unchanged"});
  for(const [prior,provenance,next] of [[2,"institution_verified",3],[2,"roster_derived",2],[2,"optional",3],[null,"self_declared",2],[null,"optional",7]] as const)expect(planOwnYearCorrection(prior,provenance,next,config)).toEqual({kind:"denied"});
  expect(planOwnYearCorrection(null,"optional",2,null)).toEqual({kind:"denied"});
 });
});
