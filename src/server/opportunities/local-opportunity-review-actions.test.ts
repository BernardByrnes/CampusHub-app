import {describe,it,expect,vi,beforeEach} from "vitest";
const h=vi.hoisted(()=>({apply:vi.fn(),revalidate:vi.fn(),headers:vi.fn()}));
vi.mock("next/headers",()=>({headers:h.headers}));
vi.mock("next/cache",()=>({revalidatePath:h.revalidate}));
vi.mock("./local-opportunity-review",()=>({applyLocalOpportunityReview:h.apply}));
import {localOpportunityReviewAction} from "./local-opportunity-review-actions";
const make=()=>{const f=new FormData();for(const [k,v] of Object.entries({operation:"publish",tenant:"opportunity-alpha-0123456789abcdef",id:"a0000000-0000-4000-8000-000000000001",version:"1",confirm:"yes"}))f.set(k,v);return f};
beforeEach(()=>{vi.resetAllMocks();h.headers.mockResolvedValue(new Headers())});
describe("each settled local opportunity form requires fresh explicit intent without changing authority",()=>{
 it("same hard-block repeatedly advances rendering generation and never revalidates or changes exact service action",async()=>{
  h.apply.mockResolvedValue("blocked");
  const first=await localOpportunityReviewAction({status:"idle",generation:0},make());
  const second=await localOpportunityReviewAction(first,make());
  expect(first).toEqual({status:"blocked",generation:1});expect(second).toEqual({status:"blocked",generation:2});
  expect(h.apply).toHaveBeenCalledTimes(2);expect(h.apply.mock.calls[1][1]).toEqual({operation:"publish",tenant:"opportunity-alpha-0123456789abcdef",id:"a0000000-0000-4000-8000-000000000001",version:1,confirm:true});expect(h.revalidate).not.toHaveBeenCalled();
 });
 it("missing or duplicate confirmation never invokes service; genuine retry advances generation and revalidates once",async()=>{
  const f=make();f.delete("confirm");
  expect(await localOpportunityReviewAction({status:"idle",generation:0},f)).toEqual({status:"invalid",generation:1});
  const duplicate=make();duplicate.append("confirm","yes");expect(await localOpportunityReviewAction({status:"invalid",generation:1},duplicate)).toEqual({status:"invalid",generation:2});expect(h.apply).not.toHaveBeenCalled();
  h.apply.mockResolvedValue("published");expect(await localOpportunityReviewAction({status:"invalid",generation:2},make())).toEqual({status:"published",generation:3});expect(h.revalidate).toHaveBeenCalledExactlyOnceWith("/publisher/opportunity-review");
 });
 it("render generation is bounded and not sent as authority or persisted",async()=>{
  h.apply.mockResolvedValue("failed");expect(await localOpportunityReviewAction({status:"failed",generation:1_000_000_000},make())).toEqual({status:"failed",generation:1});expect(h.apply.mock.calls[0][1]).not.toHaveProperty("generation");
 });
});
