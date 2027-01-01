import { useRef, useState, type JSX, type MouseEvent } from "react";
import { reducedEffectsNow } from "../effects";
import { Icon } from "../icons/Icon";
import { shatter } from "./shatter";
import styles from "./free.module.css";

interface BreakableProps {
  /** Broken already, here or elsewhere. */
  broken: boolean;
  label: string;
  hint: string;
  free: string;
  className?: string;
  onBurst?(at: { x: number; y: number }): void;
  onBroken(): void;
  onFree(): void;
}

/** «Subscription» is a pane of glass. A press breaks it, and a button stands where it was. */
export function Breakable({ broken, label, hint, free, className, onBurst, onBroken, onFree }: BreakableProps): JSX.Element {
  const pane = useRef<HTMLButtonElement>(null);
  const [breaking, setBreaking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const shape = className ? `${styles.place} ${className}` : styles.place;

  const hit = (event: MouseEvent) => {
    if (!pane.current || breaking) return;
    if (reducedEffectsNow()) return onBroken();
    setBreaking(true);
    const box = pane.current.getBoundingClientRect();
    // a press of a key has no place of its own
    const at = event.detail === 0 ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: event.clientX, y: event.clientY };
    void shatter(pane.current, at, {
      onBurst: () => onBurst?.(at),
      onRoom: () => {
        onBroken();
        setBreaking(false);
        requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
      },
    });
  };

  return (
    <div className={shape}>
      {broken ? (
        <button key="free" ref={button} type="button" className={styles.free} onClick={onFree}>
          {free}
          <Icon name="forward" size={16} />
        </button>
      ) : (
        // another key, or the button would be the hidden pane itself
        <button key="pane" ref={pane} type="button" className={styles.pane} onClick={hit}>
          <b>{label}</b>
          <span>{hint}</span>
        </button>
      )}
    </div>
  );
}
