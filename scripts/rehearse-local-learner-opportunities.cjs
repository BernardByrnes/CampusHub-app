// Run from the checkout root. Uses a fresh, network-bound-to-loopback, named
// disposable Docker PostgreSQL cluster, never a configured provider database.
async function rehearse() {
const { default: assert } = await import("node:assert/strict");
const { randomBytes, randomUUID, createHash } = await import("node:crypto");
const { join } = await import("node:path");
const { readFileSync } = await import("node:fs");
const { spawnSync } = await import("node:child_process");
const { Pool } = await import("pg");
const { drizzle } = await import("drizzle-orm/node-postgres");
const { migrate } = await import("drizzle-orm/node-postgres/migrator");
const { default: { seedFictionalLearnerOpportunities } } = await import("./local-learner-opportunity-fixture.cjs");

const IMAGE="sha256:e62fbf9d3e2b49816a32c400ed2dba83e3b361e6833e624024309c35d334b412";
const run=randomBytes(8).toString("hex"), name="campushub-learner-opportunity-qa-"+run;
const database="campushub_hosted_local_"+run+"_auth_test", role="campushub_hosted_student_"+run;
const ownerSecret=randomBytes(32).toString("hex"), roleSecret=randomBytes(32).toString("hex");
const docker=(args,env=process.env)=>spawnSync("docker",args,{env,encoding:"utf8",timeout:55000,maxBuffer:2*1024*1024});
function exec(args,env) {
  const result=docker(args,env);
  assert.equal(result.status,0,"isolated Docker "+args[0]+" did not complete");
  return result.stdout.trim();
}
const ownFormat='{{.Id}}|{{.Name}}|{{.Image}}|{{index .Config.Labels "campushub.qa"}}';
function recoverOwnId() {
  const r=docker(["container","inspect",name,"--format",ownFormat]);
  if (r.status!==0) return null;
  const [id,kind,image,label]=r.stdout.trim().split("|");
  assert(/^[a-f0-9]{64}$/.test(id) && kind==="/"+name && image===IMAGE && label===name,"unrecognized container; no cleanup");
  return id;
}
function stopOwn() {
  const id=recoverOwnId();
  if (id) exec(["stop","--time","6",id]);
  assert.equal(recoverOwnId(),null,"own container still present");
}
const shared=()=>{const r=docker(["container","inspect","campushub-postgres","--format","{{.Id}}|{{.State.Running}}|{{json .NetworkSettings.Ports}}"]);return r.status===0?r.stdout.trim():"absent";};
process.once("SIGTERM",()=>{stopOwn();process.exit(143);});
process.once("SIGINT",()=>{stopOwn();process.exit(130);});

let owner, before;
let phase="checking inputs";
const close=async()=>{try{if(owner)await owner.end();}finally{stopOwn();assert.equal(shared(),before,"shared DB changed while test was active");}};
  try {
    before=shared();
    assert.equal(exec(["image","inspect",IMAGE,"--format","{{.Id}}"]),IMAGE);
    assert.equal(recoverOwnId(),null);
    phase="starting owned disposable cluster";
    const id=exec(["run","--detach","--rm","--pull=never","--name",name,"--label","campushub.qa="+name,
      "--publish","127.0.0.1::5432","--tmpfs","/var/lib/postgresql/data:rw,size=671088640","--memory","900m","--cpus","1",
      "--env","POSTGRES_PASSWORD","--env","POSTGRES_DB="+database,IMAGE,
      "-c","log_statement=none","-c","log_parameter_max_length_on_error=0","-c","log_min_error_statement=panic"],
      {...process.env,POSTGRES_PASSWORD:ownerSecret});
    assert.equal(id,recoverOwnId());
    const bound=JSON.parse(exec(["container","inspect",id,"--format","{{json .NetworkSettings.Ports}}"]))["5432/tcp"];
    assert(bound.length===1 && bound[0].HostIp==="127.0.0.1" && /^\d+$/.test(bound[0].HostPort) && !["5432","55435"].includes(bound[0].HostPort));
    const mounts=JSON.parse(exec(["container","inspect",id,"--format","{{json .Mounts}}"]));
    assert(mounts.every(mount=>mount.Type==="tmpfs" && mount.Destination==="/var/lib/postgresql/data"));
    const url=(login,secret)=>"postgresql://"+login+":"+secret+"@127.0.0.1:"+bound[0].HostPort+"/"+database;
    owner=new Pool({connectionString:url("postgres",ownerSecret),max:1,connectionTimeoutMillis:1200,statement_timeout:12000});
    phase="qualifying exact empty PostgreSQL";
    let connected=false;
    for(let n=0;n<50;n++){
      try {
        const row=(await owner.query("select current_database() db,current_user login,inet_server_port() port")).rows[0];
        connected=row.db===database && row.login==="postgres" && row.port===5432;
        break;
      } catch { await new Promise(resolve=>setTimeout(resolve,400)); }
    }
    assert(connected);
    assert.equal((await owner.query("select count(*)::int count from pg_tables where schemaname='public'")).rows[0].count,0);
    phase="applying unchanged 32 migrations";
    const journal=JSON.parse(readFileSync("drizzle/meta/_journal.json","utf8")).entries;
    assert.equal(journal.length,32);
    await migrate(drizzle(owner),{migrationsFolder:"drizzle"});
    const hashes=journal.map(item=>createHash("sha256").update(readFileSync("drizzle/"+item.tag+".sql")).digest("hex"));
    assert.deepEqual((await owner.query("select hash from drizzle.__drizzle_migrations order by created_at")).rows.map(row=>row.hash),hashes);
    phase="seeding both fictional campuses";
    const tenants=["alpha","beta"].map(label=>({label,tenantId:randomUUID(),campusId:randomUUID(),membershipId:randomUUID(),subjectId:randomUUID()}));
    for(const {label,tenantId,campusId,membershipId,subjectId} of tenants){
      await owner.query("insert into tenants(id,slug,display_name,status,timezone) values($1,$2,$3,'active','Africa/Kampala')",
        [tenantId,"hosted-"+label+"-"+run,"Fictional Campus "+label]);
      await owner.query("insert into campuses(id,tenant_id,label,status) values($1,$2,$3,'active')",[campusId,tenantId,"Fictional "+label]);
      await owner.query(`insert into memberships(id,tenant_id,identity_subject_id,assurance_level,lifecycle,campus_id,campus_provenance)
        values ($1,$2,$3,'L1','verified',$4,'institution_verified')`,[membershipId,tenantId,subjectId,campusId]);
    }
    const client=await owner.connect();
    let fixture;
    try { fixture = await seedFictionalLearnerOpportunities(client,{run,tenants}); } finally { client.release(); }
    assert.equal(fixture.opportunities,52);
    assert.equal(fixture.criteria,4);
    assert.equal(fixture.vetting,48);
    phase="admitting the isolated non-owner read-only test login";
    await owner.query("create role "+role+" login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password '"+roleSecret+"'");
    const exactTenants=tenants.map(tenant=>"'"+tenant.tenantId+"'::uuid").join(",");
    for(const table of ["opportunities","opp_audience_criteria"]){
      await owner.query("alter table public."+table+" enable row level security");
      await owner.query("create policy fictional_opportunity_test_tenants on public."+table+" for select to "+role+" using (tenant_id in ("+exactTenants+"))");
    }
    await owner.query("grant select on public.memberships, public.opportunities, public.opp_audience_criteria to "+role);
    phase="running actual restricted repository and application checks";
    const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!name.startsWith("CAMPUSHUB_")&&!/^DATABASE_/.test(name)&&!/^PG(?:USER|HOST|PORT|DATABASE|PASSWORD|SERVICE)/.test(name)));
    const testUrl=url(role,roleSecret);
    const tests=spawnSync(process.execPath,[join("node_modules","vitest","vitest.mjs"),"run","--config","vitest.integration.mts","tests/integration/fictional-learner-opportunities.test.ts"],{
      env:{...env,DATABASE_URL:testUrl,CAMPUSHUB_OPPORTUNITY_REHEARSAL_RUN:run,CAMPUSHUB_OPPORTUNITY_REHEARSAL_FIXTURE:JSON.stringify(fixture)},
      encoding:"utf8",timeout:85000,maxBuffer:2*1024*1024,
    });
    // The test intentionally prints counts only, never an environment, query parameter, role secret or DSN.
    process.stdout.write(tests.stdout ?? "");process.stderr.write(tests.stderr ?? "");
    assert.equal(tests.status,0,"scoped repository assertions did not pass");
    console.log("LOCAL_OPPORTUNITY_DB_PASS",JSON.stringify({opportunities:52,criteria:4,restrictedVettingReads:false,vettingOwnerVerified:48,migrations:32}));
  } catch(error) {
    console.error("Local Opportunity rehearsal stopped during "+phase, error?.code ?? error?.name ?? "unknown");
    process.exitCode=1;
  } finally {
    try { await close(); console.log("Own disposable cluster stopped. Shared service unchanged."); }
    catch { process.exitCode=1; console.error("Local Opportunity cleanup needs inspection; no other service was stopped."); }
  }
}
void rehearse().catch(()=>{
  console.error("Local Opportunity rehearsal could not initialize.");
  process.exitCode=1;
});
