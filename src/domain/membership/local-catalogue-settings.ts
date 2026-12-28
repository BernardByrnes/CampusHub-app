import {isUuid} from "@/domain/identifiers/uuid";
import {isValidTenantSlug} from "@/domain/tenancy/tenant";
export const LOCAL_CATALOGUE_SCHEDULES=["unspecified","day","evening","day_evening"] as const;
export type CatalogueSchedule=(typeof LOCAL_CATALOGUE_SCHEDULES)[number];
export function parseCatalogueSchedule(v:unknown):CatalogueSchedule|null{return typeof v==="string"&&(LOCAL_CATALOGUE_SCHEDULES as readonly string[]).includes(v)?v as CatalogueSchedule:null}
export function scheduleChoices(s:CatalogueSchedule):readonly ("day"|"evening")[]{return s==="day_evening"?["day","evening"]:s==="day"||s==="evening"?[s]:[]}
const VERSION=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
export type CatalogueOperation="create_faculty"|"edit_faculty"|"retire_faculty"|"create_programme"|"edit_programme"|"retire_programme";
export function normalizeCatalogueLabel(value:unknown){
 if(typeof value!=="string"||[...value].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127))return null;
 const s=value.trim().replace(/\s+/g," ");return s.length>=2&&s.length<=100?s:null;
}
export function parseCatalogueChange(raw:unknown){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const a=raw as Record<string,unknown>,keys=["tenant","operation","resourceId","facultyId","version","label","schedule","confirm"];
 if(Object.keys(a).length!==keys.length||!keys.every(k=>Object.hasOwn(a,k))||typeof a.tenant!=="string"||!isValidTenantSlug(a.tenant)||a.confirm!=="yes"||!(["create_faculty","edit_faculty","retire_faculty","create_programme","edit_programme","retire_programme"] as unknown[]).includes(a.operation))return null;
 const operation=a.operation as CatalogueOperation,create=operation.startsWith("create_"),retire=operation.startsWith("retire_"),programme=operation.endsWith("programme");
 const version=typeof a.version==="string"&&VERSION.test(a.version)&&Number.isFinite(Date.parse(a.version))?a.version:null;
 if(create?(a.resourceId!==""||a.version!==""):( !isUuid(a.resourceId)||!version))return null;
 if(operation==="create_programme"?!isUuid(a.facultyId):a.facultyId!=="")return null;
 const label=retire?null:normalizeCatalogueLabel(a.label),schedule=programme&&!retire?parseCatalogueSchedule(a.schedule):null;
 if(retire?a.label!=="":!label)return null;
 if(programme&&!retire?!schedule:a.schedule!=="")return null;
 return {tenant:a.tenant,operation,resourceId:create?null:a.resourceId as string,facultyId:operation==="create_programme"?a.facultyId as string:null,version:create?null:version,label,schedule};
}


// Client-side browse only: these are the displayed labels/statuses from the existing
// already-authorized catalogue. Matching never reads or writes a resource.
export type CatalogueBrowseStatus="active"|"inactive";
export type CatalogueBrowseFilter="all"|CatalogueBrowseStatus;
export type CatalogueBrowseEntry=Readonly<{label:string;status:CatalogueBrowseStatus}>;
export type CatalogueBrowseGroup=CatalogueBrowseEntry&Readonly<{programmes:readonly CatalogueBrowseEntry[]}>;
const browseLabel=(s:string)=>s.normalize("NFKC").trim().replace(/\s+/g," ").toLocaleLowerCase("en");
export function filterCatalogueBrowse(groups:readonly CatalogueBrowseGroup[],query:string,status:CatalogueBrowseFilter){
  const term=browseLabel(query);
  const includes=(s:string)=>browseLabel(s).includes(term);
  const statusMatches=(s:CatalogueBrowseStatus)=>status==="all"||status===s;
  const matches=groups.map(group=>{
    const labelMatches=includes(group.label);
    const facultyMatch=labelMatches&&statusMatches(group.status);
    const programmeMatches=group.programmes.map(p=>(labelMatches||includes(p.label))&&statusMatches(p.status));
    return {visible:facultyMatch||programmeMatches.some(Boolean),facultyMatch,programmeMatches};
  });
  return {groups:matches,visibleGroups:matches.filter(g=>g.visible).length,matchingProgrammes:matches.reduce((n,g)=>n+g.programmeMatches.filter(Boolean).length,0)};
}
