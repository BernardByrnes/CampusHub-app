"use client";

import type { MouseEvent, ReactNode } from "react";

/** In-document movement is not another page in the signed-in history stack.
 * Keep the native href fallback, but avoid adding a hash entry after hydration. */
export function CampusHomeJumpLink({
  target, className, children,
}: Readonly<{
  target: "campus-updates-heading" | "home-highlights-heading";
  className: string;
  children: ReactNode;
}>) {
  function jump(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const heading = document.getElementById(target);
    if (!heading) return;
    event.preventDefault();
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  }
  return <a className={className} href={`#${target}`} onClick={jump}>{children}</a>;
}
