import {expect,it,vi} from "vitest";
import {Pool} from "pg";
import {writeFileSync} from "node:fs";
import {join} from "node:path";
import {drizzle} from "drizzle-orm/node-postgres";
import * as schema from "@/server/db/schema";
import {DrizzleEventRepository} from "@/server/repositories/event-repository";
import {DrizzleMembershipRepository} from "@/server/repositories/membership-repository";
import {ReadEventService} from "@/application/events/read-events";
import type {ResourceReadViewer} from "@/domain/authorization/resource-read-policy";
import type {ResolvedTenantReadFacts} from "@/domain/authorization/publication-read-contract";

vi.mock("@/server/db/client",()=>({db:{}})); // actual database injected explicitly below

const run=process.env.CAMPUSHUB_EVENT_SEARCH_QA_RUN,raw=process.env.CAMPUSHUB_EVENT_SEARCH_QA_URL,
  systemId=process.env.CAMPUSHUB_EVENT_SEARCH_QA_SYSTEM_ID;
const expectedDb="campushub_event_search_"+run+"_auth_test";
function requireFixture(){
  if(!raw||!run||!/^[a-f0-9]{16}$/.test(run)||!systemId||!/^\d+$/.test(systemId))throw Error("Owned isolated Event search fixture required");
  const u=new URL(raw);if(u.protocol!=="postgresql:"||u.hostname!=="127.0.0.1"||u.username!=="postgres"||
    u.pathname!=="/"+expectedDb||!u.port||["5432","55435"].includes(u.port)||u.search||u.hash)throw Error("Wrong isolated fixture");
  return new Pool({connectionString:u.toString(),max:2,connectionTimeoutMillis:3000,statement_timeout:20000});
}
const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const now=new Date("2040-01-01T12:00:00Z"),hour=3600000,day=hour*24;

type PlanNode={["Node Type"]:string;["Index Name"]?:string;["Actual Rows"]?:number;["Rows Removed by Filter"]?:number;["Shared Hit Blocks"]?:number;Plans?:PlanNode[]};
function planNodes(node:PlanNode):readonly {node:string;index?:string;rows?:number;removed?:number}[]{
  return [{node:node["Node Type"],index:node["Index Name"],rows:node["Actual Rows"],removed:node["Rows Removed by Filter"]},...(node.Plans??[]).flatMap(planNodes)];
}
const p95=(samples:number[])=>Number([...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1].toFixed(2));

