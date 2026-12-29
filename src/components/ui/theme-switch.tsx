"use client";

import { useEffect, useRef } from "react";
import { Icon } from "./icon";

export function ThemeSwitch() {
  const control = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => { if (control.current) control.current.checked = root.dataset.theme === "dark"; };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return (
    <label className="theme-switch" title="Dark mode">
      <input type="checkbox" role="switch" aria-label="Dark mode"
        ref={control}
        onChange={event => {
          const next = event.currentTarget.checked ? "dark" : "light";
          document.documentElement.dataset.theme = next;
          try { localStorage.setItem("campushub-theme", next); } catch { /* Storage is optional. */ }
        }} />
      <span><Icon name="moon" /></span>
      <span><Icon name="sun" /></span>
    </label>
  );
}
