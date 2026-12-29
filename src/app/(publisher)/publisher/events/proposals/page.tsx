import type { Metadata } from "next";
import { LocalEventProposalWorkspace } from "@/components/events/local-event-proposal-workspace";

export const metadata: Metadata = { title: "Review event proposals | CampusHub", robots: { index:false,follow:false } };

export default function EventProposalsPage({ searchParams }: { searchParams?: Promise<Record<string,string|string[]|undefined>> }) {
  return <LocalEventProposalWorkspace role="publisher" searchParams={searchParams}/>;
}