it("searches all eligible fictional events before LIMIT with exact two-campus paging and actual PG plans",async()=>{
 const pool=requireFixture();
 const tenantList=[0,1].map((n)=>({n,tenantId:uuid(1+n*20),campusId:uuid(2+n*20),otherCampus:uuid(3+n*20),
   memberId:uuid(4+n*20),subjectId:uuid(5+n*20),organiserId:uuid(6+n*20),tag:n===0?"Alpha":"Beta"}));
 const expected: {id:string;tenantId:string;pastOnly:boolean;start:string}[]=[];
 const hiddenIds:string[]=[],punctuation=new Map<string,string>(),boundary=new Map<string,string>(),foreignOnly=uuid(9000);
 const captured:{query:string;params:unknown[]}[]=[];
 const database=drizzle({client:pool,schema,logger:{logQuery(query,params){captured.push({query,params});}}});
 const events=new DrizzleEventRepository(database),memberships=new DrizzleMembershipRepository(database);
 const reader=new ReadEventService({events,memberships});

 function ordered(tenantId:string,pastOnly:boolean){
   return expected.filter(row=>row.pastOnly===pastOnly&&row.tenantId===tenantId).sort((a,b)=>
     (pastOnly?(b.start<a.start?-1:b.start>a.start?1:0):(a.start<b.start?-1:a.start>b.start?1:0)) || (a.id<b.id?-1:a.id>b.id?1:0)).map(row=>row.id);
 }
 function input(t:typeof tenantList[number],pastOnly:boolean,searchQuery?:string,afterId:string|null=null){
   const viewer:ResourceReadViewer={kind:"membership",context:{tenantId:t.tenantId,tenantStatus:"active",membershipId:t.memberId,
      identitySubjectId:t.subjectId,assuranceLevel:"L1",membershipStatus:"verified"}};
   const tenantFacts:ResolvedTenantReadFacts={tenantId:t.tenantId,tenantStatus:"active",publicSurfacePermitted:true,onLeaveReadEnabled:false,alumniPublicReadEnabled:false};
   return {tenantId:t.tenantId,viewer,tenantFacts,now,surface:"discover" as const,pastOnly,page:{afterId,...(searchQuery===undefined?{}:{searchQuery})}};
 }
 async function list(t:typeof tenantList[number],pastOnly:boolean,searchQuery?:string,afterId:string|null=null){
   const result=await reader.listEvents(input(t,pastOnly,searchQuery,afterId));
   if(result.outcome!=="OK")throw Error("Expected authorized fixture page");
   return result;
 }
 function exactStart(base:number,i:number){return new Date(base+Math.floor(i/6)*hour).toISOString().replace(/(\.\d{3})Z$/,(_m,ms)=>ms+String(i%3).padStart(3,"0")+"Z");}
 try{
   const identity=(await pool.query("select current_database() db,current_user role,session_user login,(select system_identifier::text from pg_control_system()) system_id")).rows[0];
   expect(identity).toEqual({db:expectedDb,role:"postgres",login:"postgres",system_id:systemId});
   expect((await pool.query("select count(*)::int n from drizzle.__drizzle_migrations")).rows[0].n).toBe(32);
   expect((await pool.query("select count(*)::int n from tenants")).rows[0].n).toBe(0);
   for(const t of tenantList){
     await pool.query("insert into tenants(id,slug,display_name,status,timezone) values($1,$2,$3,'active','Africa/Kampala')",[t.tenantId,"event-search-"+t.tag.toLowerCase()+"-"+run,"Fictional University "+t.tag]);
     await pool.query("insert into campuses(id,tenant_id,label,status) values($1,$2,'Fictional main campus','active'),($3,$2,'Fictional other campus','active')",[t.campusId,t.tenantId,t.otherCampus]);
     await pool.query("insert into memberships(id,tenant_id,identity_subject_id,assurance_level,lifecycle,campus_id,campus_provenance) values($1,$2,$3,'L1','verified',$4,'institution_verified')",[t.memberId,t.tenantId,t.subjectId,t.campusId]);
     await pool.query("insert into organisers(id,tenant_id,name) values($1,$2,$3)",[t.organiserId,t.tenantId,"Fictional CAFÉ society "+t.tag]);
     // Search matches occur only after thousands of ordinary earlier rows in view order.
     // The description intentionally contains the term; description must remain excluded.
     for(const pastOnly of [false,true]){
       const direction=pastOnly?-1:1,start=new Date(now.getTime()+direction*2*hour);
       await pool.query(`insert into events(tenant_id,title,description,venue,starts_at,ends_at,campus_id,visibility,audience_mode,lifecycle,version)
          select $1,'Fictional ordinary event '||g,'Description mentions Café only','Ordinary venue',
            $3::timestamptz + g * $4::int * interval '1 minute',$3::timestamptz + g * $4::int * interval '1 minute' + interval '1 hour',$2,'MEMBERS','entire_tenant','published',2
          from generate_series(1,3000) g`,[t.tenantId,t.campusId,start,direction]);
       for(let i=0;i<45;i++){
         const id=uuid(1000+t.n*1000+(pastOnly?200:0)+i),start=exactStart(now.getTime()+direction*10*day,i);
         const end=new Date(new Date(start).getTime()+hour);
         const title=i%3===0?"Fictional Café gathering "+i:"Fictional activity "+i;
         const venue=i%3===1?"Fictional Cafe\u0301 hall":"Ordinary venue";
         const organiserId=i%3===2?t.organiserId:null,mode=i%4===0?"targeted":"entire_tenant";
         await pool.query("insert into events(id,tenant_id,title,description,venue,starts_at,ends_at,campus_id,organiser_id,visibility,audience_mode,lifecycle,version) values($1,$2,$3,'Fictional event detail',$4,$5,$6,$7,$8,'MEMBERS',$9,'published',2)",
            [id,t.tenantId,title,venue,start,end,t.campusId,organiserId,mode]);
         if(mode==="targeted")await pool.query("insert into event_audience_criteria(tenant_id,event_id,dimension,provenance_policy,campus_id) values($1,$2,'campus','authoritative_only',$3)",[t.tenantId,id,t.campusId]);
         expected.push({id,tenantId:t.tenantId,pastOnly,start});
       }
       const hidden=uuid(4000+t.n*1000+(pastOnly?100:0)),high=uuid(4001+t.n*1000+(pastOnly?100:0));
       hiddenIds.push(hidden,high);
       const when=new Date(now.getTime()+direction*4*hour);
       await pool.query("insert into events(id,tenant_id,title,description,venue,starts_at,ends_at,campus_id,visibility,audience_mode,lifecycle,version) values($1,$2,'Fictional Café excluded','Fictional targeted exclusion','Venue',$4,$5,$3,'MEMBERS','targeted','published',2),($6,$2,'Fictional Café L2 only','Fictional assurance exclusion','Venue',$4,$5,$3,'VERIFIED_MEMBERS','entire_tenant','published',2)",[hidden,t.tenantId,t.campusId,when,new Date(when.getTime()+hour),high]);
       await pool.query("insert into event_audience_criteria(tenant_id,event_id,dimension,provenance_policy,campus_id) values($1,$2,'campus','authoritative_only',$3)",[t.tenantId,hidden,t.otherCampus]);
     }
     const literal=uuid(6000+t.n*20),nonliteral=uuid(6001+t.n*20),draft=uuid(6002+t.n*20),edge=uuid(6003+t.n*20);
     punctuation.set(t.tenantId,literal);boundary.set(t.tenantId,edge);hiddenIds.push(draft);
     await pool.query("insert into events(id,tenant_id,title,description,venue,starts_at,ends_at,campus_id,visibility,audience_mode,lifecycle,version) values($1,$2,'Fictional 50%_ marker','Fictional detail','Venue',$4,$5,$3,'MEMBERS','entire_tenant','published',2),($6,$2,'Fictional 50XY marker','Fictional detail','Venue',$4,$5,$3,'MEMBERS','entire_tenant','published',2),($7,$2,'Fictional Café draft','Fictional detail','Venue',$4,$5,$3,'MEMBERS','entire_tenant','draft',1),($8,$2,'Fictional exact completion marker','Fictional event detail','Venue',$9,$10,$3,'MEMBERS','entire_tenant','published',2)",
       [literal,t.tenantId,t.campusId,new Date(now.getTime()+hour),new Date(now.getTime()+2*hour),nonliteral,draft,edge,new Date(now.getTime()-hour),now]);
     if(t.n===1)await pool.query("insert into events(id,tenant_id,title,description,venue,starts_at,ends_at,campus_id,visibility,audience_mode,lifecycle,version) values($1,$2,'Fictional Beta-only keyword','Fictional detail','Venue',$4,$5,$3,'MEMBERS','entire_tenant','published',2)",[foreignOnly,t.tenantId,t.campusId,new Date(now.getTime()+hour),new Date(now.getTime()+2*hour)]);
     await pool.query("insert into event_lifecycle_history(tenant_id,event_id,sequence,event_version,from_lifecycle,to_lifecycle,starts_at,ends_at,occurred_at) select tenant_id,id,1,2,'draft','published',starts_at,ends_at,$2 from events where tenant_id=$1 and lifecycle='published'",[t.tenantId,new Date(now.getTime()-100*day)]);
   }
   // Planner statistics in the disposable database only.
   await pool.query("ANALYZE events; ANALYZE event_audience_criteria; ANALYZE organisers; ANALYZE event_lifecycle_history");
   expect((await pool.query("select count(*)::int n from events")).rows[0].n).toBe(12197);
   let candidateSearch:{query:string;params:unknown[]}|undefined;
   for(const t of tenantList)for(const pastOnly of [false,true]){
     const baseline=await list(t,pastOnly);expect(baseline.items).toHaveLength(20);
     const second=await list(t,pastOnly,undefined,baseline.pagination!.nextAfterId);
     const previous=await reader.listEvents({...input(t,pastOnly),page:{afterId:null,beforeId:second.items[0].id}});
     expect(previous.outcome).toBe("OK");if(previous.outcome!=="OK")throw Error("Ordinary previous page unavailable");
     expect(previous.items.map(x=>x.id)).toEqual(baseline.items.map(x=>x.id));expect(previous.pagination?.previousBeforeId).toBeUndefined();
     expect(previous.pagination?.nextAfterId).toBe(baseline.pagination!.nextAfterId);
     expect(baseline.items.every(item=>!ordered(t.tenantId,pastOnly).includes(item.id))).toBe(true);
     const wanted=ordered(t.tenantId,pastOnly),seen:string[]=[],sizes:number[]=[];
     let afterId:string|null=null;
     for(let page=0;page<3;page++){
       captured.length=0;
       const result=await list(t,pastOnly,"  CAFe\u0301  ",afterId);
       expect(result.pagination?.complete).toBe(true);sizes.push(result.items.length);
       expect(result.items.every(item=>item.tenantId===t.tenantId&&item.past===pastOnly&&!hiddenIds.includes(item.id))).toBe(true);
       seen.push(...result.items.map(item=>item.id));
       if(!candidateSearch&&!pastOnly&&page===0)candidateSearch=captured.find(q=>q.query.includes("strpos")&&q.query.includes("order by")&&q.params.includes(41));
       afterId=result.pagination?.nextAfterId??null;
     }
     expect(sizes).toEqual([20,20,5]);expect(afterId).toBeNull();expect(new Set(seen).size).toBe(45);expect(seen).toEqual(wanted);
           // Previous traverses the reverse seek, not an offset or cached rows.
      for(const [index,expectedPage] of [[40,wanted.slice(20,40)],[20,wanted.slice(0,20)]] as const){
        const backward=await reader.listEvents({...input(t,pastOnly,"café"),page:{afterId:null,beforeId:wanted[index],searchQuery:"café"}});
        expect(backward.outcome).toBe("OK");if(backward.outcome!=="OK")throw Error("Previous page was withheld");
        expect(backward.items.map(x=>x.id)).toEqual(expectedPage);
        expect(backward.pagination).toMatchObject({complete:true,nextAfterId:expectedPage.at(-1),...(index===40?{previousBeforeId:expectedPage[0]}:{})});
        if(index===20)expect(backward.pagination?.previousBeforeId).toBeUndefined();
      }
      const missing=await reader.listEvents(input(t,pastOnly,"different search",wanted[19]));
     expect(missing).toEqual({outcome:"DENIED",code:"NOT_FOUND"});
   }
   expect((await list(tenantList[0],false,"50%_")).items.map(item=>item.id)).toEqual([punctuation.get(tenantList[0].tenantId)]);
   expect((await list(tenantList[0],false,"exact completion marker")).items).toHaveLength(0);
   expect((await list(tenantList[0],true,"exact completion marker")).items.map(item=>item.id)).toEqual([boundary.get(tenantList[0].tenantId)]);
   expect((await list(tenantList[0],false,"Beta-only keyword")).items).toHaveLength(0);
   expect((await list(tenantList[1],false,"Beta-only keyword")).items.map(item=>item.id)).toEqual([foreignOnly]);
   expect(await reader.listEvents(input(tenantList[0],false,"café",ordered(tenantList[1].tenantId,false)[0]))).toEqual({outcome:"DENIED",code:"NOT_FOUND"});
       expect(await reader.listEvents({...input(tenantList[0],false,"café"),page:{afterId:null,beforeId:ordered(tenantList[1].tenantId,false)[0],searchQuery:"café"}})).toEqual({outcome:"DENIED",code:"NOT_FOUND"});
    expect(await reader.listEvents(input(tenantList[0],false,"café",hiddenIds[0]))).toEqual({outcome:"DENIED",code:"NOT_FOUND"});
   expect(candidateSearch).toBeDefined();
   const q=candidateSearch!;expect(q.query.indexOf("strpos")).toBeLessThan(q.query.lastIndexOf("limit"));
   const explain=async(query:{query:string;params:unknown[]})=>{
     const row=(await pool.query("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) "+query.query,query.params)).rows[0]["QUERY PLAN"][0];
     return {planningMs:row["Planning Time"],executionMs:row["Execution Time"],rows:row.Plan["Actual Rows"],nodes:planNodes(row.Plan),sharedHitBlocks:row.Plan["Shared Hit Blocks"]};
   };
   const searchPlan=await explain(q);expect(searchPlan.rows).toBe(41);
   captured.length=0;await list(tenantList[0],false);
   const ordinaryQuery=captured.find(q=>q.query.includes('from "events"')&&q.query.includes("order by")&&q.params.includes(41));
   expect(ordinaryQuery).toBeDefined();
   const ordinaryPlan=await explain(ordinaryQuery!);expect(ordinaryPlan.rows).toBe(41);
   captured.length=0;const absent=await list(tenantList[0],false,"unmatched fictional phrase");
   expect(absent.items).toHaveLength(0);const absentQuery=captured.find(q=>q.query.includes("strpos")&&q.params.includes(41));expect(absentQuery).toBeDefined();
   const absentPlan=await explain(absentQuery!);expect(absentPlan.rows).toBe(0);
   const samples={ordinary:[] as number[],search:[] as number[],absent:[] as number[]};
   for(let i=0;i<12;i++){
     for(const [name,term] of [["ordinary",undefined],["search","café"],["absent","unmatched fictional phrase"]] as const){
       const start=performance.now();await list(tenantList[0],false,term);samples[name].push(performance.now()-start);
       captured.length=0;
     }
   }
   writeFileSync(join("scripts",".event-discover-search-receipt-"+run+".json"),JSON.stringify({fixtures:12197,tenants:2,matchesPerTenantView:45,
     pages:[20,20,5],caseAndNfc:true,literalPunctuation:true,canonicalEligibility:true,searchPlan,ordinaryPlan,absentPlan,
     warmAppP95Ms:Object.fromEntries(Object.entries(samples).map(([key,value])=>[key,p95(value)])),samplesPerMode:12}),{flag:"wx"});
 }finally{await pool.end();}
},60000);
