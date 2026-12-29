const ASKED = "nuvo.taste.asked.1";
/** After this many refusals the question does not come back. */
const MOST_LATER = 3;

function read(): number {
  try {
    return Number(localStorage.getItem(ASKED)) || 0;
  } catch {
    // it could not be remembered, so the question would never end
    return MOST_LATER;
  }
}

function write(value: number): void {
  try {
    localStorage.setItem(ASKED, String(value));
  } catch {
    // storage blocked: it is not asked at all
  }
}

export const tasteWanted = (): boolean => read() < MOST_LATER;
export const markTasteAsked = (): void => write(MOST_LATER);
export const markTasteLater = (): void => write(read() + 1);
