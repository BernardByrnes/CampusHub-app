export type LocalCorrectionInput=Readonly<{title:string;body:string;reason:string}>;
function one(form:FormData,field:string,limit:number) {
  const values=form.getAll(field),v=values[0];
  if(values.length!==1||typeof v!=="string"||v.length>limit||v.includes("\u0000")||!v.trim())return null;
  return v;
}
export function parseLocalCorrectionInput(form:FormData):LocalCorrectionInput|null{
  const allowed=new Set(["reason","confirm","title","body"]);
  for(const key of form.keys())if(!allowed.has(key)&&!key.startsWith("$ACTION_"))return null;
  if(form.getAll("confirm").length!==1||form.get("confirm")!=="yes")return null;
  const reason=one(form,"reason",300),title=one(form,"title",180),body=one(form,"body",6000);
  return title&&body&&reason?{title,body,reason:reason.trim()}:null;
}
