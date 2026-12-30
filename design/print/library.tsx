import { useState } from "react";
import { CampusButton, CampusInput, CampusIconButton, CampusTextarea, CampusSelect, CampusLabel, CampusStatus, CampusPager, CampusCard, CampusCheck } from "@/components/ui/campus-controls";
import { Drawer, Tabs, Tooltip, Toast } from "@/components/ui/campus-print-v2/controls";
import { SectionTitle } from "@/components/ui/campus-print-v2/layout";
import { Mark } from "@/components/ui/campus-print-v2/static";
import { DeskTable } from "@/components/ui/desk";
import { OpportunityCard } from "@/components/opportunities/opportunity-card";
import { PlayProgress } from "@/components/quiz/play-progress";
import { DailyQuizPresentation, type DailyQuizPresentationState } from "@/components/quiz/daily-quiz-presentation";
import { OPPORTUNITY_TYPES } from "@/domain/opportunities/opportunity-vocabulary";
import { opportunityLabels } from "@/components/opportunities/opportunity-list-filter";

function Activity(){
  const [state,change]=useState<DailyQuizPresentationState>({kind:"ready"});
  const [xp,update]=useState(0);
  function ready(){change({kind:"ready"})}
  return <div className="review-grid">
    <div><DailyQuizPresentation state={state} onStart={()=>change({kind:"question",number:1,pending:false,question:{
      id:"sample",text:"Which lake borders Entebbe?",options:[{id:"a",text:"Lake Victoria"},{id:"b",text:"Lake Albert"}]},selectedOptionId:null})}
      onSelect={id=>{if(state.kind==="question")change({...state,selectedOptionId:id})}}
      onContinue={()=>change({kind:"unavailable"})} onBack={ready} onDone={ready}/>
      <p className="cp-caption">One sample question. Continue to see the unavailable state. No score is saved.</p>
      <CampusButton variant="underline" onClick={ready}>Reset question</CampusButton></div>
    <div><PlayProgress summary={{totalXp:40+xp,awardedToday:xp,dailyCap:50,remainingToday:50-xp,tenantDay:"2026-12-30",
      capReached:xp===50,cappedAwardToday:false,recent:[],hasMore:false,achievements:{eventXp:false,quizXp:false}}}/>
      <CampusButton variant="outline" onClick={()=>update((xp+10)%60)}>Change sample XP</CampusButton></div>
  </div>;
}

