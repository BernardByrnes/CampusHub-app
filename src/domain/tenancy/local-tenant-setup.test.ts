import {describe,it,expect} from "vitest";
import {parseLocalTenantSetup} from "./local-tenant-setup";
const tenant="setup-alpha-0123456789abcdef",base={tenant,operation:"create",version:"0",confirmation:"yes",name:"Fictional University Alpha",timezone:"Africa/Kampala",campus:"Main Campus"};
describe("exact isolated fictional tenant setup inputs",()=>{
 it("creates only fixed fictional suspended setup metadata and no caller roles or lifecycle",()=>{
  expect(parseLocalTenantSetup(base)?.operation).toBe("create");
  for(const x of [{...base,tenant:"makerere"},{...base,name:"Actual University"},{...base,status:"active"},{...base,role:"admin"},{...base,timezone:"bad"},{...base,version:"1"},{...base,confirmation:"no"}])expect(parseLocalTenantSetup(x)).toBeNull();
 });
 it("only existing version settings and one initial bounded curriculum",()=>{
  expect(parseLocalTenantSetup({...base,operation:"settings",version:"1"})?.version).toBe(1);
  const c={tenant,operation:"catalogue",version:"2",confirmation:"yes",faculty:"Faculty",programme:"Programme",minimumYear:"1",maximumYear:"5"};
  expect(parseLocalTenantSetup(c)?.maximumYear).toBe(5);
  for(const x of [{...c,minimumYear:"6"},{...c,maximumYear:"9"},{...c,version:"0"},{...c,programme:""},{...c,facultyId:"forged"}])expect(parseLocalTenantSetup(x)).toBeNull();
 });
});