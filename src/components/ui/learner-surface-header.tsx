import type { ReactNode } from "react";
import { Brand } from "./brand";
import { CampusIdentity } from "./campus-print-v2/campus-identity";
import "./learner-surfaces.css";

/** Presentation-only signed header; the caller supplies already authorized
 * account actions and campus label. No capability or navigation is inferred. */
export function LearnerSurfaceHeader({ campusLabel, ariaLabel, wideActions = false, publicationLabel = false, ticketLabel = false, children }: Readonly<{
  campusLabel: string; ariaLabel?: string; wideActions?: boolean; publicationLabel?: boolean; ticketLabel?: boolean; children: ReactNode;
}>) {
  return <header aria-label={ariaLabel} className="learner-surface-header hub-head" data-wide-actions={wideActions ? "true" : "false"}>
    <div className="min-w-0">
      <p className="brand-line"><Brand /></p>
      <p className={ticketLabel ? "text-sm font-semibold uppercase tracking-[0.16em] text-slate-600 wrap-anywhere" : publicationLabel ? "mt-8 text-sm font-medium text-slate-600 wrap-anywhere" : "mt-2 text-sm text-slate-600 wrap-anywhere"}><CampusIdentity label={campusLabel}/></p>
    </div>
    <div className="learner-surface-actions account-actions">{children}</div>
  </header>;
}
