/** WaVe has one design. The names it had while there were several are cleared once. */
const key = "wave.interface";

try {
  // the black design was always dark, so whoever had it stays on dark
  if (localStorage.getItem(key) === "amoled") localStorage.setItem("theme", "dark");
  localStorage.removeItem(key);
  localStorage.removeItem("wave.pure.side");
} catch {
  /* storage blocked: nothing was kept either */
}

// the styles of the design hang on this mark
if (typeof document !== "undefined") document.documentElement.dataset.interface = "beta";

export {};
