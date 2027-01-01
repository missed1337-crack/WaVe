import { onPhone } from "@/coreOrigin";

export { liveUrl, onWeb } from "@/coreOrigin";

/** The page runs inside the Android app or on a phone in the browser: one phone-sized window, touch, no mouse and no window frame. */
export const phone = onPhone;

/** Starts the page from the beginning. */
export const reloadPage = (): void => window.location.reload();
