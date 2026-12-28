import assert from "node:assert/strict";
import { test } from "node:test";
import { filterOpportunityQueueRows } from "../src/components/publisher/opportunity-queue-filter.ts";
const rows=[{id:"1",title:"Career Skills",category:"internship"},{id:"2",title:"Café Scholars",category:"scholarship"},{id:"3",title:"Career Skills Lab",category:"hackathon"}];
const categories=["internship","scholarship","hackathon"];
test("filters only provided titles and exact current category, keeps stable order",()=>{
 assert.deepEqual(filterOpportunityQueueRows(rows,"career", "all",categories),[rows[0],rows[2]]);
 assert.deepEqual(filterOpportunityQueueRows(rows,"   CAFE\u0301   ","scholarship",categories),[rows[1]]);
 assert.deepEqual(filterOpportunityQueueRows(rows,"career","hackathon",categories),[rows[2]]);
});
test("no query preserves rows identity; unknown category is all, no new data",()=>{
 assert.equal(filterOpportunityQueueRows(rows,"","all",categories),rows);
 assert.equal(filterOpportunityQueueRows(rows,"  ","unrecognized",categories),rows);
 assert.deepEqual(filterOpportunityQueueRows(rows,"foreign","all",categories),[]);
 assert.deepEqual(filterOpportunityQueueRows(rows,"internship","all",categories),[]);
});
test("review state filter is exact and independent of opportunity type",()=>{
 const review=[{id:"1",title:"Career Skills",category:"draft"},{id:"2",title:"Career Skills Lab",category:"published"},{id:"3",title:"Café Scholars",category:"suspended"}];
 assert.deepEqual(filterOpportunityQueueRows(review,"career","published",["draft","published","suspended"]),[review[1]]);
 assert.deepEqual(filterOpportunityQueueRows(review,"","suspended",["draft","published","suspended"]),[review[2]]);
 assert.deepEqual(filterOpportunityQueueRows(review,"café","draft",["draft","published","suspended"]),[]);
});
