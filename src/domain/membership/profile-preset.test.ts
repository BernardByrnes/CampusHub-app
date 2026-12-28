
import {describe,expect,it} from "vitest";
import {DEFAULT_PROFILE_PRESET,PROFILE_ACCENTS,PROFILE_AVATARS,parseProfilePreset} from "./profile-preset";
describe("bounded private browser profile presets",()=>{
  it("recognizes every explicit fixed choice",()=>{
    for(const avatar of PROFILE_AVATARS)for(const accent of PROFILE_ACCENTS)expect(parseProfilePreset(JSON.stringify({avatar,accent}))).toEqual({avatar,accent});
  });
  it("ignores absent, malformed, unknown or extra local data",()=>{
    for(const raw of [null,undefined,"", "[1,2]","{}", '{"avatar":"custom","accent":"plum"}','{"avatar":"spark","accent":"arbitrary"}','{"avatar":"spark","accent":"plum","other":"ignored"}',JSON.stringify({avatar:"spark",accent:"x".repeat(200)})])expect(parseProfilePreset(raw)).toEqual(DEFAULT_PROFILE_PRESET);
  });
});
