// Inert review overlay. This is not an installer, migration, app import or
// activation mechanism. Call only from the dedicated owned archive harness.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Standalone, synchronous CommonJS review utility consumed by the archived verification harness.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Read only the adjacent inert review manifest, never an application module.
const overlay=require("./source-overlay.review.json");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
function applyReviewOverlay(root,dest,token){
 root=fs.realpathSync(root);dest=fs.realpathSync(dest);const own=path.dirname(dest);
 assert(path.basename(dest)==="app"&&path.dirname(own)===root&&path.basename(own).startsWith("qa-v14-sponsor-a6-"));
 assert(typeof token==="string"&&/^[a-f0-9]{32}$/.test(token)&&fs.readFileSync(path.join(own,"owner.txt"),"utf8")===token);
 assert(!fs.existsSync(path.join(dest,".git")),"Never apply to an actual checkout");
 const journal=JSON.parse(fs.readFileSync(path.join(dest,"drizzle/meta/_journal.json"),"utf8"));
 assert(journal.entries.length===30&&journal.entries.at(-1).tag==="0029_sponsorship_persistence_review_candidate");
 const result={};
 for(const [rel,entry] of Object.entries(overlay.files)){
   const abs=path.join(dest,rel);assert(fs.realpathSync(abs).startsWith(dest+path.sep));
   const original=fs.readFileSync(abs),norm=original.toString("utf8").replace(/\r\n/g,"\n");
   assert(blob(original)===entry.baseBlob||blob(Buffer.from(norm))===entry.baseBlob,"base file drift "+rel);
   let current=norm;
   for(const {old,newText,n} of entry.edits){assert.equal(current.split(old).length-1,n,"exact source anchor "+rel);current=current.split(old).join(newText)}
   fs.writeFileSync(abs,current);result[rel]={baseBlob:entry.baseBlob,overlaySha256:createHash("sha256").update(current).digest("hex")};
 }
 return result;
}
module.exports={applyReviewOverlay};
