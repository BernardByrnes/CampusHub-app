import {expect,it,vi} from "vitest";
import {Pool} from "pg";
import {drizzle} from "drizzle-orm/node-postgres";
import {writeFileSync} from "node:fs";
import {join} from "node:path";
import * as schema from "@/server/db/schema";
import {DrizzleEventRepository} from "@/server/repositories/event-repository";
import {DrizzleMembershipRepository} from "@/server/repositories/membership-repository";
import {readActiveOpportunityCandidatePage,findOpportunityReadCandidate,resolveActiveOpportunityBoundary} from "@/server/repositories/opportunity-repository";
import {readActiveOpportunityCollection} from "@/application/opportunities/read-opportunity";
import {readStudentOpportunities,readOrdinaryOpportunityBoard} from "@/server/opportunities/read-student-opportunities";
import {ReadEventService} from "@/application/events/read-events";
import type {ResourceReadViewer} from "@/domain/authorization/resource-read-policy";
import type {ResolvedTenantReadFacts} from "@/domain/authorization/publication-read-contract";
import {parseOpportunityBoardFilter} from "@/domain/opportunities/opportunity-search";
vi.mock("@/server/db/client",()=>({db:{}}));

const run=process.env.CAMPUSHUB_DATASET_PERF_QA_RUN,url=process.env.CAMPUSHUB_DATASET_PERF_QA_URL,systemId=process.env.CAMPUSHUB_DATASET_PERF_QA_SYSTEM_ID;
const dbName="campushub_dataset_perf_"+run+"_auth_test";
function requireFixture(){
 if(!run||!/^[a-f0-9]{16}$/.test(run)||!url||!systemId||!/^\d+$/.test(systemId))throw Error("Owned isolated fixture required");
 const u=new URL(url);if(u.protocol!=="postgresql:"||u.hostname!=="127.0.0.1"||u.username!=="postgres"||u.pathname!=="/"+dbName||!u.port||["5432","55435"].includes(u.port)||u.search||u.hash)throw Error("Unexpected isolated fixture");
 return new Pool({connectionString:u.toString(),max:2,connectionTimeoutMillis:2500,statement_timeout:30000});
}
const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const day=86400000,hour=3600000;
type NodePlan={["Node Type"]:string;["Index Name"]?:string;["Actual Rows"]?:number;["Rows Removed by Filter"]?:number;["Actual Loops"]?:number;Plans?:NodePlan[]};
function nodes(n:NodePlan):readonly {node:string;index?:string;rows?:number;removed?:number;loops?:number}[]{return [{node:n["Node Type"],index:n["Index Name"],rows:n["Actual Rows"],removed:n["Rows Removed by Filter"],loops:n["Actual Loops"]},...(n.Plans??[]).flatMap(nodes)];}
function p95(s:number[]){return Number([...s].sort((a,b)=>a-b)[Math.ceil(s.length*.95)-1].toFixed(2));}

