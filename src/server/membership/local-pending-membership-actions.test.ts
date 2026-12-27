import {describe,it,expect,vi,beforeEach} from "vitest";
const h=vi.hoisted(()=>({submit:vi.fn(),revalidate:vi.fn(),headers:vi.fn()}));
vi.mock("next/headers",()=>({headers:h.headers}));
vi.mock("next/cache",()=>({revalidatePath:h.revalidate}));
vi.mock("./local-pending-membership",()=>({submitLocalPendingMembership:h.submit}));
import {submitPendingMembershipAction} from "./local-pending-membership-actions";
const form=()=>{const f=new FormData();for(const [k,v] of Object.entries({tenant:"pending-alpha",campus:"campus-opaque",division:"",programme:"",admissionYear:"",schedule:""}))f.set(k,v);return f};
beforeEach(()=>{vi.resetAllMocks();h.headers.mockResolvedValue(new Headers())});
describe("settled native request form generations preserve controlled values, not membership authority",()=>{
 it("every failed or repeated invalid return advances key; raw input still passes unchanged to server validator",async()=>{
  h.submit.mockResolvedValue("failed");const first=await submitPendingMembershipAction({status:"idle",generation:0},form());expect(first).toEqual({status:"failed",generation:1});
  const second=await submitPendingMembershipAction(first,form());expect(second).toEqual({status:"failed",generation:2});
  expect(h.submit).toHaveBeenCalledTimes(2);expect(h.revalidate).not.toHaveBeenCalled();
  h.submit.mockResolvedValue("invalid");const third=await submitPendingMembershipAction(second,form());expect(third).toEqual({status:"invalid",generation:3});
 });
 it("invalid duplicate form never reaches canonical source and ordinary submitted remains revalidated",async()=>{
  const bad=form();bad.append("campus","other");expect(await submitPendingMembershipAction({status:"idle",generation:0},bad)).toEqual({status:"invalid",generation:1});expect(h.submit).not.toHaveBeenCalled();
  h.submit.mockResolvedValue("submitted");expect(await submitPendingMembershipAction({status:"invalid",generation:1},form())).toEqual({status:"submitted",generation:2});expect(h.revalidate).toHaveBeenCalledExactlyOnceWith("/membership-request");
 });
});
