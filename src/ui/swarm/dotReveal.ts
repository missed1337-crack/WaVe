import { useLayoutEffect, useRef, type RefObject } from "react";
import { reducedEffectsNow } from "../effects";

const SHOWN_MS = 620;
/** With this radius the dots of a 14 px cell leave no gap between them. */
const CLOSED = "11px";

/** A new page comes through a sheet of dots that grow together. */
export function useDotReveal(box: RefObject<HTMLElement | null>, page: string): void {
  const shown = useRef(page);
  useLayoutEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    const element = box.current;
    if (!element?.animate || reducedEffectsNow()) return;
    element.dataset.dots = "";
    const growth = element.animate([{ "--page-dot": "0px" }, { "--page-dot": CLOSED }] as Keyframe[], {
      duration: SHOWN_MS,
      easing: "cubic-bezier(0.35, 0, 0.4, 1)",
    });
    const end = () => void delete element.dataset.dots;
    growth.onfinish = end;
    return () => {
      growth.cancel();
      end();
    };
  }, [box, page]);
}
