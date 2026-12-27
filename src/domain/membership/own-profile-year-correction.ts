import {isValidTenantSlug} from "@/domain/tenancy/tenant";
export type YearConfig=Readonly<{minimumYear:number;maximumYear:number}>;
export type OwnYearCorrection=Readonly<{tenant:string;version:string;year:number|null}>;
export type OwnYearPlan={kind:"denied"}|{kind:"unchanged"}|{kind:"change";value:number|null;provenance:"optional"|"self_declared"};
const versionPattern=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
export function parseOwnYearCorrection(input:unknown):OwnYearCorrection|null{
 if(!input||typeof input!=="object"||Array.isArray(input))return null;
 const v=input as Record<string,unknown>;
 if(Object.keys(v).length!==3||!Object.hasOwn(v,"tenant")||!Object.hasOwn(v,"year")||!Object.hasOwn(v,"version")||typeof v.tenant!=="string"||!isValidTenantSlug(v.tenant)||typeof v.version!=="string"||!versionPattern.test(v.version)||typeof v.year!=="string"||(v.year!==""&&!/^[1-9][0-9]?$/.test(v.year)))return null;
 return {tenant:v.tenant,version:v.version,year:v.year===""?null:Number(v.year)};
}
/** A bounded local form derives choices from the actual tenant config, not a guessed year range. */
export function profileYearOptions(config:YearConfig|null):number[]{
 if(!config||!Number.isSafeInteger(config.minimumYear)||!Number.isSafeInteger(config.maximumYear)||config.minimumYear<1||config.maximumYear>99||config.maximumYear<config.minimumYear||config.maximumYear-config.minimumYear>19)return [];
 return Array.from({length:config.maximumYear-config.minimumYear+1},(_,i)=>config.minimumYear+i);
}
export function planOwnYearCorrection(previous:number|null,previousProvenance:string,year:number|null,config:YearConfig|null):OwnYearPlan{
 if(!((previous===null&&previousProvenance==="optional")||(Number.isSafeInteger(previous)&&previous!==null&&previous>=1&&previousProvenance==="self_declared")))return {kind:"denied"};
 const years=profileYearOptions(config);
 if(!years.length||(year!==null&&!years.includes(year)))return {kind:"denied"};
 return previous===year?{kind:"unchanged"}:{kind:"change",value:year,provenance:year===null?"optional":"self_declared"};
}
