import type {ReactNode} from "react";
import type { EventMedia } from "./event-media";
import { EventMediaCoverOrIllustration } from "./event-media-fallback";

// Campus Print V2 approved pure artwork and presentation primitives.
export const categories = {
  "pageants": "Pageants & Talent Shows",
  "music": "Music & Arts",
  "culture": "Culture & Social",
  "clubs": "Clubs, Debates & Competitions",
  "careers": "Careers, Workshops & Hackathons",
  "sports": "Sports",
  "other": "Other / Custom Event"
} as const;
export type Category = keyof typeof categories;
/** Art-only bridge: stored event category arts is never renamed. */
export function categoryArtKey(category:import("@/domain/events/student-event-proposal").EventCategory):Category { return category==="arts"?"music":category; }
export const categoryKeys = Object.keys(categories) as Category[];

const paths = {
  check: "m4 12 5 5L20 6",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  info: "M12 8h.01M12 12v5M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
  success: "M7 12l3 3 7-7M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
  warning: "M12 9v4m0 4h.01M10.4 4Q12 1 13.6 4L22 19q1 2-2 2H4q-3 0-2-2Z",
  error: "M12 7v6m0 4h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
  offline: "M3 3l18 18M2 8q2-2 4-2m4-1q6-1 12 3M5 12q2-2 5-2m5 0 4 2M8 16q4-3 8 0m-4 4h.01",
  retry: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  close: "M6 6l12 12M18 6 6 18",
  pin: "M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  date: "M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3ZM3 10h18M8 3v4m8-4v4",
  eye: "M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3"
};

export function Mark({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor"
    fill="none" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

export function CategoryArt({ id }: {id: Category}) {
  return <span className="cp-art" data-art={id} aria-hidden="true"/>;
}

export function FieldError({ id, children }: {id:string; children:ReactNode}) {
  return <p className="cp-error cp-caption" id={id}><Mark name="error"/>{children}</p>;
}

type Tone = "error"|"success"|"warning"|"info"|"offline"|"retry";
export function Notice({tone,title,children,announce,note=false,className=""}:{tone:Tone;title?:string;children?:ReactNode;announce?:"alert"|"status";note?:boolean;className?:string}) {
  return <div className={"cp-note "+className} data-tone={tone} role={announce??(note?"note":undefined)}>
    <Mark name={tone}/><div>{title && <p className="cp-h4">{title}</p>}{children}</div>
  </div>;
}

export function EventSkeleton({label}:{label:string}) {
  return <div className="cp-loader"><span role="status" className="cp-label">{label}</span>
    <div className="cp-bars" aria-hidden="true"><i/><i/><i/></div>
  </div>;
}

export function EmptyState({art,title,children}:{art:Category;title:string;children:ReactNode}) {
  return <div className="cp-empty"><CategoryArt id={art}/><h3 className="cp-h3">{title}</h3>{children}</div>;
}

/** Compact factual demo note, never a replacement for a genuine warning or error. */
export function DemoNotice({children,className=""}:{children:ReactNode;className?:string}){
  return <Notice tone="info" note className={"stage-mode-note cp-demo-note "+className}>{children}</Notice>;
}

/** Shared original V2 poster decoration; no state or authority. */
function EventPosterDecoration() {
  return <svg className="cp-lines" aria-hidden="true" viewBox="0 0 380 230" preserveAspectRatio="none">
        <path d="M-30 166Q31 97 50 157T104 202Q136 195 133 241M245 -18Q203 41 240 35T287 15T366 13T401 42" fill="none" stroke="#758aff" strokeWidth="3"/>
        <path d="M176 33l6 13 13 4-14 3-6 14-4-14-13-4 14-2zM317 173l6 16 18 5-18 4-6 18-4-18-15-6 15-3Z" fill="#ff8765"/>
        <path d="M216 168l-8 21m23-17-1 13m-46-30-13 15M24 28l23-5 6-12" stroke="#f6fa56" fill="none" strokeLinecap="round" strokeWidth="4"/>
      </svg>;
}

/** Presentation only: callers supply real authorized title/link and metadata. */
export function EventPosterTicket({art, title, children, media}:{art?:Category;title:ReactNode;children:ReactNode;media?:EventMedia}) {
  const illustrated=<div className="cp-poster" data-category={art}>
    <EventPosterDecoration/>
    {title}
    {art?<CategoryArt id={art}/>:<span className="cp-art cp-generic-event-art" aria-hidden="true"/>}
  </div>;
  return <article className="cp-ticket cp-live-ticket">
    {media ? <EventMediaCoverOrIllustration key={media.sample} value={media} title={title} illustrated={illustrated}/> : illustrated}
    <div className="cp-meta">{children}</div>
  </article>;
}

/** Compact Anton needs room alongside a large illustration; long words use the normal heading. */
export function usesCompactEventPosterTitle(title:string){
  return Array.from(title).length<=34&&title.split(/\s+/u).every((word,index,words)=>Array.from(word).length<=(index===words.length-1?11:10));
}

/** Preserve arbitrary real title text. Only compact poster-sized titles get the approved second lime line. */
export function EventPosterTitle({title,id}:{title:string;id:string}) {
  const split=title.match(/^(.+?)(\s+)(\S+)$/u);
  const compact=usesCompactEventPosterTitle(title);
  return <span id={id} className="cp-live-title">{compact&&split?<>{split[1]}{split[2]}<span className="cp-poster-accent">{split[3]}</span></>:title}</span>;
}

export function EventCard({id,category,top,bottom,day,time,place,heading:Title="h3"}:{
  id:Category;category?:string;top:string;bottom:string;day:string;time:string;place:string;heading?:"h2"|"h3"
}){
  return <article className="cp-ticket">
    <div className="cp-poster" data-category={id}>
      <EventPosterDecoration/>
      <Title key={id} className="cp-display">{top} <span>{bottom}</span></Title>
      <CategoryArt id={id}/>
    </div>
    <div className="cp-meta">
      <p className="cp-label">{id==="other" && category?.trim()?category.trim():categories[id]}</p>
      <p><Mark name="date"/>{day} · {time}</p>
      <p><Mark name="pin"/>{place}</p>
    </div>
  </article>;
}
