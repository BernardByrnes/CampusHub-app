import { describe, expect, it } from "vitest";
import { eventCalendarFile } from "./event-calendar-file";

const now=new Date("2026-12-29T06:00:00.200Z");
const id="22222222-2222-4222-8222-222222222222";
const fixture={id,title:"Campus Fête, games; welcome",venue:"Hall A\\B\r\nSecond floor",startsAt:new Date("2026-12-29T10:30:00.123Z"),endsAt:new Date("2026-12-29T12:00:00.999Z"),lifecycle:"published",past:false};
const unfold=(value:string)=>value.replace(/\r\n[ \t]/g,"");

describe("private offline Event calendar file",()=>{
  it("uses UTC, stable ID, CRLF and escaped minimal already-visible fields",()=>{
    const value=eventCalendarFile({...fixture,description:"Never include this description",organiserName:"Private organiser",tenantId:"private tenant"} as typeof fixture,now)!;
    expect(value).toBe("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//CampusHub//Event Calendar//EN\r\nCALSCALE:GREGORIAN\r\nBEGIN:VEVENT\r\nUID:"+id+"@campushub.invalid\r\nDTSTAMP:20261229T060000Z\r\nDTSTART:20261229T103000Z\r\nDTEND:20261229T120000Z\r\nSUMMARY:Campus Fête\\, games\\; welcome\r\nLOCATION:Hall A\\\\B\\nSecond floor\r\nSTATUS:CONFIRMED\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n");
    expect(value).not.toMatch(/ATTENDEE|ORGANIZER|DESCRIPTION|private tenant|Private organiser/);
    expect(eventCalendarFile({...fixture,endsAt:null},now)).not.toContain("DTEND:");
  });
  it("folds Unicode by UTF-8 octets without breaking a character",()=>{
    const title="🎓é".repeat(75);
    const value=eventCalendarFile({...fixture,title},now)!;
    expect(unfold(value)).toContain("SUMMARY:"+title+"\r\n");
    for(const line of value.split("\r\n"))expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(value).not.toContain("�");
  });
  it("rejects canceled, postponed, past, started, malformed and subsecond-unrepresentable schedules",()=>{
    for(const changes of [
      {lifecycle:"cancelled"},{lifecycle:"postponed"},{lifecycle:"draft"},{past:true},{startsAt:now},
      {id:"not-an-id"},{title:""},{venue:" "},{startsAt:new Date(NaN)},
      {endsAt:new Date(NaN)},{endsAt:new Date("2026-12-29T10:30:00.456Z")},{endsAt:new Date("2026-12-29T09:30:00Z")},
    ])expect(eventCalendarFile({...fixture,...changes},now)).toBeNull();
    expect(eventCalendarFile(fixture,new Date(NaN))).toBeNull();
  });
});
