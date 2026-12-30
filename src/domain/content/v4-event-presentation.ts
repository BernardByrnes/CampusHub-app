import {isUuid} from "../identifiers/uuid";
import {v4EventId,v4EventSamples,v4EventMediaSha256} from "./fictional-remote-learner-v4";
type Proof=Readonly<{run:string;learnerRevision?:string;anchorSha256?:string}>|null;
type Scope=Readonly<{tenantId:string;tenantSlug:string;membershipId:string;membershipStatus:string}>;
type Event=Readonly<{id:string;tenantId:string;version:number;lifecycle:string;title:string;description:string;venue:string;startsAt:Date;endsAt:Date|null}>;
/** Input is the already authorized event projection and fresh selected membership,
 * never a request title, caller-selected asset URL or generic real event record. The
 * compiled V4 manifest and complete reviewed byte digest bind each media key. */
export function v4EventPresentation(proof:Proof,scope:Scope,event:Event){
 if(proof?.learnerRevision!=="fictional-v4"||!/^[a-f0-9]{16}$/.test(proof.run)||!/^[a-f0-9]{64}$/.test(proof.anchorSha256??"")||
    !isUuid(scope.tenantId)||!isUuid(scope.membershipId)||scope.membershipStatus!=="verified"||event.tenantId!==scope.tenantId||
    event.version!==1||event.lifecycle!=="published")return undefined;
 const label=(["alpha","beta"] as const).find(t=>scope.tenantSlug==="hosted-"+t+"-"+proof.run);
 if(!label)return undefined;
 const exact=v4EventSamples.find(x=>x.label===label&&v4EventId(proof.run,label,x.key)===event.id);
 if(!exact||event.title!==exact.title||event.description!==exact.description||event.venue!==exact.venue||
    event.startsAt.getTime()!==Date.parse(exact.starts)||event.endsAt?.getTime()!==Date.parse(exact.ends))return undefined;
 const pinned=v4EventMediaSha256[exact.media];
 if(!/^[a-f0-9]{64}$/.test(pinned.cover)||!/^[a-f0-9]{64}$/.test(pinned.detail))return undefined;
 return {media:{sample:exact.media,focal:"center" as const},category:{category:exact.category==="music"?"arts" as const:exact.category,customCategory:null}};
}
