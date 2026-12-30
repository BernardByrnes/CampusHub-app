import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { readRemoteHostedPoolConfig } from "@/server/config/remote-hosted-proof-contract";
import { readLocalHostedTestContract } from "@/server/config/local-hosted-proof-contract";
import { reviewedRemoteHostedBuild } from "@/server/config/remote-hosted-build-identity";
import { getServerEnv } from "@/server/config/env";
import * as schema from "@/server/db/schema";

type Database = ReturnType<typeof drizzle<typeof schema>>;

type DatabaseContainer = Readonly<{
  db: Database;
  pool: Pool;
}>;

const globalForDatabase = globalThis as typeof globalThis & {
  campushubDatabase?: DatabaseContainer;
};

function createDatabase(): DatabaseContainer {
  const environment = getServerEnv();
  const remote=["remote-proof","remote-learner-proof","remote-learner-v4-proof"].includes(process.env.CAMPUSHUB_HOSTED_TEST_MODE??"");
  if(["local-learner-proof","local-learner-v4-proof"].includes(process.env.CAMPUSHUB_HOSTED_TEST_MODE??"")&&!readLocalHostedTestContract(process.env)?.learnerReadOnly)throw new Error("Local learner database configuration is not admitted");
  const remoteConfig=remote?readRemoteHostedPoolConfig(process.env,reviewedRemoteHostedBuild()):null;
  if(remote&&!remoteConfig)throw new Error("Hosted database configuration is not admitted");
  const pool = new Pool(remoteConfig??{ connectionString: environment.DATABASE_URL });

  return {
    pool,
    db: drizzle({ client: pool, schema }),
  };
}

const database = globalForDatabase.campushubDatabase ?? createDatabase();

if (getServerEnv().NODE_ENV !== "production") {
  globalForDatabase.campushubDatabase = database;
}

export const db = database.db;
export const pool = database.pool;
export type CampusHubDatabase = typeof db;
