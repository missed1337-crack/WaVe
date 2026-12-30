import { phone } from "./platform";

/** "tick" for a choice that moves on, "press" for a switch or a tab, "done" for something that has happened. */
export type Touch = "tick" | "press" | "done";

const PULSES: Record<Touch, number | number[]> = { tick: 4, press: 9, done: [9, 45, 14] };

/** A short answer of the phone to the finger; a device without a motor stays silent. */
export function haptic(kind: Touch): void {
  if (!phone) return;
  const native = window.nuvoShell?.haptic;
  if (native) return native(kind);
  try {
    navigator.vibrate?.(PULSES[kind]);
  } catch {
    /* some browsers refuse before the first touch */
  }
}
