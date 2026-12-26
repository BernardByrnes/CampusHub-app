import "server-only";

export function localSaveFixture(env: Readonly<Record<string, string | undefined>> = process.env) {
  if (env.NODE_ENV !== "development" || env.CAMPUSHUB_LOCAL_SAVE !== "1" ||
      env.CAMPUSHUB_AUTH_ENGINEERING_MODE !== "true" || !env.CAMPUSHUB_AUTH_URL ||
      !/^http:\/\/127[.]0[.]0[.]1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL) ||
      !env.DATABASE_URL || !env.CAMPUSHUB_LOCAL_SAVE_WRITER || !env.CAMPUSHUB_LOCAL_SAVE_SECRET ||
      !/^[a-f0-9]{64}$/.test(env.CAMPUSHUB_LOCAL_SAVE_SECRET)) return null;
  try {
    const origin = new URL(env.CAMPUSHUB_AUTH_URL), auth = new URL(env.DATABASE_URL), writer = new URL(env.CAMPUSHUB_LOCAL_SAVE_WRITER);
    const run = /^\/campushub_save_delivery_([a-f0-9]{16})$/.exec(auth.pathname)?.[1];
    const valid = (value: URL) => value.protocol === "postgresql:" && value.hostname === "127.0.0.1" &&
      Number(value.port) >= 1024 && !["5432","55435"].includes(value.port) && !value.search && !value.hash &&
      /^[a-f0-9]{64}$/.test(value.password);
    if (!run || !valid(auth) || !valid(writer) || auth.port !== writer.port || auth.pathname !== writer.pathname ||
        auth.port === origin.port || auth.username !== "campushub_save_auth_" + run ||
        writer.username !== "campushub_save_delivery" || auth.password === writer.password) return null;
    const actors: unknown = JSON.parse(env.CAMPUSHUB_LOCAL_SAVE_ACTORS ?? "null");
    if (!Array.isArray(actors) || actors.length !== 2 ||
        actors.some(a=>!a || Object.keys(a).length !== 2 || typeof a.id !== "string" || !/^[a-f0-9-]{36}$/.test(a.id) ||
          typeof a.email !== "string" || !/^save-[a-f0-9-]{36}@example[.]invalid$/.test(a.email)) ||
        new Set(actors.map(a=>a.id)).size!==2 || new Set(actors.map(a=>a.email)).size!==2) return null;
    return { origin:origin.origin, database:auth.pathname.slice(1), role:auth.username,
      writer:writer.toString(), key:env.CAMPUSHUB_LOCAL_SAVE_SECRET, actors:actors as {id:string;email:string}[] };
  } catch {
    return null;
  }
}
