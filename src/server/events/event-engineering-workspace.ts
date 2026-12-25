import "server-only";
import { getServerEnv } from "@/server/config/env";

/** This new route is intentionally narrower than any other engineering route.
 * Only a uniquely named separate local test database on a non-shared port.
 * Production cannot activate it with environment variables. */
export function isIsolatedEventEngineeringWorkspace():boolean{
  try{
    const env=getServerEnv();
    if(env.NODE_ENV==="production"||!env.CAMPUSHUB_AUTH_ENGINEERING_MODE||
      process.env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||env.DATABASE_URL!==process.env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||
      (env.DATABASE_MIGRATION_URL!==undefined&&env.DATABASE_MIGRATION_URL!==env.DATABASE_URL))return false;
    const database=new URL(env.DATABASE_URL),auth=new URL(env.CAMPUSHUB_AUTH_URL??"");
    return database.hostname==="127.0.0.1"&&/^\d+$/.test(database.port)&&!["5432","55435"].includes(database.port)&&
      /^\/campushub_event_[a-f0-9]{16}_auth_test$/.test(database.pathname)&&auth.protocol==="http:"&&auth.hostname==="127.0.0.1";
  }catch{return false}
}
