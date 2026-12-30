import type { JSX } from "react";
import { motion } from "framer-motion";
import styles from "./Lens.module.css";

/** It runs to its place and settles there with a small sway, as a drop would. */
const SLIDE = { type: "spring", stiffness: 460, damping: 32, mass: 0.85 } as const;

export function Lens({ group, value, radius, className }: { group: string; value: string; radius: number; className?: string }): JSX.Element {
  return (
    <motion.span
      layoutId={group}
      layoutDependency={value}
      aria-hidden="true"
      className={className ? `${styles.lens} ${className}` : styles.lens}
      style={{ borderRadius: radius }}
      transition={SLIDE}
    />
  );
}