const presets=["Product","Fields","Actions","Staff","Quiz & XP"] as const;
function Fields(){
  return <div className="review-grid">
    {(["form","collection"] as const).map(variant=><CampusCard key={variant}>
      <h2 className="cp-h3">{variant==="form"?"Form":"Collection"}</h2>
      <CampusLabel stacked htmlFor={variant}>Find a club</CampusLabel>
      <CampusInput type="search" variant={variant} id={variant} placeholder="Club name"/>
      <CampusLabel stacked htmlFor={variant+"-type"}>Campus</CampusLabel>
      <CampusSelect variant={variant} id={variant+"-type"}><option>Hill campus</option><option>Lake campus</option></CampusSelect>
      <CampusLabel stacked htmlFor={variant+"-text"}>Notes</CampusLabel>
      <CampusTextarea variant={variant} id={variant+"-text"}/>
      <CampusCheck label="Include weekends"/><CampusCheck kind="switch" label="Show dates" defaultChecked/>
      <Tooltip label="Campus time" text="Times in this example are shown in East Africa Time."/>
    </CampusCard>)}
  </div>;
}
function Actions(){
  const [drawer,setDrawer]=useState(false);
  const [message,show]=useState("");
  const [page,more]=useState(1);
  return <div className="library-stack">
    <section className="example"><h2 className="cp-h3">Actions</h2><div className="lab-tools">
      {(["primary","outline","compactOutline","collectionSubmit","underline"] as const).map((variant,i)=>
        <CampusButton key={variant} variant={variant} onClick={()=>show(variant+" selected")}>{["Continue","Cancel","Reset","Search","Learn more"][i]}</CampusButton>)}
      <CampusIconButton label="Open panel" onClick={()=>setDrawer(true)}><Mark name="eye"/></CampusIconButton>
      <CampusButton disabled>Unavailable</CampusButton>
      <CampusButton variant="outline" disabled aria-busy>Saving…</CampusButton>
      <CampusButton variant="outline" onClick={()=>setDrawer(true)}>Open drawer</CampusButton>
      <Drawer title="Plan your week" open={drawer} onClose={()=>setDrawer(false)}>
        <CampusCheck label="Include sport"/><CampusButton onClick={()=>{setDrawer(false);show("Preview updated")}}>Apply</CampusButton>
      </Drawer></div>
      <Toast tone="info" message={message} dismiss={()=>show("")}/>
    </section>
    <section className="example"><h2 className="cp-h3">Paging</h2>
      <p role="status">Sample page {page} of 3</p>
      {(["compact","inbox","collection"] as const).map(v=><CampusPager variant={v} key={v} aria-label={v+" pagination"}>
        <CampusButton variant="outline" disabled={page===1} onClick={()=>more(page-1)}>Previous</CampusButton>
        <CampusButton disabled={page===3} onClick={()=>more(page+1)}>Next</CampusButton>
      </CampusPager>)}
    </section>
  </div>;
}
function Staff(){
  return <section className="cp-desk" data-desk="admin"><div className="desk-content" data-width="wide">
    <SectionTitle id="facts" action={<CampusStatus as="span" variant="badge">Preview</CampusStatus>}>University workspace</SectionTitle>
    <CampusCard variant="review"><DeskTable headings={["Programme","Schedule"]} caption="Study options" rows={[
      {label:"Industrial design",value:"Day"},{label:"Journalism",value:"Evening"}]}/></CampusCard>
    <CampusCard variant="preferences"><h3 className="cp-h3">Review status</h3>
      <CampusStatus variant="decision">Awaiting a decision</CampusStatus><CampusStatus variant="caution">Only reviewers can make changes.</CampusStatus>
      <CampusStatus>Fictional university</CampusStatus></CampusCard>
    <CampusCard variant="receipt"><CampusStatus variant="event">Event changed</CampusStatus><CampusStatus as="span" variant="unread">Unread</CampusStatus></CampusCard>
  </div></section>;
}
function Offers(){
  const [term,filter]=useState("");
  const [selected,choose]=useState("");
  const choices=OPPORTUNITY_TYPES.filter(v=>opportunityLabels[v].toLowerCase().includes(term.trim().toLowerCase()));
  return <section>
    <SectionTitle id="board">Opportunity cards</SectionTitle>
    <CampusLabel stacked htmlFor="find-type">Search by type</CampusLabel>
    <CampusInput id="find-type" type="search" value={term} onChange={e=>filter(e.currentTarget.value)}/>
    {!choices.length&&<p role="status">No types match. Try “internship”.</p>}
    <ul className="learner-opportunity-card-list" onClick={event=>{
      const target=event.target;
      if(target instanceof Element && target.closest("a")){
        event.preventDefault();
        choose(target.closest("a")?.textContent || "");
      }
    }}>{choices.map((type,i)=>
      <OpportunityCard key={type} hosted href="#listing" tenantTimezone="Africa/Kampala" item={{id:type,type,title:opportunityLabels[type]+" in design",state:"active",
        providerName:"Hill Campus Studio",deadline:new Date(Date.UTC(2027,1,10+i,12))}}/>)}</ul>
    <Drawer title={selected} open={!!selected} onClose={()=>choose("")}><p>Hill Campus Studio · Fictional opportunity preview.</p></Drawer>
    <p id="listing" className="cp-caption">Fictional listings. See the signed screenshot gallery for the application layouts and role-specific navigation.</p>
  </section>;
}
export function Library(){
  const panels=[<Offers key="offers"/>,<Fields key="fields"/>,<Actions key="actions"/>,<Staff key="staff"/>,<Activity key="activity"/>];
  return <Tabs label="Component groups" items={presets.map((label,i)=>({label,panel:panels[i]}))}/>;
}
