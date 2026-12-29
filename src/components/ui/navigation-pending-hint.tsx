"use client";

import { useLinkStatus } from "next/link";

/** Immediate visual acknowledgement without prefetching private route data. */
export function NavigationPendingHint() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden="true" className="hub-nav-pending" data-campus-nav-pending="true" /> : null;
}
