import type { ReactNode } from "react";
import { StudentPendingChrome } from "@/components/campus-home/student-pending-chrome";

/** A stable presentation-only frame. Never resolves or stores identity, tenant,
 * membership or page data. Each destination still performs its own fresh guard. */
export default function StudentLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="student-route-frame">
    <StudentPendingChrome />
    {children}
  </div>;
}
