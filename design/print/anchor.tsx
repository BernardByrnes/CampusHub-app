import type {ComponentProps} from "react";

// Offline document only. A hash link has no Next router or prefetch runtime.
export default function Anchor(props:ComponentProps<"a"> & {prefetch?:boolean}){
  const {prefetch,...anchor}=props;
  if(prefetch) throw new Error("Showcase links must stay local.");
  return <a {...anchor}/>;
}

// The offline preview has no router transaction or network pending state.
export function useLinkStatus(){ return {pending:false}; }
