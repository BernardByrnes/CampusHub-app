// Local-only backend rehearsal. Uses an owned disposable PG16 cluster.
// No provider credentials, application runtime role changes, network pull or hosting.
async function rehearse(){
 const {default:assert}=await import("node:assert/strict");
 const {randomBytes,createHash}=await import("node:crypto");
 const {readFileSync,existsSync,unlinkSync}=await import("node:fs");
 const {join}=await import("node:path");
 const {spawnSync}=await import("node:child_process");
 const {Pool}=await import("pg");
 const {drizzle}=await import("drizzle-orm/node-postgres");
 const {migrate}=await import("drizzle-orm/node-postgres/migrator");
 const image="sha256:e62fbf9d3e2b49816a32c400ed2dba83e3b361e6833e624024309c35d334b412";
 const run=randomBytes(8).toString("hex"),name="campushub-dataset-perf-qa-"+run,dbName="campushub_dataset_perf_"+run+"_auth_test";
 const ownerSecret=randomBytes(32).toString("hex");
 const receipt=join("scripts",".dataset-perf-review-receipt-"+run+".json");assert(!existsSync(receipt));
 const docker=(args,env=process.env)=>spawnSync("docker",args,{env,encoding:"utf8",timeout:55000,maxBuffer:2*1024*1024});
 function exec(args,env){const x=docker(args,env);assert.equal(x.status,0,"Docker "+args[0]+" did not complete");return x.stdout.trim();}
 function shared(){const x=docker(["container","inspect","campushub-postgres","--format","{{.Id}}|{{.State.Running}}|{{json .NetworkSettings.Ports}}"]);return x.status===0?x.stdout.trim():"absent";}
 function recoverOwn(){
   const x=docker(["container","inspect",name,"--format",'{{.Id}}|{{.Name}}|{{.Image}}|{{index .Config.Labels "campushub.qa"}}']);
   if(x.status!==0)return null;
   const [id,kind,identity,label]=x.stdout.trim().split("|");
   assert(/^[a-f0-9]{64}$/.test(id)&&kind==="/"+name&&identity===image&&label===name,"unrecognized fixture; do not stop");
   return id;
 }
 let owner,before,phase="checking input";
 function stopOwn(){const id=recoverOwn();if(id)exec(["stop","--time","6",id]);assert.equal(recoverOwn(),null);}
 process.once("SIGTERM",()=>{stopOwn();process.exit(143);});
 process.once("SIGINT",()=>{stopOwn();process.exit(130);});
 try{
   before=shared();assert.equal(exec(["image","inspect",image,"--format","{{.Id}}"]),image);
   assert.equal(recoverOwn(),null);
   phase="starting owned isolated PostgreSQL";
   const id=exec(["run","--detach","--rm","--pull=never","--name",name,"--label","campushub.qa="+name,
     "--publish","127.0.0.1::5432","--tmpfs","/var/lib/postgresql/data:rw,size=805306368","--memory","1000m","--cpus","1",
     "--env","POSTGRES_PASSWORD","--env","POSTGRES_DB="+dbName,image,
     "-c","log_statement=none","-c","log_parameter_max_length_on_error=0","-c","log_min_error_statement=panic"],
     {...process.env,POSTGRES_PASSWORD:ownerSecret});
   assert.equal(id,recoverOwn());
   const bound=JSON.parse(exec(["container","inspect",id,"--format","{{json .NetworkSettings.Ports}}"]))["5432/tcp"];
   assert(bound.length===1&&bound[0].HostIp==="127.0.0.1"&&/^\d+$/.test(bound[0].HostPort)&&!["5432","55435"].includes(bound[0].HostPort));
   assert(JSON.parse(exec(["container","inspect",id,"--format","{{json .Mounts}}"])).every(x=>x.Type==="tmpfs"&&x.Destination==="/var/lib/postgresql/data"));
   assert.equal(shared(),before);
   const url=new URL("postgresql://postgres@127.0.0.1:"+bound[0].HostPort+"/"+dbName);url.password=ownerSecret;
   owner=new Pool({connectionString:url.toString(),max:1,connectionTimeoutMillis:1500,statement_timeout:30000});
   phase="qualifying fresh PG16";
   let identity;
   for(let i=0;i<60;i++){try{identity=(await owner.query("select current_database() db,current_user login,inet_server_port() port,current_setting('server_version_num') ver,(select system_identifier::text from pg_control_system()) system_id")).rows[0];break;}catch{await new Promise(r=>setTimeout(r,400));}}
   assert(identity&&identity.db===dbName&&identity.login==="postgres"&&identity.port===5432&&Number(identity.ver)>=160004&&Number(identity.ver)<170000&&/^\d+$/.test(identity.system_id));
   assert.equal((await owner.query("select count(*)::int count from pg_tables where schemaname='public'")).rows[0].count,0);
   phase="applying unchanged reviewed migrations";
   const journal=JSON.parse(readFileSync("drizzle/meta/_journal.json","utf8")).entries;
   assert.equal(journal.length,32);
   await migrate(drizzle(owner),{migrationsFolder:"drizzle"});
   const hashes=journal.map(x=>createHash("sha256").update(readFileSync("drizzle/"+x.tag+".sql")).digest("hex"));
   assert.deepEqual((await owner.query("select hash from drizzle.__drizzle_migrations order by created_at")).rows.map(x=>x.hash),hashes);
   await owner.end();owner=null;
   phase="actual repository checks and query plan measurements";
   const env=Object.fromEntries(Object.entries(process.env).filter(([n])=>!n.startsWith("CAMPUSHUB_")&&!/^DATABASE_/.test(n)&&!/^PG(?:USER|HOST|PORT|DATABASE|PASSWORD|SERVICE)/.test(n)));
   const tests=spawnSync(process.execPath,[join("node_modules","vitest","vitest.mjs"),"run","--config","vitest.integration.mts","tests/integration/fictional-dataset-perf-review.test.ts"],{
     env:{...env,CAMPUSHUB_DATASET_PERF_QA_URL:url.toString(),CAMPUSHUB_DATASET_PERF_QA_RUN:run,CAMPUSHUB_DATASET_PERF_QA_SYSTEM_ID:identity.system_id},
     encoding:"utf8",timeout:85000,maxBuffer:2*1024*1024
   });
   process.stdout.write(tests.stdout??"");process.stderr.write(tests.stderr??"");assert.equal(tests.status,0,"isolated tests did not pass");
   const report=JSON.parse(readFileSync(receipt,"utf8"));assert.equal(report.eventRows,40114);assert.equal(report.opportunityRows,40090);
   console.log("DATASET_PERF_PLAN_RECEIPT",JSON.stringify(report));
   console.log("DATASET_PERF_DB_PASS",JSON.stringify({migrations:32,pgVersion:identity.ver,isolated:true,roleChanges:false,sharedUnchanged:shared()===before}));
 }catch(e){console.error("Local dataset performance rehearsal stopped during "+phase,e?.code??e?.name??"unknown");process.exitCode=1;}
 finally{
   try{if(owner)await owner.end();}finally{try{stopOwn();assert.equal(shared(),before);if(existsSync(receipt))unlinkSync(receipt);console.log("Owned temporary cluster stopped; shared service unchanged.");}catch{process.exitCode=1;console.error("Own cleanup requires inspection; no other service was stopped.");}}
 }
}
void rehearse().catch(()=>{console.error("Isolated dataset performance rehearsal could not initialize.");process.exitCode=1;});
