import {applyLocalRegistration} from "@/server/auth/local-registration";
import {localRegistrationFixture} from "@/server/auth/local-registration-fixture";
function result(status:string,http=200){return Response.json({status},{status:http,headers:{"Cache-Control":"private, no-store, max-age=0"}})}
/** Exact local test only; no real email sender, credential response or redirect. */
export async function POST(request:Request){
 const f=localRegistrationFixture();if(!f)return result("unavailable",404);
 if(request.headers.get("host")!==new URL(f.origin).host||request.headers.get("origin")!==f.origin)return result("unavailable",403);
 if(request.headers.get("content-type")?.split(";")[0]!=="application/json")return result("invalid",400);
 const size=request.headers.get("content-length");
 if(size!==null&&(!/^\d+$/.test(size)||Number(size)>4096))return result("invalid",400);
 try{
 const reader=request.body?.getReader();if(!reader)return result("invalid",400);
 const chunks:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>4096){await reader.cancel();return result("invalid",400)}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 const status=await applyLocalRegistration(request.headers,JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)));return result(status,status==="unavailable"?503:status==="invalid"?400:200);
 }catch{return result("invalid",400)}
}