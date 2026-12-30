import { useEffect, useRef, useState, type FormEvent } from "react";
import tokens from "@/components/ui/campus-print-v2/tokens.json";
import { CampusButton, CampusInput, CampusLabel } from "@/components/ui/campus-controls";
import { EmptyState, EventSkeleton, FieldError, Mark, Notice, CategoryArt } from "@/components/ui/campus-print-v2/static";
import { ConfirmDialog, ErrorSummary, Toast } from "@/components/ui/campus-print-v2/controls";
import { Celebration } from "@/components/ui/celebration";

function Connection(){
  const [stage,change]=useState<"offline"|"retry"|"ready"|"empty"|"loading">("offline");
  useEffect(()=>{
    if(stage!=="retry" && stage!=="loading")return;
    // Demo network simulation only. Production waits for a real result.
    const timer=setTimeout(()=>change("ready"),1600);
    return ()=>clearTimeout(timer);
  },[stage]);
  return <section className="example">
    <h2 className="cp-h3">Event list</h2>
    <div className="cp-actions">{(["offline","loading","empty"] as const).map(s=>
      <button key={s} type="button" className="cp-navigation state-chip" aria-pressed={stage===s} onClick={()=>change(s)}>{s[0].toUpperCase()+s.slice(1)}</button>)}</div>
    {stage==="offline"&&<Notice tone="offline" title="You’re offline"><p>Check your connection, then try loading events again.</p>
      <button type="button" onClick={()=>change("retry")}>Try again</button></Notice>}
    {stage==="retry"&&<Notice tone="retry" title="Trying again…" announce="status"><p>Checking for events.</p></Notice>}
    {stage==="loading"&&<EventSkeleton label="Loading events…"/>}
    {stage==="empty"&&<EmptyState art="other" title="No events on this date">
      <p>Try another date or clear your filters.</p>
      <button className="cp-button cp-secondary" type="button" onClick={()=>change("ready")}>Clear filters</button>
    </EmptyState>}
    {stage==="ready"&&<><Notice tone="success" title="Events loaded" announce="status"/>
      <div className="sample-event"><CategoryArt id="music"/><div><h3 className="cp-h4">Acoustic Nights</h3><p>Sat, 17 Oct · 5:30 pm</p></div></div></>}
  </section>;
}

export function Feedback(){
  const [title,name]=useState(""),[place,venue]=useState("");
  const [errors,setErrors]=useState<{id:string;text:string}[]>([]);
  const [attempt,bump]=useState(0);
  const [message,notify]=useState("");
  const [saved,save]=useState(false);
  const [dialog,ask]=useState(false);
  const saveButton=useRef<HTMLDivElement>(null);
  function submit(event:FormEvent){
    event.preventDefault();
    const problems=[];
    if(!title.trim())problems.push({id:"event-title",text:"Enter an event name."});
    if(!place.trim())problems.push({id:"event-place",text:"Add a venue."});
    setErrors(problems);bump(n=>n+1);
    if(!problems.length){save(true);notify("Preview updated");}
  }
  const fields=[
    {id:"event-title",label:"Event name",value:title,set:name,placeholder:"e.g. Poetry night"},
    {id:"event-place",label:"Venue",value:place,set:venue,placeholder:"e.g. Guild hall"}
  ];
  return <>
    <p className="review-helper cp-body">Try submitting the blank form, correcting the fields and discarding a change. This demo keeps no records.</p>
    <div className="review-grid">
      <section className="example"><h2 className="cp-h3">Event details</h2>
        <form noValidate onSubmit={submit}>
          {!!errors.length&&<ErrorSummary key={attempt} errors={errors}/>}
          {fields.map(f=>{
            const issue=errors.find(e=>e.id===f.id);
            return <div className="cp-field" key={f.id}>
              <CampusLabel className="cp-label" htmlFor={f.id}>{f.label}</CampusLabel>
              <CampusInput className="cp-input" id={f.id} value={f.value} required placeholder={f.placeholder}
                aria-invalid={!!issue} aria-describedby={issue?f.id+"-error":undefined}
                onChange={e=>{const v=e.target.value;f.set(v);save(false);notify("");
                  if(issue&&v.trim()) setErrors(errors.filter(item=>item.id!==f.id));
                }}/>
              {issue&&<FieldError id={f.id+"-error"}>{issue.text}</FieldError>}
            </div>;
          })}
          {saved && <Notice tone="success" title="Your details are ready"><p>{title} · {place}</p></Notice>}
          <div className="cp-actions" ref={saveButton}>
            <CampusButton className="cp-button" type="submit">Check details</CampusButton>
            <CampusButton className="cp-button cp-secondary" type="button" variant="outline" onClick={()=>ask(true)}>Discard changes</CampusButton>
          </div>
        </form>
        <Toast message={message} dismiss={()=>{notify("");saveButton.current?.querySelector("button")?.focus()}}/>
        <ConfirmDialog open={dialog} title="Discard your changes?" description="This clears the name and venue in this preview."
          cancel="Keep editing" action="Discard" onClose={()=>ask(false)}
          onConfirm={()=>{ask(false);save(false);setErrors([]);name("");venue("");notify("Changes discarded")}}/>
      </section>
      <Connection/>
      <section className="example"><h2 className="cp-h3">Before you respond</h2>
        <Notice tone="info" title="Campus time"><p>All times are shown in East Africa Time (EAT).</p></Notice>
        <Notice tone="warning" title="Venue changed"><p>Meet at Guild Hall instead of the main auditorium.</p></Notice>
      </section>
      <section className="example"><h2 className="cp-h3">Unavailable action</h2>
        <p id="blocked">This event has ended. You can still view its details.</p>
        <CampusButton className="cp-button" type="button" disabled aria-describedby="blocked"><Mark name="lock"/>RSVP closed</CampusButton>
        <Notice tone="error" title="We couldn’t load the details"><p>Check your connection and try again from the event list.</p></Notice>
      </section>
    </div>
  </>;
}

