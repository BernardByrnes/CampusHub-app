import {describe,expect,it} from "vitest";
import {filterCatalogueBrowse,type CatalogueBrowseGroup} from "./local-catalogue-settings";

const groups:readonly CatalogueBrowseGroup[]=[
  {label:"Faculty of Computing",status:"active",programmes:[{label:"Software Engineering",status:"active"},{label:"Information Systems",status:"inactive"}]},
  {label:"Faculty of Business",status:"active",programmes:[{label:"Accounting",status:"active"}]},
  {label:"Legacy Faculty",status:"inactive",programmes:[]},
];
describe("ordinary local catalogue browse",()=>{
  it("shows the complete existing catalogue, including retired entries, by default",()=>{
    expect(filterCatalogueBrowse(groups,"","all")).toEqual({
      groups:[{visible:true,facultyMatch:true,programmeMatches:[true,true]},{visible:true,facultyMatch:true,programmeMatches:[true]},{visible:true,facultyMatch:true,programmeMatches:[]}],
      visibleGroups:3,matchingProgrammes:3
    });
  });
  it("matches a normalized faculty name and shows its programmes",()=>{
    const r=filterCatalogueBrowse(groups,"  FACULTY   of computing  ","all");
    expect(r.groups).toEqual([{visible:true,facultyMatch:true,programmeMatches:[true,true]},{visible:false,facultyMatch:false,programmeMatches:[false]},{visible:false,facultyMatch:false,programmeMatches:[]}]);
    expect([r.visibleGroups,r.matchingProgrammes]).toEqual([1,2]);
  });
  it("matches one course and retains its faculty solely as parent context",()=>{
    const r=filterCatalogueBrowse(groups,"software engineering","all");
    expect(r.groups[0]).toEqual({visible:true,facultyMatch:false,programmeMatches:[true,false]});
    expect([r.visibleGroups,r.matchingProgrammes]).toEqual([1,1]);
  });
  it("uses lifecycle status on both faculty and programme rows",()=>{
    const active=filterCatalogueBrowse(groups,"","active");
    expect(active.groups).toEqual([{visible:true,facultyMatch:true,programmeMatches:[true,false]},{visible:true,facultyMatch:true,programmeMatches:[true]},{visible:false,facultyMatch:false,programmeMatches:[]}]);
    expect([active.visibleGroups,active.matchingProgrammes]).toEqual([2,2]);
    const retired=filterCatalogueBrowse(groups,"","inactive");
    expect(retired.groups).toEqual([{visible:true,facultyMatch:false,programmeMatches:[false,true]},{visible:false,facultyMatch:false,programmeMatches:[false]},{visible:true,facultyMatch:true,programmeMatches:[]}]);
    expect([retired.visibleGroups,retired.matchingProgrammes]).toEqual([2,1]);
  });
  it("combines lifecycle + search without promoting a nonmatching context faculty",()=>{
    const retired=filterCatalogueBrowse(groups,"  computing ","inactive");
    expect(retired.groups[0]).toEqual({visible:true,facultyMatch:false,programmeMatches:[false,true]});
    expect([retired.visibleGroups,retired.matchingProgrammes]).toEqual([1,1]);
    const no=filterCatalogueBrowse(groups,"software","inactive");
    expect([no.visibleGroups,no.matchingProgrammes]).toEqual([0,0]);
    expect(no.groups.every(g=>!g.visible&&!g.facultyMatch&&!g.programmeMatches.some(Boolean))).toBe(true);
  });
  it("returns honest empty counts without changing the inputs",()=>{
    expect(filterCatalogueBrowse([],"","all")).toEqual({groups:[],visibleGroups:0,matchingProgrammes:0});
    const before=JSON.stringify(groups);
    filterCatalogueBrowse(groups,"missing university","all");
    expect(JSON.stringify(groups)).toBe(before);
  });
});
