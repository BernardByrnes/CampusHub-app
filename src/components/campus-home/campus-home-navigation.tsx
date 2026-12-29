import Link from "next/link";
import { NavigationPendingHint } from "@/components/ui/navigation-pending-hint";

import { campusHomeContent } from "./campus-home-content";

type CampusPage = "home" | "fixtures" | "results" | "events" | "opportunities" | "me";

const destinations: readonly Readonly<{ page: CampusPage; path: string; label: string }>[] = [
  { page: "home", path: "/", label: campusHomeContent.navigation.campusHome },
  { page: "fixtures", path: "/sports/fixtures", label: campusHomeContent.navigation.fixtures },
  { page: "results", path: "/sports/results", label: campusHomeContent.navigation.results },
  { page: "events", path: "/events", label: campusHomeContent.navigation.events },
  { page: "opportunities", path: "/opportunities", label: campusHomeContent.navigation.opportunities },
];

export function CampusHomeNavigation({
  tenantSlug, omitCampusHomeLink = false, isCampusHomeLinkCurrent = true, currentPage, compact = false, showLocalPlay = false, showLocalSave = false, localReadOnlyProof = false, showLocalHostedOpportunities = false,
}: Readonly<{
  tenantSlug: string;
  omitCampusHomeLink?: boolean;
  isCampusHomeLinkCurrent?: boolean;
  currentPage?: CampusPage;
  compact?: boolean;
  showLocalPlay?: boolean;
  showLocalSave?: boolean;
  localReadOnlyProof?: boolean;
  showLocalHostedOpportunities?: boolean;
}>) {
  const current = currentPage ?? (isCampusHomeLinkCurrent ? "home" : undefined);
  return (
    <nav aria-label={campusHomeContent.navigation.accessibleName}
      className={`hub-nav ${compact ? "" : "mb-8 "}flex min-w-0 flex-wrap gap-x-2 gap-y-1 text-sm font-semibold`}>
      <div className="nav-primary">
      {destinations.filter(item=>!(omitCampusHomeLink && item.page==="home") && (!localReadOnlyProof || item.page==="home" || item.page==="events" || (item.page==="opportunities" && showLocalHostedOpportunities))).map(item=>(
        <Link prefetch={false} data-page={item.page} key={item.page} href={`${item.path}?tenant=${encodeURIComponent(tenantSlug)}`}
          aria-current={current===item.page ? "page" : undefined}
          className={`cp-navigation inline-flex min-h-11 min-w-11 items-center rounded-md px-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 ${current===item.page ? "bg-slate-200 font-bold text-slate-950 decoration-2" : "text-slate-700 hover:bg-slate-100"}`}>
          {item.label}
        <NavigationPendingHint /></Link>
      ))}
      </div>
      {showLocalPlay && <Link prefetch={false} href="/play" className="inline-flex min-h-11 min-w-11 items-center rounded-md px-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 text-slate-700 hover:bg-slate-100">Play Daily Quiz<NavigationPendingHint /></Link>}
      {showLocalSave && <Link prefetch={false} href={"/me?tenant="+encodeURIComponent(tenantSlug)} aria-current={current==="me"?"page":undefined} className={"inline-flex min-h-11 min-w-11 items-center rounded-md px-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 "+(current==="me"?"bg-slate-200 font-bold text-slate-950":"text-slate-700 hover:bg-slate-100")}>Me<NavigationPendingHint /></Link>}
    </nav>
  );
}
