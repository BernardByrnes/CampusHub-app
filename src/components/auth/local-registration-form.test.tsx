import {renderToStaticMarkup} from "react-dom/server";
import {describe,it,expect} from "vitest";
import {LocalRegistrationForm} from "./local-registration-form";
describe("registration first-step explanation and accessible help",()=>{
 const choices=[{slug:"fictional-alpha",label:"Fictional University Alpha"}];
 it("keeps only three original signup inputs and programmatic help for each required control",()=>{
 const html=renderToStaticMarkup(<LocalRegistrationForm mode="signup" choices={choices}/>);
 expect(html).toMatch(/<label[^>]*>Fictional email<\/label>/);
 expect(html).toMatch(/<label[^>]*>University<\/label>/);
 expect(html).toMatch(/<label[^>]*>New password<\/label>/);
 for(const name of ["email","tenant","password"]){const tag=html.match(new RegExp('<(?:input|select)[^>]*name="'+name+'"[^>]*>'))?.[0]??"";expect(tag).toContain("required");}
 const ids=[...html.matchAll(/aria-describedby="([^"]+)"/g)].map(m=>m[1]);expect(ids).toHaveLength(3);for(const id of ids)expect(html).toContain('id="'+id+'"');
 expect(html).toContain("Confirming email is not proof of student membership.");expect(html).toContain("private student access requires a separate membership review.");expect(html).toContain("Use at least 12 characters.");
 expect(html).not.toContain('name="admissionYear"');expect(html).not.toContain('name="programme"');
 });
 it("does not add signup-only academic or university controls to recovery",()=>{const h=renderToStaticMarkup(<LocalRegistrationForm mode="reset" choices={choices}/>);expect(h).not.toContain('name="tenant"');expect(h).not.toContain("Confirming email is not proof of student membership.");expect(h).toContain('name="password"');expect(h).toContain('name="token"')});
});
