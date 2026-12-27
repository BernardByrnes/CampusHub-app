import {renderToStaticMarkup} from "react-dom/server";
import {describe,it,expect} from "vitest";
import {FictionalAggregatePanel,type FictionalAggregateReport} from "./aggregate-workspace";
const report: FictionalAggregateReport={tenant:"alpha",registered:40,verified:20,weeklyActive:24,returning:12,published:2,notices:[{title:"Fictional campus orientation",reach:11,eligible:30,rate:36.7},{title:"Fictional student update",reach:null,eligible:null,rate:null}]};
describe("isolated aggregate projection",()=>{
 it("presents reportable values and labels the unavailable linked metrics without invented zero",()=>{
  const h=renderToStaticMarkup(<FictionalAggregatePanel report={report}/>);
  expect(h).toContain("Fictional Lakeview");expect(h).toContain("36.7%");expect(h).toContain("Unavailable");expect(h).toContain("No zero is inferred");expect(h).not.toContain("0.0%");
 });
 it("does not render Alpha data or infer hidden values in separate Beta sample",()=>{
  const h=renderToStaticMarkup(<FictionalAggregatePanel report={{tenant:"beta",registered:null,verified:null,weeklyActive:null,returning:null,published:null,notices:[]}}/>);
  expect(h).toContain("Fictional Hillcrest");expect(h).not.toContain("Fictional Lakeview");expect(h).toContain("No reportable notices");expect(h).not.toContain("36.7%");
 });
});