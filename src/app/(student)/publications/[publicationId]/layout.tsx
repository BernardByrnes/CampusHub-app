import type { Metadata } from "next";
import type { ReactNode } from "react";

import { campusHomeContent } from "@/components/campus-home/campus-home-content";

export const metadata: Metadata = {
  title: campusHomeContent.publicationDetail.browserTitle,
};

export default function PublicationDetailLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return children;
}
