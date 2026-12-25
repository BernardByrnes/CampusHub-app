import "server-only";
import { getServerEnv } from "@/server/config/env";

/** Never generalize this synthetic browser workspace into a production feature flag. */
export function isIsolatedPlayEngineeringWorkspace():boolean{
 try{
  const env=getServerEnv();
  if(env.NODE_ENV==="production"||!env.CAMPUSHUB_AUTH_ENGINEERING_MODE||
    process.env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||!env.DATABASE_URL||
    env.DATABASE_URL!==process.env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||
    (env.DATABASE_MIGRATION_URL&&env.DATABASE_MIGRATION_URL!==env.DATABASE_URL)||!env.CAMPUSHUB_AUTH_URL)return false;
  const d=new URL(env.DATABASE_URL),a=new URL(env.CAMPUSHUB_AUTH_URL);
  const port=Number(d.port),authPort=Number(a.port);
  return ["postgres:","postgresql:"].includes(d.protocol)&&d.hostname==="127.0.0.1"&&Number.isInteger(port)&&port>=1024&&port<=65535&&![5432,55435].includes(port)&&
    /^\/campushub_play_[a-f0-9]{16}_auth_test$/.test(d.pathname)&&!d.search&&!d.hash&&a.protocol==="http:"&&a.hostname==="127.0.0.1"&&Number.isInteger(authPort)&&authPort>=1024&&authPort<=65535&&!a.username&&!a.password&&!a.search&&!a.hash&&a.pathname==="/";
 }catch{return false}
}
