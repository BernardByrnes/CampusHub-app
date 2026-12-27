import { describe, expect, it } from "vitest";
import { isLocalPublicationRetractionActor, localPublicationFixture } from "./local-publication-fixture";

const run = "0123456789abcdef";
const uri = "postgresql://campushub_publication_" + run + ":" + "a".repeat(64) + "@127.0.0.1:49123/campushub_publication_" + run + "_auth_test";
const plan = (tag: "alpha" | "beta", n: number) => ({
  tenantSlug: "publication-" + tag + "-" + run,
  tenantId: "00000000-0000-4000-8000-" + String(n).padStart(12,"0"),
  publisherId: "00000000-0000-4000-8000-" + String(n+1).padStart(12,"0"),
  publisherMembershipId: "00000000-0000-4000-8000-" + String(n+2).padStart(12,"0")
});
const env = {
  NODE_ENV:"development", CAMPUSHUB_LOCAL_PUBLICATION:"1", CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",
  CAMPUSHUB_AUTH_TEST_INTEGRATION:"1", CAMPUSHUB_AUTH_URL:"http://127.0.0.1:41234",
  DATABASE_URL:uri, CAMPUSHUB_AUTH_TEST_DATABASE_URL:uri,
  CAMPUSHUB_LOCAL_PUBLICATION_PLAN:JSON.stringify([plan("alpha",1),plan("beta",4)]),
  CAMPUSHUB_LOCAL_PUBLICATION_AUDIT_KEY:"b".repeat(64)
};

describe("disposable Publication fixture flag",()=>{
  it("returns exactly two fictional configured offices",()=>{
    const result = localPublicationFixture(env);
    expect(result?.plans.map(p=>p.officeLabel)).toEqual(["Fictional Alpha university communications","Fictional Beta university communications"]);
  });
  it("keeps ordinary and production workspaces unmodified",()=>{
    expect(localPublicationFixture({...env,NODE_ENV:"production"})).toBeNull();
    expect(localPublicationFixture({...env,CAMPUSHUB_LOCAL_PUBLICATION:"0"})).toBeNull();
    expect(localPublicationFixture({...env,CAMPUSHUB_LOCAL_SAVE:"1"})).toBeNull();
  });
  it("refuses a nonmatching disposable plan or overlapping actors",()=>{
    expect(localPublicationFixture({...env,CAMPUSHUB_LOCAL_PUBLICATION_PLAN:JSON.stringify([plan("alpha",1),plan("beta",1)])})).toBeNull();
    expect(localPublicationFixture({...env,CAMPUSHUB_AUTH_TEST_DATABASE_URL:"postgresql://example.invalid/test"})).toBeNull();
  });
});


describe("finite local ordinary report fixture",()=>{
  const studentPlan=(tag:"alpha"|"beta",n:number)=>({...plan(tag,n),studentId:"10000000-0000-4000-8000-"+String(n).padStart(12,"0"),studentMembershipId:"20000000-0000-4000-8000-"+String(n).padStart(12,"0")});
  const plans=[studentPlan("alpha",1),studentPlan("beta",4)];
  it("exposes report mode only with exact two additional fictional student plans",()=>{
    expect(localPublicationFixture(env)?.reportEnabled).toBe(false);
    expect(localPublicationFixture({...env,CAMPUSHUB_LOCAL_PUBLICATION_REPORT:"1"})).toBeNull();
    expect(localPublicationFixture({...env,CAMPUSHUB_LOCAL_PUBLICATION_PLAN:JSON.stringify(plans)})).toBeNull();
    expect(localPublicationFixture({...env,CAMPUSHUB_LOCAL_PUBLICATION_REPORT:"1",CAMPUSHUB_LOCAL_PUBLICATION_PLAN:JSON.stringify(plans)})?.reportEnabled).toBe(true);
  });
  it("refuses identical fictional student or publisher and student identities",()=>{
    expect(localPublicationFixture({...env,CAMPUSHUB_LOCAL_PUBLICATION_REPORT:"1",CAMPUSHUB_LOCAL_PUBLICATION_PLAN:JSON.stringify([plans[0],{...plans[1],studentId:plans[0].studentId}])})).toBeNull();
    expect(localPublicationFixture({...env,CAMPUSHUB_LOCAL_PUBLICATION_REPORT:"1",CAMPUSHUB_LOCAL_PUBLICATION_PLAN:JSON.stringify([{...plans[0],studentId:plans[0].publisherId},plans[1]])})).toBeNull();
  });
});

it("activates correction only under explicit exact local fixture marker",()=>{
  expect(localPublicationFixture(env)?.revisionEnabled).toBe(false);
  expect(localPublicationFixture({...env,CAMPUSHUB_LOCAL_PUBLICATION_CORRECTION:"1"})?.revisionEnabled).toBe(true);
  expect(localPublicationFixture({...env,NODE_ENV:"production",CAMPUSHUB_LOCAL_PUBLICATION_CORRECTION:"1"})).toBeNull();
});

it("retraction flag is separate and exact actor, environment and fixture only",()=>{
 const retractEnv={...env,CAMPUSHUB_LOCAL_PUBLICATION_CORRECTION:"1",CAMPUSHUB_LOCAL_PUBLICATION_RETRACTION:"1"};
 const actor={tenantId:plan("alpha",1).tenantId,membershipId:plan("alpha",1).publisherMembershipId,identitySubjectId:plan("alpha",1).publisherId};
 expect(isLocalPublicationRetractionActor(actor,retractEnv)).toBe(true);
 expect(isLocalPublicationRetractionActor(actor,env)).toBe(false);
 expect(isLocalPublicationRetractionActor({...actor,tenantId:plan("beta",4).tenantId},retractEnv)).toBe(false);
 expect(isLocalPublicationRetractionActor({...actor,identitySubjectId:plan("beta",4).publisherId},retractEnv)).toBe(false);
 for(const patch of [{NODE_ENV:"production"},{CAMPUSHUB_LOCAL_PUBLICATION_CORRECTION:"0"},{DATABASE_MIGRATION_URL:"different"},{CAMPUSHUB_LOCAL_PUBLICATION_REPORT:"1"}])
   expect(isLocalPublicationRetractionActor(actor,{...retractEnv,...patch})).toBe(false);
});
