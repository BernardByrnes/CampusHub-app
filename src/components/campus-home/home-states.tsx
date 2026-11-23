import Link from "next/link";

import { campusHomeContent } from "./campus-home-content";

export function CampusHomeUnavailableState() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
        {campusHomeContent.unavailable.campusHomeLabel}
      </p>
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
        {campusHomeContent.unavailable.heading}
      </h1>
      <p className="max-w-xl text-base leading-7 text-slate-700">
        {campusHomeContent.unavailable.message}
      </p>
      <Link
        className="inline-flex min-h-11 w-fit items-center rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white underline-offset-4 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        href="/"
      >
        {campusHomeContent.unavailable.tryAgain}
      </Link>
    </main>
  );
}

type CampusHomeErrorStateProps = Readonly<{
  surface?: "campus-home" | "publication";
}>;

export function CampusHomeErrorState({
  surface = "campus-home",
}: CampusHomeErrorStateProps) {
  const isPublication = surface === "publication";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
        {isPublication
          ? campusHomeContent.error.publicationLabel
          : campusHomeContent.error.campusHomeLabel}
      </p>
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
        {isPublication
          ? campusHomeContent.error.publicationHeading
          : campusHomeContent.error.campusHomeHeading}
      </h1>
      <p className="max-w-xl text-base leading-7 text-slate-700">
        {campusHomeContent.error.message}
      </p>
      <a
        className="inline-flex min-h-11 w-fit items-center rounded-full border border-slate-500 px-5 py-3 text-sm font-semibold text-slate-950 underline-offset-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        href=""
      >
        {campusHomeContent.error.tryAgain}
      </a>
    </main>
  );
}
