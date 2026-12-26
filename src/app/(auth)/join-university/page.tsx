import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { LocalUniversityJoinForm } from "@/components/auth/local-university-join-form";
import { currentLocalUniversityJoinActor, localUniversityJoinFixture } from "@/server/auth/local-university-join";

export default async function JoinUniversityPage() {
  await connection();
  const fixture = localUniversityJoinFixture();
  const requestHeaders = await headers();
  if (!fixture || requestHeaders.get("host") !== new URL(fixture.origin).host) notFound();
  const actor = await currentLocalUniversityJoinActor(requestHeaders).catch(() => null);
  if (!actor) redirect("/sign-in");
  return <LocalUniversityJoinForm />;
}
