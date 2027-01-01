/** The width at which the page takes its phone form. */
export const narrow = (): MediaQueryList => matchMedia("(width <= 900px)");

export const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;
