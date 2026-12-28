import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it,vi} from "vitest";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:()=>{}})}));
import {LocalModerationForm,type State} from "./local-moderation-form";
async function action():Promise<State>{return "idle"}
describe("moderation form accessible control associations",()=>{
 it("explicitly labels each control without including option values and uniquely identifies repeated forms",()=>{
  const html=renderToStaticMarkup(<><LocalModerationForm mode="notice" action={action}/><LocalModerationForm mode="complaint" action={action}/><LocalModerationForm mode="dismiss" action={action}/><LocalModerationForm mode="hold" action={action}/></>);
  const labels=[...html.matchAll(/<label\b[^>]*\bfor="([^"]+)"[^>]*>([^<]+)<\/label>/g)];
  const reasons=labels.filter(l=>l[2]==="Reason");
  expect(reasons).toHaveLength(4);
  expect(new Set(labels.map(l=>l[1])).size).toBe(labels.length);
  expect(labels).toHaveLength(8);
  const controls=[...html.matchAll(/<(?:select|textarea|input)\b[^>]*\bid="([^"]+)"[^>]*>/g)].map(m=>({id:m[1],markup:m[0]}));
  expect(controls).toHaveLength(labels.length);
  for(const label of labels)expect(controls.filter(c=>c.id===label[1])).toHaveLength(1);
  for(const reason of reasons)expect(controls.find(c=>c.id===reason[1])?.markup).toContain('name="reason"');
  const administrator=labels.find(l=>l[2]==="Administrator");expect(controls.find(c=>c.id===administrator?.[1])?.markup).toContain('name="target"');
  const note=labels.find(l=>l[2]==="Private note (optional)"),noteMarkup=controls.find(c=>c.id===note?.[1])?.markup;
  expect(noteMarkup).toContain('name="note"');expect(noteMarkup).toContain('aria-describedby=');
  const help=noteMarkup?.match(/aria-describedby="([^"]+)"/)?.[1];expect(help).toBeTruthy();expect(html).toContain('id="'+help+'"');
  const confirm=labels.filter(l=>l[2].startsWith("Confirm "));expect(confirm).toHaveLength(2);
  for(const label of confirm)expect(controls.find(c=>c.id===label[1])?.markup).toContain('name="confirm"');
 });
});
