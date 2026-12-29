import type { ComponentPropsWithoutRef, ReactNode } from "react";

type DeskProps = ComponentPropsWithoutRef<"main"> & {
  area: "admin" | "review" | "publisher";
  width?: "reading" | "wide";
};

/** Styling only. Callers supply their own scoped header and authorized actions. */
export function DeskShell({ area, width = "reading", className = "", children, ...props }: DeskProps) {
  return <main {...props} data-desk={area} className={("cp-desk " + className).trim()}>
    <div className="desk-content" data-width={width}>{children}</div>
  </main>;
}

/** Two related columns of facts. Keep both native headers visible at any zoom. */
export function DeskTable({ caption, headings, rows }: Readonly<{
  caption: string;
  headings: readonly [string, string];
  rows: readonly Readonly<{ label: string; value: ReactNode }>[];
}>) {
  return <table className="desk-table">
    <caption className="sr-only">{caption}</caption>
    <thead><tr>
      <th scope="col">{headings[0]}</th>
      <th scope="col">{headings[1]}</th>
    </tr></thead>
    <tbody>{rows.map(({ label, value }) => <tr key={label}>
      <th scope="row">{label}</th>
      <td>{value}</td>
    </tr>)}</tbody>
  </table>;
}
