import { isUuid } from "@/domain/identifiers/uuid";

type CalendarFields=Readonly<{
  id:string; title:string; venue:string; startsAt:Date; endsAt:Date|null;
  lifecycle:string; past:boolean;
}>;

// RFC 5545 TEXT, not HTML. Keep only already-visible minimal fields;
// never include organiser contacts, descriptions, membership, URLs or attendees.
function calendarText(value:string){
  const normalized=value.replace(/\r\n|\r/g,"\n");
  const clean=Array.from(normalized,c=>{const code=c.codePointAt(0)!;return code<32&&c!=="\n"||code===127?" ":c}).join("");
  return clean.replace(/\\/g,"\\\\").replace(/\n/g,"\\n").replace(/;/g,"\\;").replace(/,/g,"\\,");
}
const encode=new TextEncoder();
function fold(line:string):string{
  let output="",part="",bytes=0;
  for(const ch of line){
    const width=encode.encode(ch).length;
    if(bytes+width>75){output+=part+"\r\n";part=" ";bytes=1;}
    part+=ch;bytes+=width;
  }
  return output+part;
}
function utcStamp(date:Date):string|null{
  if(!(date instanceof Date)||!Number.isFinite(date.getTime()))return null;
  const value=date.toISOString();
  return /^\d{4}-\d{2}-\d{2}T.*Z$/.test(value)&&!value.startsWith("0000")
    ?value.slice(0,19).replace(/[-:]/g,"")+"Z":null;
}

/** User-initiated offline snapshot of an authorized future published event.
 * UTC instants avoid disagreement between campus and device timezones. */
export function eventCalendarFile(event:CalendarFields,now:Date):string|null{
  if(!isUuid(event.id)||typeof event.title!=="string"||!event.title.trim()||event.title.length>500||
     typeof event.venue!=="string"||!event.venue.trim()||event.venue.length>2000||event.lifecycle!=="published"||event.past)return null;
  const stamp=utcStamp(now),start=utcStamp(event.startsAt),end=event.endsAt===null?null:utcStamp(event.endsAt);
  if(stamp===null||start===null||event.startsAt.getTime()<=now.getTime()||
     (event.endsAt!==null&&(end===null||end<=start)))return null;
  const lines=[
    "BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//CampusHub//Event Calendar//EN","CALSCALE:GREGORIAN",
    "BEGIN:VEVENT","UID:"+event.id+"@campushub.invalid","DTSTAMP:"+stamp,"DTSTART:"+start,
    ...(end!==null?["DTEND:"+end]:[]),
    "SUMMARY:"+calendarText(event.title),"LOCATION:"+calendarText(event.venue),
    "STATUS:CONFIRMED","END:VEVENT","END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n")+"\r\n";
}
