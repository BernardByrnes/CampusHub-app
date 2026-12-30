import { demoCrestForLabel } from "./campus-identity";

/** Bounded samples only: provider URLs or uploads are a separate reviewed feature. */
export type EventMedia = Readonly<{ sample:"cultural-night"|"freshers-photo"; focal?:"top"|"center"|"bottom" }>;
const media = {
  "cultural-night":{src:"/campus-static/kivara-cultural-night.svg",width:720,height:1000,alt:"Illustrated Cultural Night poster: music, dance and student societies at the Main Auditorium.",caption:"Full event poster"},
  "freshers-photo":{src:"/campus-static/class.bdaf908f8b36cf72.webp",width:830,height:778,alt:"Sample student-life photograph from the original CampusHub design, with three smiling students.",caption:"Sample campus-life artwork"},
} as const;

export function EventMediaView({value,mode}:{value:EventMedia;mode:"cover"|"detail"}){
  const image=media[value.sample];
  if(!image)return null;
  const focal=value.focal??"center";
  return <figure className={"cp-event-media cp-event-media-"+mode} data-focal={focal}>
    {/* Local, bounded bundled assets only; native loading and reserved geometry preserve the original poster. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={image.src} width={image.width} height={image.height} alt={mode==="cover"?"":image.alt} loading="lazy" decoding="async"/>
    {mode==="detail"&&<figcaption className="cp-caption">{image.caption}</figcaption>}
  </figure>;
}
/** Only the already admitted local rehearsal may show trial artwork. No category or authorization is inferred. */
export function localRehearsalEventMedia(localReadOnly:boolean,remote:boolean,campusLabel:string,eventTitle:string):EventMedia|undefined {
  if(!localReadOnly||remote)return undefined;
  const crest=demoCrestForLabel(campusLabel);
  if(crest==="kivara"&&eventTitle==="Cultural Night")return {sample:"cultural-night",focal:"center"};
  if(crest==="maruvo"&&eventTitle==="Freshers’ Welcome Week")return {sample:"freshers-photo",focal:"top"};
  return undefined;
}
