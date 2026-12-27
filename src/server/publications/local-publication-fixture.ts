import "server-only";
import { isUuid } from "@/domain/identifiers/uuid";
import {localGovernanceConfigured,localGovernanceFixture} from "@/server/governance/local-governance-fixture";

type Plan = Readonly<{
  tenantSlug: string;
  tenantId: string;
  publisherId: string;
  publisherMembershipId: string;
  studentId?: string;
  studentMembershipId?: string;
}>;

function isPlan(value: unknown, reportEnabled: boolean): value is Plan {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== (reportEnabled ? 6 : 4)) return false;
  const row = value as Record<string, unknown>;
  return typeof row.tenantSlug === "string" && isUuid(row.tenantId) &&
    isUuid(row.publisherId) && isUuid(row.publisherMembershipId) &&
    (reportEnabled ? isUuid(row.studentId) && isUuid(row.studentMembershipId) : row.studentId === undefined && row.studentMembershipId === undefined);
}

/** Only the authorized, disposable two-university integration exercise. */
export function localPublicationFixture(env: Readonly<Record<string, string | undefined>> = process.env) {
  if(localGovernanceConfigured(env)){
    const g=localGovernanceFixture(env);if(!g)return null;
    const plans:Array<Plan&{officeLabel:string}>=g.plans.map(p=>({tenantSlug:p.tenantSlug,tenantId:p.tenantId,publisherId:p.delegateSubjectId,publisherMembershipId:p.delegateMembershipId,officeLabel:"Fictional "+(p.tenantSlug.includes("-alpha-")?"Alpha":"Beta")+" university communications"}));
    return {plans:[plans[0],plans[1]] as const,reportEnabled:false,revisionEnabled:false,retractionEnabled:false,auditKey:g.auditKey};
  }
  if (env.NODE_ENV !== "development" || env.CAMPUSHUB_LOCAL_PUBLICATION !== "1" ||
      env.CAMPUSHUB_AUTH_ENGINEERING_MODE !== "true" || env.CAMPUSHUB_AUTH_TEST_INTEGRATION !== "1" ||
      ["CAMPUSHUB_LOCAL_SAVE","CAMPUSHUB_LOCAL_SPONSOR","CAMPUSHUB_LOCAL_MFA","CAMPUSHUB_LOCAL_L1_JOIN"]
        .some(key => env[key] === "1") ||
      !env.DATABASE_URL || env.DATABASE_URL !== env.CAMPUSHUB_AUTH_TEST_DATABASE_URL ||
      !env.CAMPUSHUB_AUTH_URL || !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL) ||
      !/^[a-f0-9]{64}$/.test(env.CAMPUSHUB_LOCAL_PUBLICATION_AUDIT_KEY ?? "")) return null;
  try {
    const database = new URL(env.DATABASE_URL), origin = new URL(env.CAMPUSHUB_AUTH_URL);
    const run = /^\/campushub_publication_([a-f0-9]{16})_auth_test$/.exec(database.pathname)?.[1];
    if (!run || database.protocol !== "postgresql:" || database.hostname !== "127.0.0.1" ||
        Number(database.port) < 1024 || ["5432","55435",origin.port].includes(database.port) ||
        database.username !== "campushub_publication_" + run ||
        !/^[a-f0-9]{64}$/.test(database.password) || database.search || database.hash) return null;
    const reportEnabled = env.CAMPUSHUB_LOCAL_PUBLICATION_REPORT === "1";
    const revisionEnabled = env.CAMPUSHUB_LOCAL_PUBLICATION_CORRECTION === "1";
    const retractionEnabled = revisionEnabled && !reportEnabled && env.CAMPUSHUB_LOCAL_PUBLICATION_RETRACTION === "1" &&
      (env.DATABASE_MIGRATION_URL === undefined || env.DATABASE_MIGRATION_URL === env.DATABASE_URL);
    const value: unknown = JSON.parse(env.CAMPUSHUB_LOCAL_PUBLICATION_PLAN ?? "null");
    if (!Array.isArray(value) || value.length !== 2 || !value.every(row=>isPlan(row,reportEnabled)) ||
        new Set(value.map(p => p.tenantId)).size !== 2 ||
        new Set(value.map(p => p.publisherId)).size !== 2 ||
        new Set(value.map(p => p.publisherMembershipId)).size !== 2) return null;
    if (reportEnabled && (new Set(value.flatMap(p=>[p.publisherId,p.studentId])).size!==4 ||
        new Set(value.flatMap(p=>[p.publisherMembershipId,p.studentMembershipId])).size!==4)) return null;
    const plans = ["alpha","beta"].map(tag => {
      const plan = value.find(row => row.tenantSlug === "publication-" + tag + "-" + run);
      if (!plan) return null;
      return { ...plan, officeLabel: "Fictional " + (tag === "alpha" ? "Alpha" : "Beta") + " university communications" };
    });
    if (!plans[0] || !plans[1]) return null;
    return { plans: [plans[0],plans[1]] as const, reportEnabled, revisionEnabled, retractionEnabled, auditKey: env.CAMPUSHUB_LOCAL_PUBLICATION_AUDIT_KEY! };
  } catch { return null; }
}
/** Exact development-only source admission; never grants an actual capability.
 * Both canonical authority boundaries still independently require current grant,
 * role, scoped resource and transaction-local session/module checks. */
export function isLocalPublicationRetractionActor(actor: Readonly<{tenantId:string;membershipId?:string;identitySubjectId:string}>,
  env: Readonly<Record<string,string|undefined>> = process.env): boolean {
  const fixture=localPublicationFixture(env);
  return !!fixture?.retractionEnabled && fixture.plans.some(p=>p.tenantId===actor.tenantId&&
    p.publisherMembershipId===actor.membershipId&&p.publisherId===actor.identitySubjectId);
}
