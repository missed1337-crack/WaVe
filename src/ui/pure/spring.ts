/** The spring of the design (pure.css) for animations that start in code. */
export const spring = (kind: "spring" | "bouncy" = "spring"): string =>
  getComputedStyle(document.documentElement).getPropertyValue(`--pure-${kind}`).trim() || "cubic-bezier(.2,.9,.25,1)";
