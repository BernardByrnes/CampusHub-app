import { authContent } from "@/components/auth/auth-content";
import { StudentSignOutSubmit } from "@/components/auth/student-sign-out-submit";
import { StudentUniversitySwitchLink } from "@/components/auth/student-university-switch-link";
import { signOutAction } from "@/server/auth/actions";

/** Shared-device escape from any already-authorized student campus surface. */
export function StudentSessionActions() {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
      <StudentUniversitySwitchLink />
      <form action={signOutAction}>
        <StudentSignOutSubmit idleLabel={authContent.universitySelection.signOutLabel} />
      </form>
    </div>
  );
}
