import {describe,it,expect} from "vitest";
import {classifyLocalAffiliation,parseLocalAffiliationRenewal} from "./local-affiliation-currentness";
describe("fictional six-year review point, not a graduation claim",()=>{
 it("holds at exactly the sixth reference year and not earlier",()=>{
  expect(classifyLocalAffiliation(2020,2025,"verified",false)).toBe("current");
  expect(classifyLocalAffiliation(2020,2026,"verified",false)).toBe("due");
  expect(classifyLocalAffiliation(2020,2027,"verified",false)).toBe("due");
  expect(classifyLocalAffiliation(2021,2026,"verified",false)).toBe("current");
 });
 it("never resurrects previously recorded expiry when the fictional year moves backward; rejects inconsistent facts",()=>{
  expect(classifyLocalAffiliation(2020,2025,"stale",true)).toBe("expired");
  for(const args of [[2020,2025,"verified",true],[2020,2026,"stale",false],[2020,2019,"verified",false],[2020.5,2026,"verified",false],[null,2026,"verified",false],["2020",2026,"verified",false],[2020,2100,"verified",false],[2020,2026,"alumni",false]])expect(classifyLocalAffiliation(args[0],args[1],args[2],args[3] as boolean)).toBeNull();
 });
 it("accepts only exact explicit own renewal request/version intent",()=>{
  const x={tenant:"affiliation-alpha-0123456789abcdef",membershipId:"a0000000-0000-4000-8000-000000000001",version:"2026-12-27T10:00:00.000001Z",confirmation:"yes"};
  expect(parseLocalAffiliationRenewal(x)).toEqual({tenant:x.tenant,membershipId:x.membershipId,version:x.version});
  for(const invalid of [{...x,confirmation:"no"},{...x,tenant:"../foreign"},{...x,version:"2026-12-27"},{...x,membershipId:"unknown"},{...x,admissionYear:2020}])expect(parseLocalAffiliationRenewal(invalid)).toBeNull();
 });
});
