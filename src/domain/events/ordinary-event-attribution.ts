export type AttributionChoice="existing"|"none";
export function parseAttributionChoice(form:FormData):AttributionChoice|null {
  for(const key of form.keys())if(key!=="choice"&&!key.startsWith("$ACTION_"))return null;
  const value=form.getAll("choice");
  return value.length===1&&(value[0]==="existing"||value[0]==="none")?value[0]:null;
}
