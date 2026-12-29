import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EVENT_CATEGORIES, type EventCategory } from "@/domain/events/student-event-proposal";
import { LocalProposalEditor } from "./local-event-proposal-form";
import { ProposalCategoryPicker, type ProposalCategorySelection } from "./proposal-category-picker";

const render=(value:ProposalCategorySelection,disabled=false)=>renderToStaticMarkup(
  createElement(ProposalCategoryPicker,{value,disabled,onChange:()=>{}}),
);
const radios=(html:string)=>[...html.matchAll(/<input\b[^>]*type="radio"[^>]*>/g)].map(x=>x[0]);
const named=(html:string,name:string)=>[...html.matchAll(/<input\b[^>]*>/g)]
  .map(x=>x[0]).filter(input=>input.includes(`name="${name}"`));

describe("Campus Print V2 proposal adapter preserves the native governed form",()=>{
  it("starts unselected with seven required canonical radios and one ordinary hidden value",()=>{
    const html=render({id:null,custom:""});
    const fields=radios(html);
    expect(fields).toHaveLength(7);
    expect(fields.every(input=>input.includes('name="category"')&&input.includes('required=""'))).toBe(true);
    expect(fields.some(input=>input.includes('checked=""'))).toBe(false);
    expect(fields.map(input=>/value="([^"]+)"/.exec(input)?.[1])).toEqual(Object.keys(EVENT_CATEGORIES));
    expect(named(html,"customCategory")).toEqual([expect.stringContaining('type="hidden"')]);
    expect(named(html,"customCategory")[0]).toContain('value=""');
    expect(html).toContain("Event category");
    expect(html).toContain("Music &amp; Arts");
    expect(html).toContain('data-art="music"');
    expect(html).not.toContain('name="categoryCustom"');
    expect(html).not.toContain('value="music"');
  });

  it.each(Object.keys(EVENT_CATEGORIES).filter(k=>k!=="other") as EventCategory[])(
    "uses exactly that domain value, clears the irrelevant native custom field for %s",
    (id)=>{
      const html=render({id,custom:"stale hidden text"});
      expect(radios(html).filter(input=>input.includes('checked=""'))).toEqual([expect.stringContaining(`value="${id}"`)]);
      expect(named(html,"customCategory")).toHaveLength(1);
      expect(named(html,"customCategory")[0]).toContain('value=""');
      expect(html).not.toContain("stale hidden text");
    },
  );

  it("Other has one required, labelled, bounded custom input without an extra hidden field",()=>{
    const html=render({id:"other",custom:"Fictional crafts"});
    const [field,...rest]=named(html,"customCategory");
    expect(rest).toEqual([]);
    expect(field).toContain('required=""');
    expect(field.toLowerCase()).toContain('maxlength="48"');
    expect(field).toContain('value="Fictional crafts"');
    const fieldId=/id="([^"]+)"/.exec(field)?.[1];
    expect(fieldId).toBeTruthy();
    expect(html).toContain(`for="${fieldId}"`);
    expect(radios(html).filter(input=>input.includes('checked=""'))).toEqual([expect.stringContaining('value="other"')]);
    expect(render({id:"other",custom:""},true)).toMatch(/<fieldset[^>]*disabled=""/);
  });

  it("the real editor uses the adapter and preserves the existing pending/action field shape",()=>{
    const html=renderToStaticMarkup(createElement(LocalProposalEditor,{
      action:async()=> "idle" as const,campuses:[{id:"11111111-1111-4111-8111-111111111111",label:"Fictional campus"}],
      submitLabel:"Submit for review",timeZone:"Africa/Kampala",
    }));
    expect(radios(html)).toHaveLength(7);
    expect(named(html,"customCategory")).toHaveLength(1);
    expect(html).not.toMatch(/<select[^>]*name="category"/);
    for(const name of ["title","description","campus","venue","startsAt","endsAt","rsvpEnabled"])expect(html).toContain(`name="${name}"`);
    expect(html).toContain("Submit for review");
    expect(html).toContain("Africa/Kampala");
  });
});
