// Run from the app root after installing the existing lockfile. No route or web server.
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const require=createRequire(path.resolve("package.json"));
const {build}=require("esbuild"),postcss=require("postcss"),tailwind=require("@tailwindcss/postcss");
const dir=path.dirname(fileURLToPath(import.meta.url));
const read=f=>fs.readFileSync(f,"utf8");
const out=process.argv[2];
if(!out) throw Error("Specify a review output directory outside the app.");
fs.mkdirSync(out,{recursive:true});
const entry=path.join(dir,"gallery.tsx");
const script=await build({entryPoints:[entry],nodePaths:[path.resolve("node_modules")],alias:{"@":path.resolve("src"),"next/link":path.join(dir,"anchor.tsx")},bundle:true,jsx:"automatic",minify:true,write:false,
  define:{"process.env.NODE_ENV":'"production"'}});
const source=path.resolve("src/app/globals.css");
const base=await postcss([tailwind({optimize:true})]).process(read(source),{from:source});
const ui=path.resolve("src/components/ui"), kit=path.join(ui,"campus-print-v2");
const review=["tokens","components","controls","../learner-surfaces","../profile-inbox-auth-fidelity","product"].map(f=>read(path.join(kit,f+".css"))).join("\n").replace('@import "./tokens.css";',"");
const css=(base.css+"\n"+review+"\n"+read(path.join(dir,"gallery.css"))).replace(/url\(["']?(\/campus-static\/[^)"']+|\.\/assets\/[^)"']+)["']?\)/g,(_,key)=>{

  const font=key.endsWith(".woff2");
  const file=key.startsWith("/") ? "public"+key : path.join(kit,key);
  return "url(data:"+(font?"font/woff2":key.endsWith(".webp")?"image/webp":"image/svg+xml")+";base64,"+fs.readFileSync(file).toString("base64")+")";
});
const licenses=["node_modules/next/license.md","public/Anton-OFL.txt","public/DM-Sans-OFL.txt","node_modules/react/LICENSE","node_modules/react-dom/LICENSE","node_modules/scheduler/LICENSE","node_modules/tailwindcss/LICENSE"].map(f=>f+"\n"+read(f)).join("\n").replaceAll("&","&amp;").replaceAll("<","&lt;");
const mediaSource=read(path.join(kit,"demo-event-media.ts"));
const mediaLiteral=mediaSource.match(/export const demoEventMedia = (\{[\s\S]*\}) as const;\s*$/);
if(!mediaLiteral)throw Error("Expected static event-media registry literal");
const mediaRegistry=JSON.parse(mediaLiteral[1]);
let embeddedScript=script.outputFiles[0].text;
for(const entry of Object.values(mediaRegistry))for(const {src} of [entry.cover,entry.detail]){
  if(!/^\/campus-static\/demo-event-media\/[a-z0-9.-]+\.webp$/.test(src))throw Error("Expected original bundled WebP");
  embeddedScript=embeddedScript.replaceAll(src,"data:image/webp;base64,"+fs.readFileSync("public"+src).toString("base64"));
}
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><title>Campus Print V2 · CampusHub</title><style>'+css+'</style></head><body><div id="gallery"></div><script>try{if(localStorage.getItem("campushub-theme")==="dark")document.documentElement.dataset.theme="dark"}catch{}<\/script><script>'+embeddedScript.replace(/<\/script/ig,"<\\/script")+'</script><template id="licenses">'+licenses+'</template></body></html>';
fs.writeFileSync(path.join(out,"Showcase.html"),html);
console.log(Buffer.byteLength(html)+" bytes, full offline review");
