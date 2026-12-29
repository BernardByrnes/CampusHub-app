import { campusHomeContent } from "@/components/campus-home/campus-home-content";

export default function StudentHomeLoading() {
  return (
    <main className="student-route-loading min-w-0 bg-slate-50 px-4 py-4 text-slate-950 sm:px-6" data-campus-loading-shell="true">
      <div className="mx-auto w-full max-w-3xl">
        <p className="mb-4 text-sm font-medium text-slate-700" role="status" data-campus-route-loading="true">
          {campusHomeContent.loadingStatus}
        </p>
        <noscript>
          <p className="mb-4 rounded-xl border border-slate-500 bg-white px-4 py-3 text-base leading-6 text-slate-950">
            {campusHomeContent.noScriptStatus}
          </p>
        </noscript>
        <div aria-busy="true" aria-hidden="true" className="motion-safe:animate-pulse">
          <div className="h-6 w-32 rounded bg-slate-200" />
          <div className="mt-7 h-12 w-64 max-w-full rounded bg-slate-200" />
          <div className="mt-4 h-5 w-full max-w-xl rounded bg-slate-200" />
          <div className="mt-8 grid gap-4">
            <div className="h-40 rounded-2xl border border-slate-200 bg-white" />
            <div className="h-40 rounded-2xl border border-slate-200 bg-white" />
          </div>
        </div>
      </div>
    </main>
  );
}
