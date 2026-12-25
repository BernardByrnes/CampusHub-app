import { describe, expect, it, vi } from "vitest";
import { PARTICIPATION_STAGES, evaluateOrderedParticipation, type ParticipationChecks } from "./participation-evaluation";

const order=["tenant","module","resource","membership","assurance","audience","verifiedAttributes","prerequisites"] as const;
type Denial={code:string};
const fallback={code:"PREREQUISITE_MISSING"};
function checksAt(stops:readonly string[]) {
  const calls:string[]=[];
  const check = (stage: (typeof order)[number]) => vi.fn(()=>{
    calls.push(stage);return stops.includes(stage)?{code:stage}:null;
  });
  const checks: ParticipationChecks<Denial> = {
    tenant:check("tenant"), module:check("module"), resource:check("resource"), membership:check("membership"),
    assurance:check("assurance"), audience:check("audience"), verifiedAttributes:check("verifiedAttributes"),
    prerequisites:check("prerequisites"),
  };
  return {checks,calls};
}
describe("shared pure GSC-14 runner",()=>{
  it("uses the canonical eight stages and exactly the first denial for every mask",()=>{
    expect(PARTICIPATION_STAGES).toEqual(order);
    for(let mask=0;mask<256;mask++){
      const stops=order.filter((_s,i)=>(mask & (1<<i))!==0);
      const {checks,calls}=checksAt(stops);
      const first=stops[0];
      expect(evaluateOrderedParticipation(checks,fallback),"mask="+mask).toEqual(first?{allowed:false,denial:{code:first}}:{allowed:true});
      expect(calls).toEqual(first?order.slice(0,order.indexOf(first)+1):order);
    }
  });
  it("fails closed on missing or malformed stage results and still short-circuits",()=>{
    const {checks}=checksAt([]);
    expect(evaluateOrderedParticipation({...checks,module:undefined} as unknown as ParticipationChecks<Denial>,fallback)).toEqual({allowed:false,denial:fallback});
    expect(evaluateOrderedParticipation({...checks,resource:()=>undefined} as unknown as ParticipationChecks<Denial>,fallback)).toEqual({allowed:false,denial:fallback});
    expect(evaluateOrderedParticipation({...checks,audience:()=>{throw new Error("no evidence")}},fallback)).toEqual({allowed:false,denial:fallback});
  });
});
