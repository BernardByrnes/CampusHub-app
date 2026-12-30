import {expect,it} from "vitest";
import {v4EventPresentation} from "./v4-event-presentation";
import {v4EventId,v4EventSamples} from "./fictional-remote-learner-v4";
const run="1234567890abcdef",scope={tenantId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",tenantSlug:"hosted-alpha-"+run,membershipId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",membershipStatus:"verified"};
const proof={run,learnerRevision:"fictional-v4",anchorSha256:"c".repeat(64)};
const sample=v4EventSamples[0],event={id:v4EventId(run,sample.label,sample.key)!,tenantId:scope.tenantId,version:1,lifecycle:"published",title:sample.title,description:sample.description,venue:sample.venue,startsAt:new Date(sample.starts),endsAt:new Date(sample.ends)};
it("selects only the exact stage/tenant/version scoped bundled event media and category after canonical read",()=>{
 expect(v4EventPresentation(proof,scope,event)).toEqual({media:{sample:"kivara-cultural-night",focal:"center"},category:{category:"culture",customCategory:null}});
 for(const invalid of [null,{...proof,learnerRevision:"fictional-v3"},{...proof,run:"0".repeat(16)},{...proof,anchorSha256:"bad"}])expect(v4EventPresentation(invalid,scope,event)).toBeUndefined();
 for(const invalid of [{...scope,tenantSlug:"hosted-beta-"+run},{...scope,tenantId:"dddddddd-dddd-4ddd-8ddd-dddddddddddd"},{...scope,membershipStatus:"suspended"}])expect(v4EventPresentation(proof,invalid,event)).toBeUndefined();
 for(const invalid of [{...event,id:"dddddddd-dddd-4ddd-8ddd-dddddddddddd"},{...event,version:2},{...event,lifecycle:"postponed"},{...event,title:"Cultural Night impostor"},{...event,startsAt:new Date(0)}])expect(v4EventPresentation(proof,scope,invalid)).toBeUndefined();
});
