import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "@/components/ui/campus-print-v2/components.css";
import "@/components/ui/campus-print-v2/controls.css";
import "@/components/ui/campus-print-v2/product.css";

export const metadata: Metadata = {
  title: "CampusHub",
  description: "Your campus updates, events and opportunities.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html:
          "try{if(localStorage.getItem('campushub-theme')==='dark')document.documentElement.dataset.theme='dark'}catch{}"
        }} />
        {children}
      </body>
    </html>
  );
}
