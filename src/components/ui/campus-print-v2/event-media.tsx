import type { RefCallback } from "react";
import { demoCrestForLabel } from "./campus-identity";
import {demoEventMedia as media} from "./demo-event-media";

/** Bundled original demo assets only; storage-backed URLs require a separate, authorized record projection. */
export type DemoMediaKey=keyof typeof media;
export type EventMedia=Readonly<{sample:DemoMediaKey;focal?:"top"|"center"|"bottom"}>;
export function EventMediaView({value,mode,onImageError,imageRef}:{value:EventMedia;mode:"cover"|"detail";onImageError?:()=>void;imageRef?:RefCallback<HTMLImageElement>}){
  const entry=media[value.sample];
  if(!entry)return null;
  const image=entry[mode],focal=value.focal??"center";
  return <figure className={"cp-event-media cp-event-media-"+mode} data-focal={focal}>
    {/* Original, content-addressed local WebP: lightweight cover and independently optimized complete detail. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img ref={imageRef} onError={onImageError} src={image.src} width={image.width} height={image.height} alt={mode==="cover"?"":entry.alt} loading="lazy" decoding="async"/>
    {mode==="detail"&&<figcaption className="cp-caption">{entry.caption}</figcaption>}
  </figure>;
}
/** Exact fictional local rehearsal binding only, after the already admitted signed scope. Never a real record, category or permission inference. */
export function localRehearsalEventMedia(localReadOnly:boolean,remote:boolean,campusLabel:string,eventTitle:string):EventMedia|undefined {
  if(!localReadOnly||remote)return undefined;
  const crest=demoCrestForLabel(campusLabel);
  if(crest==="kivara"){
    if(eventTitle==="Cultural Night")return {sample:"kivara-cultural-night",focal:"center"};
    if(eventTitle==="Interfaculty Debate")return {sample:"kivara-debate",focal:"center"};
    if(eventTitle==="Campus Talent Showcase")return {sample:"kivara-pageant",focal:"center"};
  }
  if(crest==="maruvo"){
    if(eventTitle==="Career & Internship Fair")return {sample:"maruvo-career-fair",focal:"center"};
    if(eventTitle==="Open Mic Evening")return {sample:"maruvo-open-mic",focal:"center"};
    if(eventTitle==="Interhall Football Final")return {sample:"maruvo-football",focal:"center"};
  }
  return undefined;
}
