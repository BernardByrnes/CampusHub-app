import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { Brand } from "@/components/ui/brand";
import { CampusButton, CampusInput, CampusLabel } from "@/components/ui/campus-controls";
import { categories, categoryKeys, EventCard, Mark, type Category } from "@/components/ui/campus-print-v2/static";
import { CategoryPicker, CategoryFilters, type Selection } from "@/components/ui/campus-print-v2/controls";
import { Library } from "./library";
import { DemoCampuses } from "./demo";
import tokens from "@/components/ui/campus-print-v2/tokens.json";
import { Feedback, Motion } from "./states";

const samples: Record<Category,[string,string,string,string,string]> = {
  pageants:["Campus","Royalty","Fri, 16 Oct","6:00 pm","Main auditorium"],
  music:["Acoustic","Nights","Sat, 17 Oct","5:30 pm","Student centre terrace"],
  culture:["Culture","Fest","Sun, 18 Oct","3:00 pm","Freedom Square"],
  clubs:["Varsity","Debate","Tue, 20 Oct","4:00 pm","Guild hall"],
  careers:["Build","Kampala","Thu, 22 Oct","9:00 am","Innovation lab"],
  sports:["Interhall","Finals","Sat, 24 Oct","3:30 pm","University pitch"],
  other:["Sunday","Hangout","Sun, 25 Oct","2:00 pm","East courtyard"]
};
function Ticket({id,custom="",list=false}:{id:Category;custom?:string;list?:boolean}){
  const [top,bottom,day,time,place]=samples[id];
  return <EventCard id={id} category={custom} top={top} bottom={bottom} day={day} time={time} place={place} heading={list?"h2":"h3"}/>;
}
const examples={display:"Campus life",h1:"Your week on campus",h2:"Around campus",h3:"Open mic night",h4:"What to bring",body:"Bring your student ID and arrive 15 minutes before the show.",label:"Event category",caption:"Updated 10 minutes ago",numbers:"08:30   12:45   17:00",button:"View event",navigation:"Home   Events   Profile"};
function TypeStudy(){
  const [copy,setCopy]=useState("");
  return <div className="review-type">
    <div className="review-sample">
      <h2 className="cp-display">Make it <span>yours.</span></h2>
      <p className="cp-body">Anton for the poster. DM Sans for the details.</p>
    </div>
    <div className="cp-field"><CampusLabel htmlFor="type-copy" className="cp-label">Try your own text</CampusLabel>
      <CampusInput className="cp-input" id="type-copy" placeholder="Try a title" value={copy} onChange={e=>setCopy(e.target.value)}/></div>
    {Object.entries(tokens.type).map(([key,v])=><section key={key}>
      <div><h2 className="cp-h4">{key}</h2><p className="cp-caption">{v.family} · {v.weight}<br/>{v.mobile} / {v.desktop} px · {v.height} line height<br/>{v.tracking} em tracking</p></div>
      <p className={"cp-"+key}>{copy||examples[key as keyof typeof examples]}</p>
    </section>)}
  </div>;
}

const pages=["Demo","Categories","Events","Library","Type","Feedback","Motion"] as const;
type Page=typeof pages[number];
const headings={Demo:"Campus life preview",Library:"Component library",Categories:"Event category",Events:"Explore events",Type:"Type guide",Feedback:"Feedback",Motion:"Motion study"};
function Gallery(){
  const [page,show]=useState<Page>(location.hash==="#motion"?"Motion":location.hash==="#demo"?"Demo":"Categories");
  const [large,zoom]=useState(false);
  const [choice,choose]=useState<Selection>({id:"pageants",custom:""});
  const [filter,setFilter]=useState<Category|null>(null);
  const [invalid,setInvalid]=useState(false);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{document.documentElement.style.fontSize=large?"200%":""},[large]);
  useEffect(()=>{
    function pointer(){delete document.documentElement.dataset.keys}
    function keyboard(){document.documentElement.dataset.keys="true"}
    document.addEventListener("pointerdown",pointer,true);
    document.addEventListener("keydown",keyboard,true);
    return ()=>{document.removeEventListener("pointerdown",pointer,true);document.removeEventListener("keydown",keyboard,true)};
  },[]);
  function preview(e:FormEvent){
    e.preventDefault();
    if(choice.id==="other"&&!choice.custom.trim()){
      setInvalid(true);
      document.getElementById("event-custom")?.focus();
      return;
    }
    setFilter(choice.id);show("Events");
    requestAnimationFrame(()=>{heading.current?.focus({preventScroll:true});scrollTo(0,0)});
  }
  return <div className="review">
    <a className="skip" href="#review-title">Skip to content</a>
    <header className="review-head"><div>
      <Brand/>
      <nav aria-label="Design examples">{pages.map(p=><button key={p} className="cp-navigation" type="button" aria-current={page===p?"page":undefined}
        onClick={()=>show(p)}>{p}</button>)}</nav>
      <button className="cp-navigation zoom" aria-pressed={large} title="Preview double text size" onClick={()=>zoom(!large)}>Aa · {large?"200%":"100%"}</button>
    </div></header>
    <main className="review-main">
      <div key={page} className="review-page">
        <div className="review-kicker cp-caption">Campus Print <b>V2</b></div>
        <h1 ref={heading} tabIndex={-1} id="review-title" className="cp-h1">{headings[page]}
          <svg aria-hidden="true" viewBox="0 0 38 39" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round"><path d="M4 17L8 4M14 21L27 8M20 31L34 27"/></svg></h1>
        {page==="Categories"&&<form className="review-split" onSubmit={preview} noValidate>
          <CategoryPicker name="category" legend="Choose one category that best fits your event." required
            customId="event-custom" value={choice} onChange={next=>{choose(next);setInvalid(false)}}
            customError={invalid?"Enter a category or choose one above.":undefined}/>
          <aside className="review-preview">
            <h2 className="cp-label"><Mark name="eye"/>Event card preview</h2>
            <div><Ticket id={choice.id??"other"} custom={choice.custom}/></div>
            <CampusButton className="cp-button" type="submit">View matching events <Mark name="arrow"/></CampusButton>
            <p className="cp-caption">Sample events only. Nothing is published.</p>
          </aside>
        </form>}
        {page==="Events"&&<>
          <CategoryFilters value={filter} onChange={setFilter}/>
          <p role="status" className="cp-label review-count">{filter?"1 event · "+categories[filter]:"7 events"}</p>
          <div className="review-events">{categoryKeys.filter(k=>!filter||k===filter).map(k=>
            <Ticket list key={k} id={k} custom={choice.custom}/>)}</div>
          <button type="button" className="cp-button cp-secondary" onClick={()=>{show("Categories");scrollTo(0,0)}}>Change category</button>
        </>}
        {page==="Demo"&&<DemoCampuses/>}
          {page==="Library"&&<Library/>}
        {page==="Type"&&<TypeStudy/>}
        {page==="Feedback"&&<Feedback/>}
        {page==="Motion"&&<Motion/>}
      </div>
    </main>
  </div>;
}
createRoot(document.getElementById("gallery")!).render(<Gallery/>);
