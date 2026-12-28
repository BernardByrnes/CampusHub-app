import { ThemeSwitch } from "./theme-switch";

export function Brand() {
  return <span className="hub-brand">
    <svg aria-hidden="true" width="36" height="36" viewBox="0 0 40 40" fill="none">
      <rect width="40" height="40" rx="12" fill="#3449dd"/>
      <path d="M8 12v16l10 3V15Zm24 0v16l-10 3V15Z" fill="white"/>
      <path d="m20 4 1.5 4.5L26 10l-4.5 1.5L20 16l-1.5-4.5L14 10l4.5-1.5Z" fill="#ffca35"/>
    </svg>
    <span>CampusHub</span>
    <ThemeSwitch />
  </span>;
}
