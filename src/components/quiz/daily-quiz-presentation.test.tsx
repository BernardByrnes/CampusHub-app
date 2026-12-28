import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DailyQuizPresentation, type DailyQuizPresentationState } from "./daily-quiz-presentation";

const actions={onStart:vi.fn(),onSelect:vi.fn(),onBack:vi.fn(),onContinue:vi.fn(),onDone:vi.fn(),onReview:vi.fn(),onEditReview:vi.fn()};
const question={id:"opaque-question",text:"Synthetic question?",options:[{id:"opaque-a",text:"Choice A"},{id:"opaque-b",text:"Choice B"},{id:"opaque-c",text:"Choice C"}]};
const html=(state:DailyQuizPresentationState)=>renderToStaticMarkup(<DailyQuizPresentation state={state} {...actions}/>);

describe("unmounted Daily Quiz presentation, no runtime authority",()=>{
  it("explains five questions, no speed pressure and whole daily XP cap without an answer-key payload",()=>{
    const ready=html({kind:"ready"});
    expect(ready).toContain("Daily Quiz");expect(ready).toContain("5 questions");
    expect(ready).toContain("Take your time");expect(ready).toContain("up to 10 XP");
    expect(ready).toContain("50 XP daily cap");expect(ready).toContain("Start quiz");
    expect(ready.indexOf(">Start quiz</button>")).toBeLessThan(ready.indexOf(">Back to campus</button>"));
    expect(ready).not.toMatch(/correctOptionId|intentDigest|fingerprint|snapshot|<form|action=/);
  });
  it("has a labelled native radio group and disables advancing until selected, clear accessible progress",()=>{
    const initial=html({kind:"question",number:1,question,selectedOptionId:null,pending:false});
    expect(initial).toContain("Question 1 of 5");expect(initial).toContain("Synthetic question?");
    expect(initial.match(/type="radio"/g)).toHaveLength(3);
    expect(initial.match(/<label\b/g)).toHaveLength(3);expect(initial).toContain("<fieldset");
    expect(initial).toMatch(/<button[^>]*disabled=""[^>]*>Next question<\/button>/);
    expect(initial).not.toContain(">Previous question</button>");
    const selected=html({kind:"question",number:3,question,selectedOptionId:"opaque-b",pending:false});
    expect(selected).toMatch(/<input[^>]*checked=""[^>]*value="opaque-b"[^>]*>/);
    expect(selected).toContain(">Previous question</button>");
    expect(selected).toContain("border-slate-700 bg-slate-100 text-slate-950");
    expect(selected).not.toContain("border-emerald-700 bg-emerald-50");
    expect(selected).not.toContain("5 questions</div>");
    expect(selected).not.toContain("flex-col-reverse");
    expect(selected).not.toMatch(/<button[^>]*disabled=""[^>]*>Next question<\/button>/);
  });
  it("uses finish at the fifth question, pending prevents repeat activation",()=>{
    const final=html({kind:"question",number:5,question,selectedOptionId:"opaque-a",pending:false});
    expect(final).toContain("Question 5 of 5");expect(final).toContain(">Finish quiz</button>");expect(final).toContain(">Review answers</button>");
    const saving=html({kind:"question",number:5,question,selectedOptionId:"opaque-a",pending:true});
    expect(saving).toContain("Submitting");expect(saving).toMatch(/<button[^>]*disabled=""[^>]*>Submitting/);
  });
  it("offers optional review of the five own choices without correctness, and a focused return-to-review edit step",()=>{
    const noChoice=html({kind:"question",number:5,question,selectedOptionId:null,pending:false});
    expect(noChoice).toMatch(/<button[^>]*disabled=""[^>]*>Review answers<\/button>/);
    const review=html({kind:"review",answers:[1,2,3,4,5].map(n=>({number:n as 1|2|3|4|5,question:"Fictional question "+n,selectedAnswer:"My choice "+n}))});
    expect(review).toContain("Review your answers");expect(review).toContain("Your answer: My choice 5");
    expect(review.match(/>Edit question [1-5]<\/button>/g)).toHaveLength(5);
    expect(review).toContain(">Finish quiz</button>");
    expect(review).not.toMatch(/correctOptionId|intentDigest|fingerprint|snapshot|<form|action=|type="radio"/);
    const edit=html({kind:"question",number:5,question,selectedOptionId:"opaque-b",pending:false,reviewEdit:true});
    expect(edit).toContain(">Back to review</button>");expect(edit).toContain(">Return to review</button>");
    expect(edit).not.toContain(">Finish quiz</button>");
  });
  it("renders only caller-owned aggregate score and actual credit, distinct capped and previously credited states",()=>{
    const result={correct:4,questions:5 as const,potentialXp:9,creditedXp:9,previouslyCreditedXp:0,xpDisposition:"AWARD" as const};
    const award=html({kind:"result",result});expect(award).toContain("4/5");expect(award).toContain("+9 XP");
    expect(award).toContain("XP from this quiz");expect(award).not.toContain("not new XP");
    const recorded=html({kind:"result",result,recorded:true});
    expect(recorded).toContain("+9 XP");expect(recorded).toContain("This is the original award, not new XP.");
    const capped=html({kind:"result",result:{...result,creditedXp:0,xpDisposition:"CAPPED"}});
    expect(capped).toContain("4/5");expect(capped).toContain("0 XP");expect(capped).toContain("daily XP cap");
    const previous=html({kind:"result",result:{...result,creditedXp:0,previouslyCreditedXp:5,xpDisposition:"PREVIOUSLY_CONSUMED"}});
    expect(previous).toContain("0 new XP");expect(previous).toContain("5 XP already");
    for(const resultHtml of [award,capped,previous])expect(resultHtml).not.toMatch(/opaque-[abc]|correctOptionId|intentDigest|fingerprint|receipt|<form|action=/);
  });
  it("unavailable is a neutral state without a partial game, award or source details",()=>{
    const unavailable=html({kind:"unavailable"});expect(unavailable).toContain("Quiz unavailable");
    expect(unavailable).not.toMatch(/type="radio"|Start quiz|correctOptionId|sourceQuestion|XP from this quiz/);
  });
});
