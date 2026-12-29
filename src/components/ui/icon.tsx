const paths = {
  profile: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2q0-5 8-5t8 5v2",
  events: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2Zm2-3v6m10-6v6M3 11h18m-13 5h2m4 0h2",
  fixtures: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 3v5l4 3-1.5 5h-5L8 11l4-3M8 11 4 9m12 2 4-2M9.5 16 7 19m7.5-3 2.5 3",
  results: "M7 3h10v7a5 5 0 0 1-10 0V3Zm0 2H3q0 7 5 7m9-7h4q0 7-5 7m-4 3v5m-4 1h8",
  opportunities: "M5 7h14q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V9q0-2 2-2Zm3 0V5q0-2 2-2h4q2 0 2 2v2M3 12q9 4 18 0m-9 1v3",
  moon: "M20.7 14A9 9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  notice: "M3 10v5h5l12 5V4L8 10Zm5 0v5m-3 0 2 6h3l-2-6",
  news: "M5 20h14q2 0 2-2V8h-4M5 20q-2 0-2-2V4h14v14q0 2 2 2M7 8h6m-6 4h6m-6 4h3",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  poll: "M4 21V11h3v10Zm7 0V3h3v18Zm7 0v-7h3v7Z",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg className="hub-icon" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
