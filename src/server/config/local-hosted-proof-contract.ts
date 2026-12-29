import "server-only";

// This proof admits only an owned local production-mode rehearsal. It is NOT
// a Netlify/remote admission rule. No environment switch can activate remote auth.
export type LocalHostedTestContract = Readonly<{
  run: string; database: string; role: string; origin: string; learnerReadOnly?:true;
}>;
export function readLocalHostedTestContract(env: Readonly<Record<string,string|undefined>>): LocalHostedTestContract | null {
  const learner=env.CAMPUSHUB_HOSTED_TEST_MODE==="local-learner-proof";
  if (learner&&["NETLIFY","SITE_ID","URL","DEPLOY_URL","CONTEXT"].some(key=>!!env[key]))return null;
  if ((!learner&&env.CAMPUSHUB_HOSTED_TEST_MODE !== "local-proof") || env.NODE_ENV !== "production" ||
      env.CAMPUSHUB_AUTH_ENGINEERING_MODE !== "false" || !env.CAMPUSHUB_AUTH_URL ||
      !env.DATABASE_URL || !/^[a-f0-9]{64}$/.test(env.CAMPUSHUB_AUTH_SECRET ?? "") ||
      env.DATABASE_MIGRATION_URL ||
      Object.entries(env).some(([key,value]) => !!value && (key.startsWith("CAMPUSHUB_LOCAL_") || key.startsWith("CAMPUSHUB_AUTH_TEST_")))) return null;
  try {
    const db = new URL(env.DATABASE_URL), auth = new URL(env.CAMPUSHUB_AUTH_URL);
    const run = /^\/campushub_hosted_local_([a-f0-9]{16})_auth_test$/.exec(db.pathname)?.[1];
    const port = (value:string) => /^\d+$/.test(value) && Number(value) >= 1024 && Number(value) <= 65535;
    if (!run || db.protocol !== "postgresql:" || db.hostname !== "127.0.0.1" ||
        !port(db.port) || ["5432","55435"].includes(db.port) || db.search || db.hash ||
        db.username !== "campushub_hosted_student_"+run || !/^[a-f0-9]{64}$/.test(db.password) ||
        auth.protocol !== "https:" || auth.hostname !== "127.0.0.1" || !port(auth.port) ||
        auth.port === db.port || auth.username || auth.password || auth.pathname !== "/" || auth.search || auth.hash ||
        env.CAMPUSHUB_AUTH_URL !== auth.origin) return null;
    return {run, database: db.pathname.slice(1), role: db.username, origin: auth.origin,...(learner?{learnerReadOnly:true as const}:{})};
  } catch { return null; }
}
