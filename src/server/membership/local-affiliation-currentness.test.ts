import {afterEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const {configured,fixture,select,execute,limit}=vi.hoisted(()=>({configured:vi.fn(),fixture:vi.fn(),select:vi.fn(),execute:vi.fn(),limit:vi.fn()}));
vi.mock("@/server/db/client",()=>({db:{select,execute}}));
vi.mock("./local-affiliation-fixture",()=>({localAffiliationConfigured:configured,localAffiliationFixture:fixture,localAffiliationActor:vi.fn()}));
vi.mock("@/server/repositories/publication-repository",()=>({DrizzlePublicationRepository:vi.fn()}));
import {localAffiliationContextCode} from "./local-affiliation-currentness";
const id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0"),version="2026-12-27T10:00:00.000001Z";
const context={tenantId:id(1),membershipId:id(2),identitySubjectId:id(3),tenantStatus:"active" as const,membershipStatus:"verified" as const,assuranceLevel:"L2" as const};
const plan={tenantId:id(1),tenantSlug:"affiliation-alpha-0123456789abcdef",membershipId:id(2),subjectId:id(3)};
const current={id:plan.membershipId,version,assurance:"L2",lifecycle:"verified"};
const f={admission_year:2020,reference_year:2025,source:"fictional_admission",label:"Fictional Alpha",db_now_ms:Date.parse("2026-12-27T10:00:00Z"),expiry_admission_year:null,expiry_reference_year:null,previous_version:null,expiry_version:null,renewal_version:null};
function setup(){configured.mockReturnValue(true);fixture.mockReturnValue({plans:[plan]});select.mockReturnValue({from:()=>({where:()=>({limit})})});limit.mockResolvedValue([current]);execute.mockResolvedValue({rows:[f]});}
afterEach(()=>{vi.resetAllMocks()});
it("no extra context lookup in ordinary mode or unrelated/invalid fixture",async()=>{
 configured.mockReturnValue(false);expect(await localAffiliationContextCode(context)).toBeNull();expect(select).not.toHaveBeenCalled();
 configured.mockReturnValue(true);expect(await localAffiliationContextCode(context)).toBe("TENANT_SCOPE_NOT_FOUND");expect(select).not.toHaveBeenCalled();
 setup();expect(await localAffiliationContextCode({...context,tenantId:id(9)})).toBe("TENANT_SCOPE_NOT_FOUND");expect(select).not.toHaveBeenCalled();
});
it("exact valid own reference year cuts off private verified context immediately at six, and historical expiry stays closed on clock rollback",async()=>{
 setup();expect(await localAffiliationContextCode(context)).toBeNull();
 execute.mockResolvedValue({rows:[{...f,reference_year:2026}]});expect(await localAffiliationContextCode(context)).toBe("MEMBERSHIP_RENEWAL_DUE");
 limit.mockResolvedValue([{...current,lifecycle:"stale"}]);const history={...f,expiry_admission_year:2020,expiry_reference_year:2026,previous_version:"2026-12-27T10:00:00.000000Z",expiry_version:version};
 execute.mockResolvedValue({rows:[history]});expect(await localAffiliationContextCode({...context,membershipStatus:"stale"})).toBe("MEMBERSHIP_RENEWAL_DUE");
 execute.mockResolvedValue({rows:[{...history,expiry_admission_year:2019}]});expect(await localAffiliationContextCode({...context,membershipStatus:"stale"})).toBe("TENANT_SCOPE_NOT_FOUND");
});
it("missing/malformed facts or inconsistent canonical identity/version/assurance never permit a private context",async()=>{
 setup();for(const value of [[],[{...f,reference_year:2019}],[f,f],[{...f,source:"unknown"}],[{...f,db_now_ms:"1798365600000"}],[{...f,db_now_ms:new Date()}],[{...f,db_now_ms:NaN}]]){execute.mockResolvedValue({rows:value});expect(await localAffiliationContextCode(context)).toBe("TENANT_SCOPE_NOT_FOUND")}
 execute.mockResolvedValue({rows:[f]});limit.mockResolvedValue([{...current,assurance:"L1"}]);expect(await localAffiliationContextCode(context)).toBe("TENANT_SCOPE_NOT_FOUND");
});

it("integrated accepted exact renewal restores current context only for its effective review year, then blocks later years",async()=>{
 setup();fixture.mockReturnValue({plans:[plan],integrated:true});
 const prior="2026-12-27T10:00:00.000000Z",restored="2026-12-27T10:00:00.000002Z";
 limit.mockResolvedValue([{...current,version:restored}]);
 const reviewed={...f,reference_year:2026,expiry_admission_year:2020,expiry_reference_year:2026,previous_version:prior,expiry_version:version,renewal_version:version,decision:"accepted",decision_previous_version:version,decision_new_version:restored,decision_year:2026,decision_assurance:"L2"};
 execute.mockResolvedValue({rows:[reviewed]});expect(await localAffiliationContextCode(context)).toBeNull();
 execute.mockResolvedValue({rows:[{...reviewed,reference_year:2027}]});expect(await localAffiliationContextCode(context)).toBe("MEMBERSHIP_RENEWAL_DUE");
 for(const changed of [{...reviewed,decision:"declined"},{...reviewed,decision_new_version:version},{...reviewed,decision_assurance:"L1"},{...reviewed,renewal_version:null},{...reviewed,reference_year:2025}]){execute.mockResolvedValue({rows:[changed]});expect(await localAffiliationContextCode(context)).toBe("TENANT_SCOPE_NOT_FOUND")}
});
