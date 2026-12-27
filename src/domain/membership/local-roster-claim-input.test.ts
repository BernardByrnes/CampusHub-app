import {expect,it} from "vitest";
import {parseLocalRosterDispute} from "./local-roster-claim-input";
const exact={tenant:"claim-alpha-0123456789abcdef",membershipId:"a0000000-0000-4000-8000-000000000001",version:"2026-12-27T10:20:30.123456Z",confirmation:"yes"};
it("requires own exact version and explicit review intent; no claimant or slot input",()=>{
 expect(parseLocalRosterDispute(exact)).toMatchObject({tenant:exact.tenant,version:exact.version});
 for(const x of [{...exact,confirmation:"no"},{...exact,slotId:exact.membershipId},{...exact,otherClaimant:exact.membershipId},{...exact,version:"2026-12-27"},{...exact,membershipId:"bad"},null])expect(parseLocalRosterDispute(x)).toBeNull();
});
