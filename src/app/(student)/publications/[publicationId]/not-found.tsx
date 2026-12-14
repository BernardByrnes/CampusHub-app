import Link from "next/link";

import { campusHomeContent } from "@/components/campus-home/campus-home-content";

export default function PublicationNotFound() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
        {campusHomeContent.publicationDetail.unavailableHeading}
      </h1>
      <Link
        className="inline-flex min-h-11 min-w-11 w-fit items-center rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        href="/"
      >
        {campusHomeContent.publicationDetail.backToCampusHome}
      </Link>
    </main>
  );
}
