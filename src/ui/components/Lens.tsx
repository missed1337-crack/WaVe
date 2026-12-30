import type { JSX } from "react";
import { motion } from "framer-motion";
import { usePure } from "../shell/interfaceMode";
import { DURATION_MS, EASE, seconds } from "../motion";
import styles from "./Lens.module.css";

const SLIDE = { duration: seconds(DURATION_MS.base), ease: [...EASE.out] as [number, number, number, number] };

/** The thumb of the system design has a weight: it is drawn by a spring. */
const SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.9 } as const;

export function Lens({ group, value, radius, className }: { group: string; value: string; radius: number; className?: string }): JSX.Element {
  const pure = usePure();
  return (
    <motion.span
      layoutId={group}
      layoutDependency={value}
      aria-hidden="true"
      data-thumb=""
      className={className ? `${styles.lens} ${className}` : styles.lens}
      style={{ borderRadius: radius }}
      transition={pure ? SPRING : SLIDE}
    />
  );
}
