import {describe,expect,it} from "vitest";
import {parseOrdinaryEventPublishCommand,parseOrdinaryEventPublishForm} from "./ordinary-event-publish";
const id="00000000-0000-4000-8000-000000000001";
const target={eventId:id,expectedVersion:2};
describe("ordinary initial Event publish",()=>{
  it("binds explicit confirmation to the server-owned saved version",()=>{
    const f=new FormData();f.append("confirm","yes");
    expect(parseOrdinaryEventPublishForm(id,2,f)).toEqual(target);
    expect(parseOrdinaryEventPublishCommand(target)).toEqual(target);
  });
  it("does not treat a missing or repeated confirmation as publication",()=>{
    const f=new FormData();expect(parseOrdinaryEventPublishForm(id,2,f)).toBeNull();
    f.append("confirm","yes");f.append("confirm","yes");expect(parseOrdinaryEventPublishForm(id,2,f)).toBeNull();
  });
  it("keeps commands narrow and expected version valid",()=>{
    expect(parseOrdinaryEventPublishCommand({...target,expectedVersion:2147483647})).toBeNull();
    expect(parseOrdinaryEventPublishCommand({...target,expectedVersion:0})).toBeNull();
    expect(parseOrdinaryEventPublishCommand({...target,eventId:"not-an-event"})).toBeNull();
    const f=new FormData();f.append("confirm","yes");f.append("title","unsaved title");
    expect(parseOrdinaryEventPublishForm(id,2,f)).toBeNull();
  });
});
