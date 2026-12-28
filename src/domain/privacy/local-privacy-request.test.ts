import {describe,it,expect} from "vitest";import {parsePrivacyRequest,parsePrivacyReceipts,privacyRequestKinds} from "./local-privacy-request";
describe("private fictional request and minimal receipt",()=>{
 const x={tenant:"moderation-alpha-0123456789abcdef",kind:"access",confirm:true},ref="123e4567-e89b-42d3-a456-426614174000",receipt={reference:ref,kind:"access",receivedAt:"2026-12-28T05:00:00Z",status:"received"};
 it("accepts four requests without executing a right",()=>{for(const kind of privacyRequestKinds)expect(parsePrivacyRequest({...x,kind})?.kind).toBe(kind);});
 it("rejects actor, payload, unknown decisions, note, malformed scope and missing confirmation",()=>{for(const a of [{...x,actor:"other"},{...x,note:"secret"},{...x,export:true},{...x,kind:"approved"},{...x,tenant:"actual-campus"},{...x,confirm:false},null])expect(parsePrivacyRequest(a)).toBeNull()});
 it("accepts only own minimal receipt shape and no processing claim",()=>{expect(parsePrivacyReceipts([receipt])).toEqual([receipt]);expect(parsePrivacyReceipts([])).toEqual([]);for(const a of [[{...receipt,owner:"student"}],[{...receipt,status:"deleted"}],[{...receipt,receivedAt:"wrong"}],[receipt,receipt],[{...receipt,reference:"bad"}]])expect(parsePrivacyReceipts(a)).toBeNull()});
});
