/** Single bounded native JSON read for the exact local registration interface.
 * Rebuild only the already validated provider input; never tee a request body.
 */
export async function readLocalRegistrationBody(request:Request):Promise<unknown>{
 if(request.headers.get("content-type")?.split(";")[0]!=="application/json")throw Error("Invalid JSON request");
 const size=request.headers.get("content-length");
 if(size!==null&&(!/^\d+$/.test(size)||Number(size)>4096))throw Error("Invalid JSON request");
 const reader=request.body?.getReader();if(!reader)throw Error("Invalid JSON request");
 const chunks:Uint8Array[]=[];let total=0;
 let timedOut=false,timer:ReturnType<typeof setTimeout>|undefined;
 const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{timedOut=true;reject(Error("Invalid JSON request"))},3000)});
 try{
  while(true){const {done,value}=await Promise.race([reader.read(),timeout]);if(done)break;total+=value.byteLength;if(total>4096)throw Error("Invalid JSON request");chunks.push(value)}
 }catch(error){void reader.cancel().catch(()=>{});throw error}
 finally{clearTimeout(timer);if(!timedOut)reader.releaseLock();else void reader.closed.then(()=>{try{reader.releaseLock()}catch{}},()=>{});}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}
export function rebuildLocalRegistrationBody(original:Request,body:Record<string,unknown>):Request{
 const headers=new Headers(original.headers);
 // The validated body is serialized afresh; any prior length/framing no longer applies.
 headers.delete("content-length");headers.delete("transfer-encoding");
 headers.set("content-type","application/json");
 return new Request(original.url,{method:"POST",headers,body:JSON.stringify(body),signal:original.signal});
}
