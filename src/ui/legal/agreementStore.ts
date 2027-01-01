import { create } from "zustand";
import { EDITION } from "./agreement";
import type { Paper } from "./papers";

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
  /** The paper that is open for reading. */
  reading: Paper | null;
}

export const useAgreement = create<Legal>(() => ({ accepted: accepted(), reading: null }));

export function acceptAgreement(): void {
  useAgreement.setState({ accepted: true });
  try {
    localStorage.setItem(KEY, String(EDITION));
  } catch {
    // storage blocked: it is asked again with the next start
  }
}

export const readPaper = (reading: Paper): void => useAgreement.setState({ reading });
