"use client";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {DailyQuizPresentation,type DailyQuizPresentationState} from "@/components/quiz/daily-quiz-presentation";
import {PlayProgress} from "./play-progress";
import type {PlayView,PlayActionResult} from "@/server/play/play-workspace";
import type {QuizRepositoryOutcome} from "@/server/repositories/quiz-repository";

type Open=Extract<QuizRepositoryOutcome,{kind:"STARTED"|"RESUMED"}>;
type Submission={editionId:string;command:Open["attempt"]&{key:string;answers:{questionId:string;optionId:string}[]}};
const resultState=(outcome:QuizRepositoryOutcome)=>"result" in outcome?{kind:"result",result:outcome.result,recorded:outcome.kind!=="COMPLETED"} as const:null;
export function PlayController({view,start,submit}:{view:PlayView;start:(choice:"today"|"grace")=>Promise<PlayActionResult>;
 submit:(editionId:string,command:unknown)=>Promise<PlayActionResult>}){
 const [summary,setSummary]=useState(view.summary),[flow,setFlow]=useState<DailyQuizPresentationState>(view.currentResult?{kind:"result",result:view.currentResult,recorded:true}:view.edition?{kind:"ready"}:{kind:"unavailable"});
 const [notice,setNotice]=useState(view.currentResult?"Your recorded result for today.":""),[pending,setPending]=useState(false),[uncertain,setUncertain]=useState(false);
 const open=useRef<{editionId:string;attempt:Open}|null>(null),answers=useRef<Record<string,string>>({}),receipt=useRef<Submission|null>(null),busy=useRef(false);
 const retryHeading=useRef<HTMLHeadingElement>(null),editingReview=useRef(false);
 useEffect(()=>{
   if(uncertain&&!pending)retryHeading.current?.focus();
 },[uncertain,pending]);
 const router=useRouter();
 const done=()=>router.push("/");
 function showQuestion(number:1|2|3|4|5){
  const q=open.current?.attempt.questions[number-1];if(!q)return;
  setFlow({kind:"question",number,question:q,selectedOptionId:answers.current[q.id]??null,pending:false,reviewEdit:editingReview.current});
 }
 async function performStart(choice:"today"|"grace"){
  if(busy.current)return;busy.current=true;setPending(true);setNotice("");
  try{
   const response=await start(choice);const outcome=response.outcome;if(response.summary)setSummary(response.summary);
   if((outcome.kind==="STARTED"||outcome.kind==="RESUMED")&&response.editionId){
    open.current={editionId:response.editionId,attempt:outcome};editingReview.current=false;answers.current={};receipt.current=null;setUncertain(false);showQuestion(1);
    return;
   }
   const result=resultState(outcome);
   if(result){setFlow(result);setNotice("Your recorded quiz result. No additional XP was added.");return}
   setFlow({kind:"unavailable"});
  }catch{setNotice("Could not start the quiz. Please try again.")}
  finally{busy.current=false;setPending(false)}
 }
 async function sendReceipt(item:Submission){
  if(busy.current)return;busy.current=true;setPending(true);setUncertain(true);setNotice("");
  try{
   const response=await submit(item.editionId,item.command);const outcome=response.outcome;
   if(response.summary)setSummary(response.summary);
   const result=resultState(outcome);
   if(result){setFlow(result);setUncertain(false);receipt.current=null;answers.current={};open.current=null;
    if(outcome.kind==="REPLAY"||outcome.kind==="ALREADY_COMPLETED"||outcome.kind==="OWN_RESULT")setNotice("Your recorded quiz result. No additional XP was added.");
    return}
   if(outcome.kind==="UNAVAILABLE"||outcome.kind==="RETRY_AWARD_DAY"){setNotice("Your result wasn’t confirmed. Retry the same submission.");return}
   // An expired/revoked/version-conflicted attempt cannot be silently restarted
   // with changed answers. Clear private memory and return a neutral state.
   receipt.current=null;answers.current={};open.current=null;setUncertain(false);setFlow({kind:"unavailable"});
  }catch{setNotice("Your result wasn’t confirmed. Retry the same submission.")}
  finally{busy.current=false;setPending(false)}
 }
 function select(optionId:string){
  if(flow.kind!=="question"||pending||uncertain||!flow.question.options.some(o=>o.id===optionId))return;
  answers.current={...answers.current,[flow.question.id]:optionId};setFlow({...flow,selectedOptionId:optionId});
 }
 function showReview(){
  if(pending||uncertain||!open.current)return;
  const reviewed=open.current.attempt.questions.map((q,index)=>{
   const selected=q.options.find(option=>option.id===answers.current[q.id]);
   return selected?{number:(index+1) as 1|2|3|4|5,question:q.text,selectedAnswer:selected.text}:null;
  });
  if(reviewed.length!==5||reviewed.some(a=>a===null))return;
  editingReview.current=false;
  setFlow({kind:"review",answers:reviewed.filter(a=>a!==null)});
 }
 function editReview(number:1|2|3|4|5){
  if(flow.kind!=="review"||pending||uncertain)return;
  editingReview.current=true;showQuestion(number);
 }
 function submitAll(){
  if(pending||uncertain||!open.current||busy.current)return;
  const q=open.current.attempt.questions,all=q.map(q=>({questionId:q.id,optionId:answers.current[q.id]!}));
  if(all.length!==5||all.some(a=>!a.optionId))return;
  const item:Submission={editionId:open.current.editionId,command:{...open.current.attempt.attempt,key:crypto.randomUUID(),answers:all}};
  receipt.current=item;void sendReceipt(item);
 }
 function next(){
  if(pending||uncertain)return;
  if(flow.kind==="review"){submitAll();return}
  if(flow.kind!=="question"||!flow.selectedOptionId||!open.current)return;
  if(editingReview.current){showReview();return}
  if(flow.number<5){showQuestion((flow.number+1) as 2|3|4|5);return}
  submitAll();
 }
 return <div className="mx-auto grid w-full min-w-0 max-w-3xl grid-cols-1 gap-5 wrap-anywhere">
  {view.grace&&flow.kind!=="question"&&flow.kind!=="review"&&!uncertain&&!pending&&<div className="mx-auto w-full max-w-2xl rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
   <p className="font-semibold">Still finishing yesterday’s quiz?</p><p className="mt-1 text-sm">You have the short submission grace period to resume an already started quiz.</p>
   <button type="button" onClick={()=>void performStart("grace")} className="mt-3 min-h-11 rounded-xl border border-amber-800 px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">Resume yesterday’s quiz</button>
  </div>}
  {notice&&<p role="status" className="mx-auto w-full max-w-2xl rounded-lg bg-slate-100 p-3 text-sm leading-6 text-slate-800">{notice}</p>}
  {uncertain?<section aria-labelledby="retry-quiz-heading" className="mx-auto w-full max-w-2xl rounded-2xl border border-emerald-200 bg-white p-5">
    <h1 id="retry-quiz-heading" ref={retryHeading} tabIndex={-1} className="rounded-sm text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{pending?"Saving your quiz…":"Your result is not yet confirmed"}</h1>
    <p className="mt-2 text-sm leading-6">We will not give you another award for this quiz. Retry this exact submission to recover the recorded result.</p>
    <div className="mt-4 flex flex-wrap gap-3"><button type="button" disabled={pending} onClick={()=>{const item=receipt.current;if(item)void sendReceipt(item);}} className="min-h-11 rounded-xl bg-emerald-800 px-4 text-white font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60">Retry same submission</button>
     <button type="button" disabled={pending} onClick={done} className="min-h-11 rounded-xl border border-slate-300 px-4 font-semibold">Back to campus</button></div>
  </section>:pending?<section aria-busy="true" className="mx-auto w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5"><p role="status" className="font-semibold">Opening your quiz…</p></section>:
   <DailyQuizPresentation state={flow} onStart={()=>void performStart("today")} onSelect={select} onBack={()=>{if(flow.kind==="question"){if(editingReview.current)showReview();else if(flow.number>1)showQuestion((flow.number-1) as 1|2|3|4)}}} onContinue={next} onDone={done} onReview={showReview} onEditReview={editReview}/>}
  <PlayProgress summary={summary}/>
 </div>
}
