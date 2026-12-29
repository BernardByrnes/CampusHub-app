import { describe, expect, it } from "vitest";
import { EVENT_CATEGORIES, formatProposalMinute, parseLocalProposalForm } from "./student-event-proposal";

const campus="10000000-0000-4000-8000-000000000001";
function fields(v: Record<string,string>){
  const f=new FormData();for(const [key,val] of Object.entries(v)) f.set(key,val);
  return f;
}
const base={title:"Campus Pageant",description:"A fictional performance",venue:"Main hall",campus,category:"pageants",
  customCategory:"",startsAt:"2027-02-28T16:00",endsAt:"2027-03-02T16:30",rsvpEnabled:"yes"};

describe("reviewed campus event proposal input",()=>{
  it("allows each ordinary type, local custom categories and long valid events with no role from input",()=>{
    for(const key of Object.keys(EVENT_CATEGORIES)){
      const f={...base,category:key,customCategory:key==="other"?"Student film club":""};
      expect(parseLocalProposalForm(fields(f),"submit")).toMatchObject({operation:"submit",fields:{category:key,draft:{
        campusId:campus,startsAt:new Date("2027-02-28T16:00Z"),endsAt:new Date("2027-03-02T16:30Z"),rsvpEnabled:true,
        visibility:"MEMBERS",audienceMode:"entire_tenant",organiserId:null
      }}});
    }
  });
  it("rejects unauthorized inputs, invalid calendar dates and non-later ends",()=>{
    for(const f of [
      {...base,tenantId:campus},{...base,actor:"admin"},{...base,visibility:"PUBLIC"},
      {...base,startsAt:"2027-02-30T16:00"},{...base,endsAt:base.startsAt},{...base,category:"other"},
      {...base,category:"__proto__"},{...base,customCategory:"Wrong kind"},
    ])expect(parseLocalProposalForm(fields(f),"submit")).toBeNull();
    const duplicate=fields(base);duplicate.append("title","Second");expect(parseLocalProposalForm(duplicate,"submit")).toBeNull();
  });
  it("interprets university wall time independently of the browser and displays it back without drift",()=>{
    const result=parseLocalProposalForm(fields(base),"submit","Africa/Kampala");
    expect(result).toMatchObject({fields:{draft:{startsAt:new Date("2027-02-28T13:00Z"),endsAt:new Date("2027-03-02T13:30Z")}}});
    expect(formatProposalMinute(new Date("2027-02-28T13:00Z"),"Africa/Kampala")).toBe(base.startsAt);
    expect(parseLocalProposalForm(fields({...base,timeZone:"UTC"}),"submit","Africa/Kampala")).toBeNull();
    expect(parseLocalProposalForm(fields(base),"submit","unknown/invalid")).toBeNull();
  });
  it("refuses missing or ambiguous wall times when the selected university changes its clocks",()=>{
    expect(parseLocalProposalForm(fields({...base,startsAt:"2027-03-14T02:30",endsAt:""}),"submit","America/New_York")).toBeNull();
    expect(parseLocalProposalForm(fields({...base,startsAt:"2027-11-07T01:30",endsAt:""}),"submit","America/New_York")).toBeNull();
    expect(parseLocalProposalForm(fields({...base,startsAt:"2027-11-07T03:30",endsAt:""}),"submit","America/New_York"))
      .toMatchObject({fields:{draft:{startsAt:new Date("2027-11-07T08:30Z"),endsAt:null}}});
  });
  it("requires matching action fields, exact version, and explicit lifecycle confirmation",()=>{
    expect(parseLocalProposalForm(fields({version:"4",confirmed:"yes"}),"publish")).toEqual({operation:"publish",version:4});
    expect(parseLocalProposalForm(fields({version:"4"}),"publish")).toBeNull();
    expect(parseLocalProposalForm(fields({version:"2147483647",confirmed:"yes"}),"publish")).toBeNull();
    expect(parseLocalProposalForm(fields({version:"4",confirmed:"yes",reason:"New date",startsAt:"2027-03-03T12:00",endsAt:""}),"reschedule"))
      .toEqual({operation:"reschedule",version:4,reason:"New date",startsAt:new Date("2027-03-03T12:00Z"),endsAt:null});
    expect(parseLocalProposalForm(fields({version:"4",reason:"   "}),"request_change")).toBeNull();
  });
});
