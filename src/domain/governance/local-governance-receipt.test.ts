import {describe,expect,it} from "vitest";
import {parseGovernanceView} from "./local-governance";

const tenant="governance-alpha-0000000000000000";
const legacy={tenant,label:"Fictional university",administrator:"primary",version:2,term:null,next:null,publishing:"not_granted",invites:"not_granted",pending:null,commands:[]};
const action={command:"revoke_event_publish",operator:"alternate",recordedAt:"2026-12-29T04:00:00.000Z",version:2};
describe("minimal latest local governance receipt",()=>{
  it("keeps prior formats and explicit first-state absence backward compatible",()=>{
    expect(parseGovernanceView(legacy,tenant)).toEqual(legacy);
    expect(parseGovernanceView({...legacy,lastChange:null},tenant)).toEqual({...legacy,lastChange:null});
  });
  it("accepts only the exact current recorded version and known role label",()=>{
    expect(parseGovernanceView({...legacy,lastChange:action},tenant)?.lastChange).toEqual(action);
    for(const lastChange of [{...action,command:"other"},{...action,operator:"student"},{...action,recordedAt:"invalid"},{...action,version:1},{...action,version:3},{...action,affectedId:"private"},undefined]){
      expect(parseGovernanceView({...legacy,lastChange},tenant)).toBeNull();
    }
  });
  it("does not accept a different university",()=>{
    expect(parseGovernanceView({...legacy,lastChange:action},"governance-beta-0000000000000000")).toBeNull();
  });
});
