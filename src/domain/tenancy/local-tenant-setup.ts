import {isValidTenantSlug,isValidIanaTimezone} from "./tenant";
export type SetupInput={tenant:string;operation:"create"|"settings"|"catalogue";version:number;name:string|null;timezone:string|null;campus:string|null;faculty:string|null;programme:string|null;minimumYear:number|null;maximumYear:number|null};
const label=(x:unknown,max=100)=>typeof x==="string"&&x.trim().length>0&&x.trim().length<=max&&!/[\u0000-\u001f\u007f]/u.test(x)?x.trim():null;
const year=(x:unknown)=>typeof x==="string"&&/^[1-8]$/.test(x)?Number(x):null;
export function parseLocalTenantSetup(raw:unknown):SetupInput|null{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;const r=raw as Record<string,unknown>;
 if(!isValidTenantSlug(r.tenant)||!/^setup-(alpha|beta)-[a-f0-9]{16}$/.test(r.tenant)||r.confirmation!=="yes"||!(r.operation==="create"||r.operation==="settings"||r.operation==="catalogue")||typeof r.version!=="string"||!/^(0|[1-9][0-9]{0,8})$/.test(r.version))return null;
 const operation=r.operation,version=Number(r.version),metadata=operation!=="catalogue";
 if((operation==="create")!== (version===0))return null;
 const keys=["tenant","operation","version","confirmation",...(metadata?["name","timezone","campus"]:["faculty","programme","minimumYear","maximumYear"])];
 if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)))return null;
 const name=metadata?label(r.name,120):null,timezone=metadata&&typeof r.timezone==="string"&&isValidIanaTimezone(r.timezone)&&["Africa/Kampala","Africa/Kigali"].includes(r.timezone)?r.timezone:null,campus=metadata?label(r.campus):null;
 const faculty=metadata?null:label(r.faculty),programme=metadata?null:label(r.programme),minimumYear=metadata?null:year(r.minimumYear),maximumYear=metadata?null:year(r.maximumYear);
 if(metadata&&(!name||!name.startsWith("Fictional ")||!timezone||!campus)||!metadata&&(!faculty||!programme||minimumYear===null||maximumYear===null||minimumYear>maximumYear))return null;
 return {tenant:r.tenant,operation,version,name,timezone,campus,faculty,programme,minimumYear,maximumYear};
}
