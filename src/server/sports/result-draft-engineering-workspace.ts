import "server-only";

import { getServerEnv } from "@/server/config/env";

/** Closed local-only Sports browser fixture; never a general runtime grant. */
export function isSportsDraftEngineeringWorkspace(): boolean {
  try {
    const environment = getServerEnv();
    if (environment.NODE_ENV === "production" || !environment.CAMPUSHUB_AUTH_ENGINEERING_MODE ||
        process.env.CAMPUSHUB_AUTH_TEST_INTEGRATION !== "1" ||
        environment.DATABASE_URL !== process.env.CAMPUSHUB_AUTH_TEST_DATABASE_URL ||
        (environment.DATABASE_MIGRATION_URL !== undefined && environment.DATABASE_MIGRATION_URL !== environment.DATABASE_URL)) return false;
    const database = new URL(environment.DATABASE_URL);
    const auth = new URL(environment.CAMPUSHUB_AUTH_URL ?? "");
    const port = Number(database.port);
    return database.protocol === "postgresql:" && database.hostname === "127.0.0.1" &&
      Number.isInteger(port) && port >= 1024 && port <= 65535 && port !== 5432 && port !== 55435 &&
      /^\/campushub_sports_[a-f0-9]{16}_auth_test$/.test(database.pathname) &&
      database.search === "" && database.hash === "" &&
      auth.protocol === "http:" && ["127.0.0.1", "localhost"].includes(auth.hostname);
  } catch { return false; }
}
