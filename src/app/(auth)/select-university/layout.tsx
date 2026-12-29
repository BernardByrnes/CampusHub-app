import "@/components/ui/profile-inbox-auth-fidelity.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { authContent } from "@/components/auth/auth-content";

export const metadata: Metadata = {
  title: `${authContent.universitySelection.heading} | CampusHub`,
};

export default function SelectUniversityLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return children;
}
