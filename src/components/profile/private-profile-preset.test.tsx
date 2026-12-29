
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {PrivateProfilePreset} from "./private-profile-preset";
describe("private personal appearance",()=>{
 it("has native labelled fixed choices, default and truthful local scope",()=>{
  const html=renderToStaticMarkup(<PrivateProfilePreset scope={"a".repeat(64)}/>);
  expect(html).toContain("Make it yours");expect(html).toContain("Your profile avatar");
  expect(html).toContain("Book avatar · Campus blue");
  expect(html).toContain("They reset on a new sign-in");
  expect(html.match(/type="radio"/g)).toHaveLength(8);expect(html.match(/class="cp-profile-option cp-label/g)).toHaveLength(8);
  expect(html.match(/checked=""/g)).toHaveLength(2);
  expect(html).toContain("Reset appearance");
  expect(html).not.toContain("a".repeat(64));
 });
});
