"use client";

import { Icon } from "./icon";

export function ThemeSwitch() {
  return (
    <label className="theme-switch" title="Dark mode">
      <input type="checkbox" role="switch" aria-label="Dark mode"
        ref={input => { if (input) input.checked = document.documentElement.dataset.theme === "dark"; }}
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
