import {isUuid} from "@/domain/identifiers/uuid";
import {isValidTenantSlug} from "@/domain/tenancy/tenant";
export type PendingMembershipInput=Readonly<{tenant:string;campusId:string;divisionId:string|null;programmeId:string|null;programmeNotListed:boolean;admissionYear:number|null;schedule:"day"|"evening"|null}>;
export type LocalPendingCatalogue=Readonly<{campuses:readonly {id:string;label:string}[];divisions:readonly {id:string;label:string}[];programmes:readonly {id:string;divisionId:string;label:string;schedules:readonly ("day"|"evening")[]}[];admissionYears:readonly number[]}>;
export function parsePendingMembershipInput(raw:unknown):PendingMembershipInput|null{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const c=raw as Record<string,unknown>,keys=["tenant","campus","division","programme","admissionYear","schedule"];
 if(Object.keys(c).length!==keys.length||keys.some(k=>!Object.hasOwn(c,k)||typeof c[k]!=="string"))return null;
 const tenant=c.tenant as string,campus=c.campus as string,division=c.division as string,programme=c.programme as string,year=c.admissionYear as string,schedule=c.schedule as string;
 if(!isValidTenantSlug(tenant)||!isUuid(campus)||(division!==""&&!isUuid(division))||(programme!==""&&programme!=="not-listed"&&!isUuid(programme))||(isUuid(programme)&&!isUuid(division))||(year!==""&&!/^20[0-9]{2}$/.test(year))||(schedule!==""&&schedule!=="day"&&schedule!=="evening"))return null;
 if(schedule!==""&&!isUuid(programme))return null;
 return {tenant,campusId:campus,divisionId:division||null,programmeId:isUuid(programme)?programme:null,programmeNotListed:programme==="not-listed",admissionYear:year===""?null:Number(year),schedule:schedule===""?null:schedule};
}
export function pendingMembershipChoicesMatch(input:PendingMembershipInput,catalogue:LocalPendingCatalogue):boolean{
 if(!catalogue.campuses.some(c=>c.id===input.campusId))return false;
 if(input.divisionId!==null&&!catalogue.divisions.some(d=>d.id===input.divisionId))return false;
 const programme=input.programmeId?catalogue.programmes.find(p=>p.id===input.programmeId&&p.divisionId===input.divisionId):null;
 if(input.programmeId!==null&&!programme)return false;
 if(input.schedule!==null&&(!programme||!programme.schedules.includes(input.schedule)))return false;
 return input.admissionYear===null||catalogue.admissionYears.includes(input.admissionYear);
}
