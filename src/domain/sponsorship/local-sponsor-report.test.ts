import {describe,expect,it} from "vitest";
import {projectMaskedSponsorReport,sponsorReportWindow} from "./local-sponsor-report";
const own={tenantId:"tenant-a",placementId:"placement-a"},ready={tenant_id:own.tenantId,placement_id:own.placementId,status:"ready",view_count:30,click_count:12};
describe("local fictional aggregate reporting",()=>{
 it("accepts exact own masked report only",()=>expect(projectMaskedSponsorReport([ready],own)).toEqual({status:"ready",views:30,clicks:12,clickThroughRate:.4}));
 it("joint suppressed or unavailable counts never expose numeric or arbitrary metric dimensions",()=>{
  expect(projectMaskedSponsorReport([{...ready,status:"suppressed",view_count:null,click_count:null}],own)).toEqual({status:"suppressed"});
  expect(projectMaskedSponsorReport([{...ready,status:"unavailable",view_count:null,click_count:null}],own)).toEqual({status:"unavailable"});
  for(const bad of [{...ready,status:"suppressed"},{...ready,tenant_id:"other"},{...ready,placement_id:"other"},{...ready,pseudonym:"hidden"},{...ready,view_count:"30"},{...ready,click_count:31},{...ready,view_count:0},{...ready,click_count:-1},{...ready,click_count:1.5}])expect(projectMaskedSponsorReport([bad],own)).toEqual({status:"unavailable"});
  expect(projectMaskedSponsorReport([],own)).toEqual({status:"unavailable"});expect(projectMaskedSponsorReport([ready,ready],own)).toEqual({status:"unavailable"});
 });
 it("only exact approved, enabled, manageable completed flight may query report",()=>{
  const current={approved:true,enabled:true,canManage:true,startsAt:"2026-12-27T12:00:00Z",endsAt:"2026-12-27T13:00:00Z",checkedAt:"2026-12-27T13:00:00Z"};
  expect(sponsorReportWindow(current)).toBe("ended");expect(sponsorReportWindow({...current,checkedAt:"2026-12-27T12:59:59Z"})).toBe("pending");
  for(const invalid of [{...current,approved:false},{...current,enabled:false},{...current,canManage:false},{...current,endsAt:current.startsAt},{...current,checkedAt:"bad"}])expect(sponsorReportWindow(invalid)).toBe("unavailable");
 });
});
