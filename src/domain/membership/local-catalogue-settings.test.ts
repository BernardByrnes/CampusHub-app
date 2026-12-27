import {expect,it} from "vitest";
import {normalizeCatalogueLabel,parseCatalogueChange,scheduleChoices,parseCatalogueSchedule} from "./local-catalogue-settings";
const id="a0000000-0000-4000-8000-000000000001",version="2026-12-27T11:00:00.123456Z";
const base={tenant:"catalogue-alpha-0123456789abcdef",operation:"create_faculty",resourceId:"",facultyId:"",version:"",label:"  Applied   Science ",schedule:"",confirm:"yes"};
it("normalizes meaningful labels, requires exact operation/tenant/shape and explicit confirmation",()=>{
 expect(parseCatalogueChange(base)).toMatchObject({label:"Applied Science",resourceId:null,version:null});
 for(const p of [{...base,operation:"delete"},{...base,label:" "},{...base,label:"x"},{...base,label:"x\u0000y"},{...base,resourceId:id},{...base,confirm:"no"},{...base,otherTenant:"b"}])expect(parseCatalogueChange(p)).toBeNull();
 expect(normalizeCatalogueLabel("  Data   Science  ")).toBe("Data Science");
});
it("requires faculty and native schedule only when creating programme, immutable parent in edit, exact version for changes",()=>{
 const programme={...base,operation:"create_programme",facultyId:id,schedule:"day_evening"};
 expect(parseCatalogueChange(programme)).toMatchObject({facultyId:id,schedule:"day_evening"});
 expect(parseCatalogueChange({...programme,facultyId:""})).toBeNull();
 expect(parseCatalogueChange({...programme,schedule:"night"})).toBeNull();
 const edit={...programme,operation:"edit_programme",resourceId:id,facultyId:"",version};
 expect(parseCatalogueChange(edit)).toMatchObject({resourceId:id,version});
 expect(parseCatalogueChange({...edit,facultyId:id})).toBeNull();
 expect(parseCatalogueChange({...edit,version:""})).toBeNull();
 expect(parseCatalogueChange({...edit,operation:"retire_programme",label:"",schedule:""})).toMatchObject({operation:"retire_programme",label:null,schedule:null});
 expect(scheduleChoices("day_evening")).toEqual(["day","evening"]);expect(scheduleChoices("unspecified")).toEqual([]);expect(parseCatalogueSchedule("Night")).toBeNull();
});
