import { describe, expect, it } from "vitest";
import { profileProvenanceText, profileAssuranceText } from "./own-profile-display";

describe("plain membership profile display", () => {
  it("keeps different stored provenance facts distinct",()=>{
    expect(profileProvenanceText("institution_verified")).toBe("Confirmed by your university");
    expect(profileProvenanceText("roster_derived")).toBe("From the university roster");
    expect(profileProvenanceText("self_declared")).toBe("You supplied this");
    expect(profileProvenanceText("optional")).toBe("Not provided");
  });
  it("does not conflate affiliation or a roster match with identity proof",()=>{
    expect(profileAssuranceText("L1")).toEqual({label:"L1 — Weak Affiliation",description:"Affiliation is not proof of student identity."});
    expect(profileAssuranceText("L2")).toEqual({label:"L2 — Roster Match",description:"Roster matching alone is not proof of student identity."});
  });
});
