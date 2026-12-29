import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const b=(file)=>readFileSync(new URL("../"+file,import.meta.url));
const manifest=JSON.parse(b("public-static-assets.json")),toml=b("netlify.toml").toString(),config=b("next.config.ts").toString();
const css=["src/app/campus-print.css","src/app/globals.css","src/app/student.css","src/components/campus-home/campus-home-highlights.tsx"].map(x=>b(x).toString()).join("\n");
test("only exact versioned public artwork/font paths receive immutable headers",()=>{assert.equal(manifest.length,12);assert.equal(new Set(manifest.map(x=>x.path)).size,12);const matches=[...toml.matchAll(/\[\[headers\]\][\s\S]*?for = "([^"]+)"[\s\S]*?Cache-Control = "public, max-age=31536000, immutable"/g)].map(x=>x[1]);assert.deepEqual(matches,manifest.map(x=>x.path));assert(config.includes("immutablePublicAssets.map(asset=>({source:asset.path"));for(const item of manifest){assert.match(item.path,/^\/campus-static\/[a-z0-9-]+\.[a-f0-9]{16}\.(?:woff2|webp)$/);assert.equal(createHash("sha256").update(b("public"+item.path)).digest("hex"),item.sha256);assert(item.path.includes(item.sha256.slice(0,16)));assert(b("public/"+item.original).equals(b("public"+item.path)));assert(css.includes(item.path));assert(!css.includes("/"+item.original))}});