export function Motion(){
  const [pending,wait]=useState(false);
  useEffect(()=>{
    if(!pending)return;
    const timer=setTimeout(()=>wait(false),950);
    return ()=>clearTimeout(timer);
  },[pending]);
  const [beat,play]=useState(0);
  const [completed,finish]=useState(false);
  const [burst,celebrate]=useState(false);
  useEffect(()=>{
    if(!burst)return;
    function stop(){celebrate(false)}
    const timer=setTimeout(stop,tokens.motion.ms.celebrate);
    document.addEventListener("keydown",stop,true);
    return ()=>{clearTimeout(timer);document.removeEventListener("keydown",stop,true)};
  },[burst]);
  const [reduced,reduce]=useState(false);
  const [system,systemReduce]=useState(false);
  useEffect(()=>{
    const pref=matchMedia("(prefers-reduced-motion: reduce)");
    function sync(){systemReduce(pref.matches);if(pref.matches)celebrate(false)}
    sync();pref.addEventListener("change",sync);
    return ()=>pref.removeEventListener("change",sync);
  },[]);
  return <div className="study" data-still={system||reduced}>
    <p className="cp-body">Compare one change on both cards. The same content appears immediately. Use a pointer to preview motion, or the keyboard to change it instantly.</p>
    <div className="cp-actions">
      <button className="cp-button" type="button" onClick={()=>play(beat+1)}>Switch both categories</button>
      <label className="cp-label"><input type="checkbox" checked={system||reduced} disabled={system} onChange={e=>{celebrate(false);reduce(e.target.checked)}}/> Reduce motion{system?" (device)":""}</label>
    </div>
    <div className="review-grid">
      {["Before","After"].map((mode,i)=><section key={mode} className="example">
        <h2 className="cp-h3">{mode}</h2>
        <p className="cp-caption">{i===0?"V1 · 320 ms entrance and icon pop":"V2 · 120 ms check, steady content"}</p>
        <div key={beat} className={"motion-card "+(beat?(i?"after":"before"):"")}>
          <CategoryArt id={beat%2?"sports":"music"}/>
          <span className="cp-h4">{beat%2?"Sports":"Music & Arts"}</span><Mark name="success"/>
        </div>
      </section>)}
    </div>
    <section className="example">
      <h2 className="cp-h3">Waiting for events</h2>
      <p>Compare one cycle of the old progress line with a steady label. The example lasts less than a second.</p>
      <button type="button" className="cp-button cp-secondary" disabled={pending} onClick={()=>wait(true)}>Simulate slow loading</button>
      <div className="review-grid" aria-live="polite">
        <div className="study-pending v1">Before · {pending?"Loading…":"Events ready"}{pending&&<i/>}</div>
        <div className="study-pending">After · {pending?"Loading events…":"Events ready"}{pending&&<i/>}</div>
      </div>
    </section>
    <section className="example">
      <h2 className="cp-h3">One reason to celebrate</h2>
      <p>Finish the sample activity to see a single burst. Reopening a result or switching a filter stays quiet.</p>
      {!completed?<button type="button" className="cp-button" onClick={e=>{finish(true);celebrate(e.detail>0&&!reduced&&!system)}}>Finish sample activity</button>:
        <div className="study-result">{burst&&<Celebration/>}<Notice tone="success" title="Activity complete" announce="status"/>
        <button type="button" className="cp-button cp-secondary" onClick={()=>{celebrate(false);finish(false)}}>Reset example</button></div>}
    </section>
  </div>;
}