it("reviews actual existing dataset query plans at 20k resources per type per fictional tenant",async()=>{
 const pool=requireFixture();
 const now=new Date(),tenants=[0,1].map(n=>({n,tenantId:uuid(n*20+1),campusId:uuid(n*20+2),otherCampus:uuid(n*20+3),memberId:uuid(n*20+4),subjectId:uuid(n*20+5),orgId:uuid(n*20+6)}));
 const queries:{query:string;params:unknown[]}[]=[];
 const db=drizzle({client:pool,schema,logger:{logQuery(query,params){queries.push({query,params});}}}),memberships=new DrizzleMembershipRepository(db);
 const eventReader=new ReadEventService({events:new DrizzleEventRepository(db),memberships});
 const oppDeps={readPage:(tenantId:string,limit:number,after?:Parameters<typeof readActiveOpportunityCandidatePage>[3],filter?:Parameters<typeof readActiveOpportunityCandidatePage>[4])=>readActiveOpportunityCandidatePage(db,tenantId,limit,after,filter),
 findCandidate:(tenantId:string,id:string)=>findOpportunityReadCandidate(db,tenantId,id),resolveBoundary:(tenantId:string,id:string,version:number)=>resolveActiveOpportunityBoundary(db,tenantId,id,version),
 findMembershipAudienceFacts:(tenantId:string,memberId:string)=>memberships.findMembershipAudienceFactsByIdForTenant(tenantId,memberId)};
 function scope(t:typeof tenants[number]){
   const viewer:ResourceReadViewer={kind:"membership",context:{tenantId:t.tenantId,tenantStatus:"active",membershipId:t.memberId,identitySubjectId:t.subjectId,assuranceLevel:"L1",membershipStatus:"verified"}};
   const tenantFacts:ResolvedTenantReadFacts={tenantId:t.tenantId,tenantStatus:"active",publicSurfacePermitted:true,onLeaveReadEnabled:false,alumniPublicReadEnabled:false};
   return {tenantId:t.tenantId,viewer,tenantFacts};
 }
 const wantEvents=new Map<string,string[]>(),wantOpps=new Map<string,string[]>();
 try{
   const ident=(await pool.query("select current_database() db,current_user role,session_user login,(select system_identifier::text from pg_control_system()) sys")).rows[0];
   expect(ident).toEqual({db:dbName,role:"postgres",login:"postgres",sys:systemId});
   expect((await pool.query("select count(*)::int n from tenants")).rows[0].n).toBe(0);
   expect((await pool.query("select count(*)::int n from drizzle.__drizzle_migrations")).rows[0].n).toBe(32);
   for(const t of tenants){
     await pool.query("insert into tenants(id,slug,display_name,status,timezone) values($1,$2,'Fictional university','active','Africa/Kampala')",[t.tenantId,"perf-"+run+"-"+t.n]);
     await pool.query("insert into campuses(id,tenant_id,label,status) values($1,$2,'Fictional main','active'),($3,$2,'Fictional other','active')",[t.campusId,t.tenantId,t.otherCampus]);
     await pool.query("insert into memberships(id,tenant_id,identity_subject_id,assurance_level,lifecycle,campus_id,campus_provenance) values($1,$2,$3,'L1','verified',$4,'institution_verified')",[t.memberId,t.tenantId,t.subjectId,t.campusId]);
     await pool.query("insert into organisers(id,tenant_id,name) values($1,$2,'Fictional rare café club')",[t.orgId,t.tenantId]);
     // 16k future ordinary and 4k past events; 10% valid targeted audience, half ineligible.
     for(const [num,direction] of [[16000,1],[4000,-1]] as const){
       await pool.query(`insert into events(tenant_id,title,description,venue,starts_at,ends_at,campus_id,visibility,audience_mode,lifecycle,version)
         select $1,'Fictional ordinary event '||g,'Fictional description','Fictional venue',$3::timestamptz+g*$4::int*interval '1 minute',
         $3::timestamptz+g*$4::int*interval '1 minute'+interval '1 hour',$2,'MEMBERS',
         (case when g%10=0 then 'targeted' else 'entire_tenant' end)::publication_audience_mode,'published',2 from generate_series(1,$5) g`,
         [t.tenantId,t.campusId,new Date(now.getTime()+direction*3*hour),direction,num]);
     }
     // 45 later matching events, with all three supported searchable fields represented.
     const eids:string[]=[],oids:string[]=[];
     for(let i=0;i<45;i++){
       const id=uuid(1000+t.n*1000+i),start=new Date(now.getTime()+30*day+Math.floor(i/4)*hour);
       await pool.query("insert into events(id,tenant_id,title,description,venue,starts_at,ends_at,campus_id,organiser_id,visibility,audience_mode,lifecycle,version) values($1,$2,$3,'Fictional detail',$4,$5,$6,$7,$8,'MEMBERS','entire_tenant','published',2)",
         [id,t.tenantId,i%3===0?"Fictional rare Café event":"Fictional event",i%3===1?"Fictional rare Cafe\u0301 hall":"Venue",start,new Date(start.getTime()+hour),t.campusId,i%3===2?t.orgId:null]);
       eids.push(id);
     }
     wantEvents.set(t.tenantId,eids);
     // Mixed lifecycle candidates before and across ordinary first-page boundary; exact ties.
     for(let i=0;i<12;i++){
       const id=uuid(8000+t.n*1000+i),oldStart=new Date(now.getTime()+hour),start=new Date(now.getTime()+3*hour+(i+2)*3*60000);
       const end=new Date(start.getTime()+hour);
       await pool.query("insert into events(id,tenant_id,title,description,venue,starts_at,ends_at,campus_id,visibility,audience_mode,lifecycle,version) values($1,$2,'Fictional postponed event','Fictional details','Venue',$3,$4,$5,'MEMBERS','entire_tenant','postponed',3)",[id,t.tenantId,start,end,t.campusId]);
       await pool.query("insert into event_lifecycle_history(tenant_id,event_id,sequence,event_version,from_lifecycle,to_lifecycle,starts_at,ends_at,postponed_from_starts_at,reason,occurred_at) values($1,$2,1,2,'draft','published',$3,$4,null,null,$5),($1,$2,2,3,'published','postponed',$6,$7,$3,'Fictional reschedule',$5)",[t.tenantId,id,oldStart,new Date(oldStart.getTime()+hour),new Date(now.getTime()-100*day),start,end]);
     }
     await pool.query("insert into event_lifecycle_history(tenant_id,event_id,sequence,event_version,from_lifecycle,to_lifecycle,starts_at,ends_at,occurred_at) select tenant_id,id,1,2,'draft','published',starts_at,ends_at,$2 from events where tenant_id=$1 and lifecycle='published'",[t.tenantId,new Date(now.getTime()-100*day)]);
     await pool.query("insert into event_audience_criteria(tenant_id,event_id,dimension,provenance_policy,campus_id) select tenant_id,id,'campus','authoritative_only',case when substring(title from '[0-9]+$')::int%20=0 then $2::uuid else $3::uuid end from events where tenant_id=$1 and audience_mode='targeted'",[t.tenantId,t.campusId,t.otherCampus]);
     // 15k currently open and 5k historical opportunities; normal type/target variance.
     for(const [num,direction] of [[15000,1],[5000,-1]] as const){
       await pool.query(`insert into opportunities(tenant_id,type,title,description,provider_name,eligibility,deadline,application_method,application_url,visibility,audience_mode,lifecycle,publish_at,version)
         select $1,(case when g%2=0 then 'internship' else 'scholarship' end)::opportunity_type,'Fictional ordinary opportunity '||g,'Fictional description','Fictional provider','Fictional eligibility',
         $2::timestamptz+g*$3::int*interval '1 minute','Test only','https://example.invalid/dataset-review','MEMBERS',(case when g%10=0 then 'targeted' else 'entire_tenant' end)::publication_audience_mode,
         $4::opportunity_lifecycle,$5,2 from generate_series(1,$6) g`,[t.tenantId,new Date(now.getTime()+direction*3*hour),direction,direction===1?"published":"expired",new Date(now.getTime()-100*day),num]);
     }
     for(let i=0;i<45;i++){
       const id=uuid(4000+t.n*1000+i),deadline=new Date(now.getTime()+30*day+Math.floor(i/4)*hour);
       await pool.query("insert into opportunities(id,tenant_id,type,title,description,provider_name,eligibility,deadline,application_method,application_url,visibility,audience_mode,lifecycle,publish_at,version) values($1,$2,'graduate_role',$3,'Fictional detail',$4,'Fictional eligibility',$5,'Test only','https://example.invalid/dataset-review','MEMBERS','entire_tenant','published',$6,2)",
         [id,t.tenantId,i%2===0?"Fictional rare Café role":"Fictional role",i%2===1?"Fictional rare Cafe\u0301 provider":"Fictional provider",deadline,new Date(now.getTime()-100*day)]);
       oids.push(id);
     }
     wantOpps.set(t.tenantId,oids);
     await pool.query("insert into opp_audience_criteria(tenant_id,opportunity_id,dimension,provenance_policy,campus_id) select tenant_id,id,'campus','authoritative_only',case when substring(title from '[0-9]+$')::int%20=0 then $2::uuid else $3::uuid end from opportunities where tenant_id=$1 and audience_mode='targeted'",[t.tenantId,t.campusId,t.otherCampus]);
   }
   await pool.query("ANALYZE events; ANALYZE event_lifecycle_history; ANALYZE event_audience_criteria; ANALYZE organisers; ANALYZE opportunities; ANALYZE opp_audience_criteria");
   const counts=(await pool.query("select (select count(*)::int from events) as event_rows,(select count(*)::int from opportunities) as opp_rows,(select count(*)::int from event_audience_criteria) as event_criteria,(select count(*)::int from opp_audience_criteria) as opp_criteria")).rows[0];
   expect(counts.event_rows).toBe(40114);expect(counts.opp_rows).toBe(40090);
   async function ev(t:typeof tenants[number],q:string|undefined,afterId:string|null=null){
     const r=await eventReader.listEvents({...scope(t),now,surface:"discover",page:{afterId,...(q?{searchQuery:q}:{})}});
     if(r.outcome!=="OK")throw Error("Unexpected Event read denial");return r;
   }
   async function opp(t:typeof tenants[number],q:string|undefined,afterId:string|null=null,legacy=false){
     const term=q?parseOpportunityBoardFilter(q==="rare café"?"graduate_role":null,q):undefined;
     if(term===null)throw Error("Fixture filter invalid");
     const r=await readActiveOpportunityCollection({...scope(t),...(legacy?{}:{page:{afterId,...(term?{filter:term}:{})}})},oppDeps);
     if(r.outcome!=="FOUND")throw Error("Unexpected Opportunity read denial");return r;
   }
   async function home(t:typeof tenants[number]){
     const {viewer,tenantFacts}=scope(t);
     const tenantSlug="perf-"+run+"-"+t.n;
     // Simulate the resolved session only. The ordinary server adapter,
     // canonical Opportunity authorization and actual repository all run.
     const result=await readStudentOpportunities({expectedTenantSlug:tenantSlug},{
       resolveContext:async()=>({status:"READY",tenantSlug,request:{
         context:viewer.context,tenantFacts,tenantDisplayName:"Fictional university",tenantTimezone:"Africa/Kampala",
       }}),
       createReaders:async()=>({
         collection:input=>readActiveOpportunityCollection(input,oppDeps),
         detail:async()=>{throw Error("Home must not load Opportunity details");},
       }),
     });
     if(result.status!=="COLLECTION")throw Error("Unexpected ordinary Home read denial");
     return result;
   }

   const firstHomeCards:string[]=[];
   for(const t of tenants){
     const legacy=await opp(t,undefined,null,true),paged=await opp(t,undefined);
     const ordinaryHome=await home(t);
     expect(ordinaryHome.opportunities).toEqual(paged.opportunities);
     expect(ordinaryHome.opportunities).toEqual(legacy.opportunities.slice(0,20));
     expect(ordinaryHome.opportunities[0]).toMatchObject({title:"Fictional ordinary opportunity 1",state:"active"});
     expect(ordinaryHome.complete).toBe(false);
     expect(ordinaryHome).not.toHaveProperty("pagination");
     expect(ordinaryHome).not.toHaveProperty("hostedReadOnly");
     firstHomeCards.push(ordinaryHome.opportunities[0].id);

     // Independent exact ordinary oracle for known one-dimension fixture (not production SQL).
     const oracle=(await pool.query("select e.id from events e where e.tenant_id=$1 and e.lifecycle in ('published','postponed') and e.ends_at>$2 and (e.audience_mode='entire_tenant' or exists(select 1 from event_audience_criteria a where a.tenant_id=e.tenant_id and a.event_id=e.id and a.campus_id=$3)) order by e.starts_at,e.id limit 40",[t.tenantId,now,t.campusId])).rows.map(row=>row.id);
     const first=await ev(t,undefined),second=await ev(t,undefined,first.pagination?.nextAfterId??null);
     expect([...first.items,...second.items].map(item=>item.id)).toEqual(oracle);expect([...first.items,...second.items].some(item=>item.lifecycle==="postponed")).toBe(true);
     for(const kind of ["events","opps"] as const){
       const ids:string[]=[],sizes:number[]=[];let anchor:string|null=null;
       for(let i=0;i<3;i++){
         if(kind==="events"){
           const result=await ev(t,"rare café",anchor);ids.push(...result.items.map(x=>x.id));sizes.push(result.items.length);anchor=result.pagination?.nextAfterId??null;expect(result.pagination?.complete).toBe(true);
         }else{
           const result=await opp(t,"rare café",anchor);ids.push(...result.opportunities.map(x=>x.id));sizes.push(result.opportunities.length);anchor=result.nextAfterId??null;expect(result.complete).toBe(true);
         }
       }
       expect(sizes).toEqual([20,20,5]);expect(ids).toEqual((kind==="events"?wantEvents:wantOpps).get(t.tenantId));expect(anchor).toBeNull();
     }
   }
   expect(new Set(firstHomeCards).size).toBe(2);
   const t=tenants[0],plans:Record<string,unknown>={},samples:Record<string,number[]>={},statements:Record<string,number>={},returned:Record<string,number>={};
   const modes=["event-ordinary","event-search","event-none","opp-ordinary","opp-search","opp-none","opp-legacy","opp-home"] as const;
   async function invoke(mode:typeof modes[number]){
     if(mode==="event-ordinary")return (await ev(t,undefined)).items.length;
     if(mode==="event-search")return (await ev(t,"rare café")).items.length;
     if(mode==="event-none")return (await ev(t,"absent fictional phrase")).items.length;
     if(mode==="opp-ordinary")return (await opp(t,undefined)).opportunities.length;
     if(mode==="opp-search")return (await opp(t,"rare café")).opportunities.length;
     if(mode==="opp-none")return (await opp(t,"absent fictional phrase")).opportunities.length;
     if(mode==="opp-home")return (await home(t)).opportunities.length;
     return (await opp(t,undefined,null,true)).opportunities.length;
   }
   for(const mode of modes){
     queries.length=0;returned[mode]=await invoke(mode);statements[mode]=queries.length;samples[mode]=[];
     if(mode.endsWith("none"))expect(returned[mode]).toBe(0);else if(mode==="opp-legacy")expect(returned[mode]).toBeGreaterThan(20);else expect(returned[mode]).toBe(20);
     if(mode==="opp-legacy")continue;
     const stmt=queries.find(x=>x.query.includes(mode.startsWith("event")?'from "events"':'from "opportunities"')&&x.query.includes("limit")&&x.params.includes(41));
     expect(stmt).toBeDefined();
     const plan=(await pool.query("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) "+stmt!.query,stmt!.params)).rows[0]["QUERY PLAN"][0];
     plans[mode]={timeMs:plan["Execution Time"],planningMs:plan["Planning Time"],rows:plan.Plan["Actual Rows"],sharedHitBlocks:plan.Plan["Shared Hit Blocks"],nodes:nodes(plan.Plan)};
   }
   expect(statements["opp-home"]).toBe(statements["opp-ordinary"]);
   expect(statements["opp-home"]).toBeLessThan(statements["opp-legacy"]);
   const samplesPerMode=12;
   for(let i=0;i<samplesPerMode;i++)for(const mode of i%2===0?modes:[...modes].reverse()){
     const begin=performance.now();await invoke(mode);samples[mode].push(performance.now()-begin);queries.length=0;
   }
   const boardReceipts:Record<string,unknown>[]=[];
   async function board(t:typeof tenants[number],keyword:string,type:unknown="graduate_role",afterId:string|null=null,beforeId:string|null=null){
     const {viewer,tenantFacts}=scope(t),tenantSlug="perf-"+run+"-"+t.n;
     queries.length=0;
     const result=await readOrdinaryOpportunityBoard({expectedTenantSlug:tenantSlug,page:{type,keyword,afterId,beforeId}},{
       resolveContext:async()=>({status:"READY",tenantSlug,request:{context:viewer.context,tenantFacts,tenantDisplayName:"Fictional university",tenantTimezone:"Africa/Kampala"}}),
       createReaders:async()=>({collection:input=>readActiveOpportunityCollection(input,oppDeps),detail:async()=>{throw Error("No detail expected");}}),
     });
     return {result,sql:[...queries]};
   }
   for(const t of tenants){
     const ids=wantOpps.get(t.tenantId)!,base=6000+t.n*1000,deadline=new Date(now.getTime()+30*day);
     for(const [offset,type,title,due,lifecycle,mode,publish] of [
       [0,"graduate_role","Fictional rare Caf\u00e9 wrong campus",deadline,"published","targeted",new Date(now.getTime()-day)],
       [1,"graduate_role","Fictional rare Caf\u00e9 expired",new Date(now.getTime()-hour),"expired","entire_tenant",new Date(now.getTime()-day)],
       [2,"graduate_role","Fictional rare Caf\u00e9 tomorrow",deadline,"published","entire_tenant",new Date(now.getTime()+day)],
       [3,"scholarship","Fictional rare Caf\u00e9 different type",deadline,"published","entire_tenant",new Date(now.getTime()-day)],
       [4,"graduate_role","Fictional literal 50%_ bursary",deadline,"published","entire_tenant",new Date(now.getTime()-day)],
       [5,"graduate_role","Fictional literal 50XY bursary",deadline,"published","entire_tenant",new Date(now.getTime()-day)],
       [6,"graduate_role","Fictional campusonly"+t.n,deadline,"published","entire_tenant",new Date(now.getTime()-day)],
     ] as const){
       await pool.query("insert into opportunities(id,tenant_id,type,title,description,provider_name,eligibility,deadline,application_method,application_url,visibility,audience_mode,lifecycle,publish_at,version) values($1,$2,$3,$4,'Fictional detail','Fictional provider','Fictional eligibility',$5,'Test only','https://example.invalid/local','MEMBERS',$6,$7,$8,2)",[uuid(base+offset),t.tenantId,type,title,due,mode,lifecycle,publish]);
     }
     await pool.query("insert into opp_audience_criteria(tenant_id,opportunity_id,dimension,provenance_policy,campus_id) values($1,$2,'campus','authoritative_only',$3)",[t.tenantId,uuid(base),t.otherCampus]);
     async function checked(keyword:string,afterId:string|null=null,beforeId:string|null=null){
       const {result,sql}=await board(t,keyword,"graduate_role",afterId,beforeId);
       if(result.status!=="COLLECTION"||!result.pagination)throw Error("Ordinary board unavailable");
       const candidate=sql.find(x=>x.query.includes('from "opportunities"')&&x.query.includes("limit")&&x.params.includes(41));
       expect(candidate).toBeDefined();expect(candidate!.query).toContain("strpos");
       expect(candidate!.query.indexOf("strpos")).toBeLessThan(candidate!.query.indexOf("limit"));
       expect(candidate!.query).not.toContain("rare");expect(candidate!.params).toContain("rare");expect(candidate!.params).toContain("caf\u00e9");
       expect(sql.length).toBeLessThanOrEqual(afterId||beforeId?5:2);
       return {ids:result.opportunities.map(x=>x.id),page:result.pagination,queries:sql.length};
     }
     const first=await checked("rArE cafe\u0301"),second=await checked("rare caf\u00e9",ids[19]),third=await checked("rare caf\u00e9",ids[39]);
     const reverse2=await checked("rare caf\u00e9",null,ids[40]),reverse1=await checked("rare caf\u00e9",null,ids[20]);
     expect([first.ids,second.ids,third.ids,reverse2.ids,reverse1.ids]).toEqual([ids.slice(0,20),ids.slice(20,40),ids.slice(40),ids.slice(20,40),ids.slice(0,20)]);
     expect([first.page.previousBeforeId,second.page.previousBeforeId,third.page.nextAfterId,reverse2.page.previousBeforeId,reverse1.page.previousBeforeId]).toEqual([null,ids[20],null,ids[20],null]);
     expect(reverse1.page.nextAfterId).toBe(ids[19]);
     expect((await board(t,"50%_")).result).toMatchObject({status:"COLLECTION",opportunities:[{id:uuid(base+4)}]});
     expect((await board(t,"campusonly"+(1-t.n))).result).toMatchObject({status:"COLLECTION",opportunities:[]});
     expect((await board(t,"rare caf\u00e9","scholarship")).result).toMatchObject({status:"COLLECTION",opportunities:[{id:uuid(base+3)}]});
     expect((await board(t,"absent fictional phrase")).result).toMatchObject({status:"COLLECTION",opportunities:[]});
     expect((await board(t,"rare caf\u00e9","graduate_role",wantOpps.get(tenants[1-t.n].tenantId)![19])).result).toMatchObject({status:"INVALID_PAGE"});
     expect((await board(t,"rare caf\u00e9","graduate_role",uuid(base))).result).toMatchObject({status:"INVALID_PAGE"});
     const invalid=await board(t,"rare caf\u00e9","invalid");expect(invalid.result).toMatchObject({status:"INVALID_PAGE"});expect(invalid.sql).toHaveLength(0);
     const reset=await board(t,"",null);expect(reset.result).toMatchObject({status:"COLLECTION",opportunities:Array.from({length:20},()=>expect.objectContaining({state:"active"})),pagination:{previousBeforeId:null}});expect(reset.sql.length).toBeLessThanOrEqual(2);
     boardReceipts.push({pages:[first.ids.length,second.ids.length,third.ids.length,reverse2.ids.length,reverse1.ids.length],queries:[first.queries,second.queries,third.queries,reverse2.queries,reverse1.queries],unicode:true,correctType:true,literal:true,invalidZeroQueries:true,tenantAndAudienceDenied:true,expiredAndFutureExcluded:true});
   }
   writeFileSync(join("scripts",".dataset-perf-review-receipt-"+run+".json"),JSON.stringify({eventRows:counts.event_rows,opportunityRows:counts.opp_rows,eventCriteria:counts.event_criteria,oppCriteria:counts.opp_criteria,
     twoTenantExactPages:[20,20,5],twoTenantHomeCardParity:true,ordinaryBoard:boardReceipts,ordinaryExtraRows:14,plans,statements,returned,warmAppP95Ms:Object.fromEntries(modes.map(m=>[m,p95(samples[m])])),samplesPerMode,
     warmHomeSamplesMs:{"opp-legacy":samples["opp-legacy"],"opp-home":samples["opp-home"]},
   }),{flag:"wx"});
 }finally{await pool.end();}
},75000);
