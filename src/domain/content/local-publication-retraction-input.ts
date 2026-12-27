export function parseLocalRetractionInput(form:FormData):Readonly<{reason:string}>|null {
  for(const key of form.keys())if(key!=="reason"&&key!=="confirm"&&!key.startsWith("$ACTION_"))return null;
  if(form.getAll("confirm").length!==1||form.get("confirm")!=="yes")return null;
  const reasons=form.getAll("reason"),reason=reasons[0];
  return reasons.length===1&&typeof reason==="string"&&reason.length<=300&&!reason.includes("\u0000")&&reason.trim()?{reason:reason.trim()}:null;
}
