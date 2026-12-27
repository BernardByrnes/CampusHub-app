import {describe,it,expect} from "vitest";
import {parseLocalRegistration,registrationEmail,registrationPassword} from "./local-registration";
const tenant="registration-alpha-0123456789abcdef",email="student@example.invalid",password="fictional-password-12",token="a".repeat(64);
describe("exact local registration command boundary",()=>{
 it("requires email, new password and required issued-format university at signup; no assurance, identity or role",()=>{
 const v={operation:"signup",tenant,email,password};
 expect(parseLocalRegistration(v)).toEqual(v);
 for(const x of [{...v,tenant:"real-university"},{...v,tenant:""},{...v,role:"admin"},{...v,identitySubjectId:"x"},{...v,assurance:"L2"},{...v,email:"real@example.com"},{...v,password:"short"}])expect(parseLocalRegistration(x)).toBeNull();
 });
 it("canonical fictional recipient and bounded password",()=>{
 expect(registrationEmail(" STUDENT@EXAMPLE.INVALID ")).toBe(email);
 for(const x of ["name@gmail.com","a@b.example.invalid","x\n@example.invalid","@example.invalid",null])expect(registrationEmail(x)).toBeNull();
 expect(registrationPassword(password)).toBe(password);
 expect(registrationPassword("x".repeat(129))).toBeNull();
 });
 it("neutral request shapes and exact single-use completion inputs never accept tenant or identity",()=>{
 expect(parseLocalRegistration({operation:"verify_request",email})).toEqual({operation:"verify_request",email});
 expect(parseLocalRegistration({operation:"reset_request",email})).toEqual({operation:"reset_request",email});
 expect(parseLocalRegistration({operation:"verify",token})).toEqual({operation:"verify",token});
 expect(parseLocalRegistration({operation:"reset",token,password})).toEqual({operation:"reset",token,password});
 for(const x of [{operation:"verify",token:"123"},{operation:"verify",token,email},{operation:"reset",token,password,tenant},{operation:"reset_request",email,token}])expect(parseLocalRegistration(x)).toBeNull();
 });
});