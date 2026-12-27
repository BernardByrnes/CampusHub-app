import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it,vi} from "vitest";
const state=vi.hoisted(()=>({client:false}));
vi.mock("react",async importOriginal=>({...await importOriginal<typeof import("react")>(),useSyncExternalStore:(_subscribe:unknown,client:()=>boolean,server:()=>boolean)=>state.client?client():server()}));
vi.mock("./sign-in-form",()=>({SignInForm:()=> <form method="post"><input name="email"/><input name="password"/><button type="submit">Sign in</button></form>}));
import {LocalRegistrationSignIn} from "./local-registration-sign-in";
describe("local registration fail-closed hydration",()=>{
 it("renders no credential or native submit form until the client snapshot",()=>{
  state.client=false;
  const before=renderToStaticMarkup(createElement(LocalRegistrationSignIn));
  expect(before).toContain("Preparing sign-in");expect(before).toContain("Enable JavaScript");
  expect(before).not.toMatch(/<form|name="email"|name="password"|type="submit"/);
  state.client=true;
  const after=renderToStaticMarkup(createElement(LocalRegistrationSignIn));
  expect(after).toContain('name="email"');expect(after).toContain('name="password"');expect(after).toContain('type="submit">Sign in');
 });
});
