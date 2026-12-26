import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { LocalAccountSecurityForm } from "@/components/auth/local-account-security-form";
import { localMfaFixture } from "@/server/auth/local-mfa-fixture";

export default async function AccountSecurityPage() {
  await connection();
  const fixture = localMfaFixture();
  if (!fixture || (await headers()).get("host") !== new URL(fixture.origin).host) notFound();
  return <LocalAccountSecurityForm />;
}
