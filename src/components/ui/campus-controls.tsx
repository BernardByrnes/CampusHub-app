import type { ComponentPropsWithoutRef } from "react";

/** Keep the exact Campus Print CSS hooks; colors, focus, motion and theme
 * pairing come from globals.css, not from a second palette. */
const fields = {
  form: "min-h-11 min-w-0 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-950",
  collection: "min-h-11 min-w-0 w-full flex-1 basis-52 rounded-lg border border-slate-500 px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950",
} as const;

const buttons = {
  primary: "min-h-11 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50",
  outline: "inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-400 bg-white px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-60",
  collectionSubmit: "inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950",
  compactOutline: "min-h-11 rounded-md border border-slate-400 bg-white px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4",
  underline: "inline-flex min-h-11 items-center rounded-md font-semibold text-slate-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4",
} as const;

const cards = {
  panel: "mt-4 min-w-0 rounded-xl border border-slate-200 bg-white p-4",
  review: "mt-4 min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5",
  list: "min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm",
  receipt: "rounded-xl border bg-white p-4",
  preferences: "mt-8 min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-5",
} as const;

const statuses = {
  badge: "cp-badge cp-caption",
  caption: "mt-1 text-sm text-slate-700",
  decision: "font-semibold",
  event: "text-sm font-semibold text-slate-600",
  unread: "rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-900",
  caution: "rounded-lg bg-amber-50 p-3 text-sm text-amber-950",
} as const;

const pagers = {
  compact: "mt-4 flex flex-wrap gap-2",
  collection: "mt-6 flex min-w-0 flex-wrap items-center gap-3",
  inbox: "mt-4 flex min-w-0 flex-wrap items-center gap-2",
} as const;

function combine(base: string, extra?: string) {
  return extra ? base + " " + extra : base;
}

type FieldStyle = { variant?: keyof typeof fields };
type CampusLabelProps = ComponentPropsWithoutRef<"label"> & { stacked?: boolean };

/** These always render one native element: no extra wrapper, default action,
 * generated aria state, or new stateful/client boundary. */
export function CampusInput({ variant = "form", className, ...props }: ComponentPropsWithoutRef<"input"> & FieldStyle) {
  return <input {...props} className={combine(fields[variant],className)} />;
}

export function CampusSelect({ variant = "form", className, ...props }: ComponentPropsWithoutRef<"select"> & FieldStyle) {
  return <select {...props} className={combine(fields[variant],className)} />;
}

export function CampusTextarea({ variant = "form", className, ...props }: ComponentPropsWithoutRef<"textarea"> & FieldStyle) {
  return <textarea {...props} className={combine(fields[variant],className)} />;
}

export function CampusLabel({ stacked = false, className, ...props }: CampusLabelProps) {
  return <label {...props} className={stacked ? combine("grid min-w-0 gap-1 text-sm font-semibold",className) : className} />;
}

export function CampusButton({ variant = "primary", className, ...props }: ComponentPropsWithoutRef<"button"> & { variant?: keyof typeof buttons }) {
  return <button {...props} className={combine(buttons[variant],className)} />;
}

export function CampusCard({ as: Element = "section", variant = "panel", className, ...props }: ComponentPropsWithoutRef<"section"> & {
  as?: "section" | "article" | "li";
  variant?: keyof typeof cards;
}) {
  return <Element {...props} className={combine(cards[variant],className)} />;
}

export function CampusStatus({ as: Element = "p", variant = "caption", className, ...props }: ComponentPropsWithoutRef<"p"> & {
  as?: "p" | "span";
  variant?: keyof typeof statuses;
}) {
  return <Element {...props} className={combine(statuses[variant],className)} />;
}

/** Callers choose ordinary links or server-backed native forms and supply
 * the label. Nothing here interprets or exposes the paging cursor. */
export function CampusPager({ variant = "compact", className, ...props }: ComponentPropsWithoutRef<"nav"> & { variant?: keyof typeof pagers }) {
  return <nav {...props} className={combine(pagers[variant],className)} />;
}

/** Use a short, specific action name and a decorative Icon or Mark. */
export function CampusIconButton({ label, className, type = "button", ...props }:
  Omit<ComponentPropsWithoutRef<"button">, "aria-label"> & { label: string }) {
  return <button {...props} type={type} aria-label={label} className={combine("cp-icon-button", className)} />;
}

/** Native checkbox semantics for form choices, switch for immediately applied settings. */
export function CampusCheck({ label, kind = "checkbox", ...props }:
  Omit<ComponentPropsWithoutRef<"input">, "children" | "type" | "role"> & {
    label: string;
    kind?: "checkbox" | "switch";
  }) {
  return <label className="cp-check cp-label">
    <input {...props} type="checkbox" role={kind === "switch" ? "switch" : undefined} />
    <span>{label}</span>
  </label>;
}
