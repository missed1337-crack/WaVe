/** How pictures of the user's own are written down: the port of the Android page may change between runs. */
export const STORED_ORIGIN = "nuvo-core://local";

/** The Android app shows this page from a loopback server that also answers for nuvo-core. */
export const onAndroid = typeof window !== "undefined" && "nuvoNative" in window && location.protocol === "http:";

/** The website: a browser tab, and a core on the server for each visitor (core/crates/web). */
export const onWeb = import.meta.env.WAVE_WEB === true;

const touch = () => matchMedia("(pointer: coarse)").matches;
const narrow = () => Math.min(innerWidth, screen.width) < 700;

/** One narrow window worked by a finger: the Android app, or the website on a phone. */
export const onPhone = onAndroid || (onWeb && (touch() || narrow()));

/** A computer's window made wide or narrow gets the other layout at the next quiet moment. */
export const outgrown = () => !touch() && narrow() !== onPhone;

export const CORE_ORIGIN = onAndroid ? location.origin : onWeb ? `${location.origin}/core` : STORED_ORIGIN;

export function liveUrl(stored: string): string {
  return CORE_ORIGIN !== STORED_ORIGIN && stored.startsWith(`${STORED_ORIGIN}/`) ? CORE_ORIGIN + stored.slice(STORED_ORIGIN.length) : stored;
}
