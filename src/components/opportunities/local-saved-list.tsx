"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LocalSaveControl } from "@/domain/opportunities/local-save-intent";
import { deadlineLabel } from "./opportunity-list-filter";
import { LocalSaveToggle } from "./local-save-toggle";

type Item=Readonly<{id:string;title:string;providerName:string;deadline:Date;state:"active"|"expired";action:LocalSaveControl|null}>;
export function LocalSavedList({ items, tenantSlug, tenantTimezone }: {items:readonly Item[];tenantSlug:string;tenantTimezone:string}) {
  const [removed,setRemoved] = useState<string[]>([]);
  const router = useRouter();
  const listStatus = useRef<HTMLParagraphElement>(null);
  const visible=items.filter(item=>!removed.includes(item.id));
  const query="?tenant="+encodeURIComponent(tenantSlug);
  return <section className="mt-6 min-w-0">
    <p ref={listStatus} tabIndex={-1} role="status" className="mb-4 text-sm text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-4">{visible.length === 1 ? "1 saved opportunity" : visible.length+" saved opportunities"}</p>
    {visible.length === 0 ? <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-xl font-semibold">Nothing saved yet</h2><p className="mt-2 leading-7 text-slate-700">When you save an opportunity, it appears here. Your list is private to this campus account.</p>
      <Link prefetch={false} href={"/opportunities"+query} className="mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Explore opportunities</Link>
    </div> : <ul className="grid gap-4">
      {visible.map(item=><li key={item.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-xl font-semibold wrap-anywhere"><Link prefetch={false} href={"/opportunities/"+item.id+query} className="inline-flex min-h-11 items-center underline underline-offset-4">{item.title}</Link></h2>
        <p className="mt-2 text-slate-700 wrap-anywhere">{item.providerName}</p>
        <p className="mt-2 text-sm text-slate-700">Deadline: <time dateTime={item.deadline.toISOString()}>{deadlineLabel(item.deadline,tenantTimezone)}</time></p>
        {item.state==="expired" && <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 font-semibold">Expired · application closed</p>}
        {item.action && <LocalSaveToggle key={item.action.proof} initial={item.action} onRemoved={()=>{listStatus.current?.focus();setRemoved(prior=>[...prior,item.id]);router.refresh()}}/>}
      </li>)}
    </ul>}
  </section>;
}
