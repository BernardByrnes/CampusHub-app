import { redirect } from "next/navigation";
import { connection } from "next/server";

import { SelectUniversityForm } from "@/components/auth/select-university-form";
import { readOwnUniversityChoices } from "@/server/auth/read-own-university-choices";

export default async function SelectUniversityPage() {
  await connection();
  const result = await readOwnUniversityChoices();
  if (result.status === "AUTH_REQUIRED") redirect("/sign-in");

  return (
    <SelectUniversityForm
      choices={result.status === "READY" ? result.choices : []}
      incomplete={result.status === "READY" && result.incomplete}
      unavailable={result.status === "UNAVAILABLE"}
    />
  );
}
