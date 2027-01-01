import { create } from "zustand";
import { EDITION } from "./agreement";

const KEY = "wave.agreement";

function accepted(): boolean {
  try {
    return Number(localStorage.getItem(KEY)) >= EDITION;
  } catch {
    return false;
  }
}

interface Legal {
  accepted: boolean;
  /** The whole text is open for reading. */
  reading: boolean;
}

export const useAgreement = create<Legal>(() => ({ accepted: accepted(), reading: false }));

export function acceptAgreement(): void {
  useAgreement.setState({ accepted: true });
  try {
    localStorage.setItem(KEY, String(EDITION));
  } catch {
    // storage blocked: it is asked again with the next start
  }
}

export const readAgreement = (): void => useAgreement.setState({ reading: true });
