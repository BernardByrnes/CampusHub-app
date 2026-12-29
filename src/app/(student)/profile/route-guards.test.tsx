import {renderToStaticMarkup} from "react-dom/server";
import {beforeEach,describe,expect,it,vi} from "vitest";
const state=vi.hoisted(()=>({hosted:null as null|{mode:"local"|"remote";learnerReadOnly?:true},resolve:vi.fn(),profile:vi.fn(),edit:vi.fn(),review:vi.fn(),fixture:vi.fn(),affiliation:vi.fn()}));
vi.mock("next/server",()=>({connection:vi.fn()}));
vi.mock("next/headers",()=>({headers:vi.fn(async()=>new Headers())}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("NOT_FOUND")},redirect:(path:string)=>{throw Error("REDIRECT:"+path)}}));
vi.mock("@/server/config/hosted-read-proof-contract",()=>({readHostedStudentProofContract:()=>state.hosted}));
vi.mock("@/server/context/student-home-context",()=>({resolveStudentHomeContext:state.resolve}));
vi.mock("@/server/membership/read-local-own-profile",()=>({readOwnProfileRequest:state.profile}));
vi.mock("@/server/membership/local-profile-year-correction",()=>({readLocalProfileYearEditor:state.edit}));
vi.mock("@/server/membership/local-derived-review",()=>({readLocalDerivedReview:state.review}));
vi.mock("@/server/membership/local-profile-fixture",()=>({localProfileFixture:state.fixture}));
vi.mock("@/server/membership/local-affiliation-fixture",()=>({localAffiliationFixture:state.affiliation}));
vi.mock("@/components/auth/student-session-actions",()=>({StudentSessionActions:()=>null}));
import Profile,{metadata} from "./page";
const view={tenantSlug:"alpha-fictional",university:"Fictional Alpha",membershipState:"Current membership · Verified status",assurance:{label:"Affiliation",description:"Affiliation is not proof of student identity."},campus:{value:"Fictional Alpha Campus",provenance:"Confirmed by your university"},year:{value:"Not provided",provenance:"Not provided"}};
const params=(tenant:string|string[])=>({searchParams:Promise.resolve({tenant})});
beforeEach(()=>{vi.resetAllMocks();state.hosted=null;state.fixture.mockReturnValue(null);state.affiliation.mockReturnValue(null);state.resolve.mockResolvedValue({status:"READY",tenantSlug:"alpha-fictional"});state.profile.mockResolvedValue({status:"READY",profile:view});});
describe("hosted signed own-profile route",()=>{
 it.each(["local","remote"] as const)("renders %s only own profile read with no editing or review controls",async mode=>{
   state.hosted={mode};const html=renderToStaticMarkup(await Profile(params("alpha-fictional")));
   expect(html).toContain("Your profile");expect(html).toContain("Fictional Alpha Campus");
   expect(html).toContain("read-only");expect(html).toContain(mode==="remote"?"Fictional hosted-test proof":"Fictional local hosted-test proof");
   expect(html).not.toContain("profile-review");expect(html).not.toContain("Request university-provided correction");
   expect(html).not.toContain("<form");expect(state.edit).not.toHaveBeenCalled();expect(state.review).not.toHaveBeenCalled();
   expect(state.resolve).not.toHaveBeenCalled();
   expect(state.profile).toHaveBeenCalledWith("alpha-fictional");
   expect(metadata.robots).toEqual({index:false,follow:false});
 });
 it("remains unavailable outside exact local/hosted admission",async()=>{await expect(Profile(params("alpha-fictional"))).rejects.toThrow("NOT_FOUND");expect(state.resolve).not.toHaveBeenCalled()});
 it.each([["AUTH_REQUIRED","/sign-in"],["SELECTION_REQUIRED","/select-university"]])("redirects %s without reading profile data",async(status,path)=>{
   state.hosted={mode:"remote"};state.profile.mockResolvedValue({status});
   await expect(Profile(params("alpha-fictional"))).rejects.toThrow("REDIRECT:"+path);expect(state.resolve).not.toHaveBeenCalled();
 });
 it.each(["beta-fictional",["alpha-fictional","beta-fictional"]])("foreign/invalid selection invokes only one guarded request and exposes no projection",async hint=>{
   state.hosted={mode:"remote"};state.profile.mockResolvedValue({status:"DENIED"});
   const html=renderToStaticMarkup(await Profile(params(hint)));expect(html).toContain("Profile unavailable");expect(html).not.toContain("Fictional Alpha");expect(state.resolve).not.toHaveBeenCalled();
 });
});

it("shows local-only cosmetic appearance in a current fictional hosted profile, not account editors",async()=>{
 state.hosted={mode:"remote"};state.profile.mockResolvedValue({status:"READY",profile:{...view,presetScope:"c".repeat(64)}});
 const html=renderToStaticMarkup(await Profile(params("alpha-fictional")));expect(html).toContain("Make it yours");expect(html).toContain("Reset appearance");expect(html.indexOf("Membership</h2>")).toBeLessThan(html.indexOf("Make it yours"));expect(html.indexOf("Campus details")).toBeLessThan(html.indexOf("Make it yours"));expect(html).not.toContain("Request university-provided correction");expect(html).not.toContain("<form");
 state.profile.mockResolvedValue({status:"DENIED"});expect(renderToStaticMarkup(await Profile(params("other")))).not.toContain("Make it yours");
});

it("reuses the existing private achievement view only in exact local learner scope, no false earned zeros",async()=>{
 const summary={totalXp:5,tenantDay:"2026-12-29",awardedToday:5,dailyCap:50,remainingToday:45,capReached:false,cappedAwardToday:false,recent:[],hasMore:false,achievements:{eventXp:true,quizXp:false}};state.hosted={mode:"local",learnerReadOnly:true};state.profile.mockResolvedValue({status:"READY",profile:{...view,xpPreview:summary}});
 const html=renderToStaticMarkup(await Profile(params("alpha-fictional")));expect(html).toContain("Your XP &amp; level");expect(html).toContain("5 XP");expect(html).toContain("Fictional recorded XP");expect(html).toContain("Event Explorer");expect(html).toMatch(/Event Explorer<\/p><p[^>]*>Earned/);
 state.profile.mockResolvedValue({status:"READY",profile:{...view,xpPreview:null}});const unavailable=renderToStaticMarkup(await Profile(params("alpha-fictional")));expect(unavailable).toContain("XP unavailable");expect(unavailable).not.toContain("0 XP");
 state.hosted={mode:"remote",learnerReadOnly:true};state.profile.mockResolvedValue({status:"READY",profile:{...view,xpPreview:summary}});expect(renderToStaticMarkup(await Profile(params("alpha-fictional")))).not.toContain("Your XP &amp; level");
});
