import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { StudentDirectory } from "@/components/governance/student-directory";
import { Brand } from "@/components/ui/brand";
import { parseStudentDirectoryForm } from "@/domain/governance/student-directory";
import { readLocalStudentDirectory } from "@/server/governance/local-student-directory";

export const metadata: Metadata = { title: "Student memberships | CampusHub", robots: { index: false, follow: false } };

export default async function StudentDirectoryPage({
  searchParams,
}: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const q = await searchParams;
  if (q && Object.keys(q).some(key => key !== "tenant")) notFound();
  const slug = q?.tenant;
  if (slug !== undefined && typeof slug !== "string") notFound();
  const initial = await readLocalStudentDirectory(await headers(), slug);
  if (!initial) notFound();

  const tenant = initial.tenant;
  async function browse(_previous: unknown, form: FormData) {
    "use server";
    const result = await readLocalStudentDirectory(await headers(), tenant, parseStudentDirectoryForm(form), true);
    return result?.page ?? null;
  }

  return <main className="min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto min-w-0 max-w-3xl">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
      <div><p className="brand-line"><Brand /></p><p className="text-sm wrap-anywhere">{initial.label} · University admin</p></div>
      <StudentSessionActions />
    </header>
    <h1 className="text-3xl font-semibold wrap-anywhere">Student memberships</h1>
    <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">
      Local test with fictional accounts. This list is restricted to authorized university administrators.
    </p>
    <StudentDirectory key={tenant} action={browse} initial={initial.page} campuses={initial.campuses} />
    <Link href={"/university-admin?tenant=" + encodeURIComponent(tenant)} prefetch={false}
      className="mt-4 inline-flex min-h-11 items-center font-semibold underline">Back to university admin</Link>
  </div></main>;
}
