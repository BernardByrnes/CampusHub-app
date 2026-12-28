/** Decoration only. The live confirmation or result remains the source of truth. */
export function Celebration() {
  return <span className="confetti" aria-hidden="true">
    {Array.from({length: 16}, (_, i) =>
      <i key={i} style={{
        left: (5 + i * 6) + "%",
        rotate: (i * 67) + "deg",
        animationDelay: ((i * 43) % 180) + "ms",
        animationDuration: (670 + (i * 71) % 360) + "ms",
      }} />
    )}
  </span>;
}
