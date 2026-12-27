/** Masked whole-flight report contract for the explicit fictional local fixture; not live analytics policy. */
export type LocalSponsorMetricReport=Readonly<{status:"unavailable"|"pending"|"suppressed"}|{status:"ready";views:number;clicks:number;clickThroughRate:number}>;
const unavailable:LocalSponsorMetricReport={status:"unavailable"};
export function sponsorReportWindow(input:{approved:boolean;enabled:boolean;canManage:boolean;startsAt:string;endsAt:string;checkedAt:string}):"pending"|"ended"|"unavailable"{
 if(!input.approved||!input.enabled||!input.canManage)return "unavailable";
 const start=Date.parse(input.startsAt),end=Date.parse(input.endsAt),at=Date.parse(input.checkedAt);
 if(![start,end,at].every(Number.isFinite)||start>=end)return "unavailable";
 return at<end?"pending":"ended";
}
export function projectMaskedSponsorReport(rows:unknown,expected:{tenantId:string;placementId:string}):LocalSponsorMetricReport{
 if(!Array.isArray(rows)||rows.length!==1)return unavailable;
 const r=rows[0];if(!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).length!==5||!["tenant_id","placement_id","status","view_count","click_count"].every(k=>Object.hasOwn(r,k))||r.tenant_id!==expected.tenantId||r.placement_id!==expected.placementId)return unavailable;
 if(r.status==="unavailable"||r.status==="suppressed")return r.view_count===null&&r.click_count===null?{status:r.status}:unavailable;
 if(r.status!=="ready"||!Number.isSafeInteger(r.view_count)||!Number.isSafeInteger(r.click_count)||r.view_count<=0||r.click_count<0||r.click_count>r.view_count)return unavailable;
 return {status:"ready",views:r.view_count,clicks:r.click_count,clickThroughRate:r.click_count/r.view_count};
}
