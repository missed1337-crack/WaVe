import { useEffect, useRef, useState, type CSSProperties, type JSX } from "react";
import { motion, AnimatePresence, useReducedMotion, type PanInfo } from "framer-motion";
import { useTranslation } from "../ports/i18n";
import { phone } from "../ports/platform";
import { Icon } from "../icons/Icon";
import { playIcon } from "../icons/iconMotion";
import type { IconName } from "../icons";
import { useStatusLine } from "./statusLine";
import { STICKY, useToastStore, visibleToast, type Toast, type ToastVariant } from "./toastStore";
import styles from "./Toaster.module.css";

/** The capsule grows out of its own sign, as the island of a phone does. */
const GROW = { type: "spring", stiffness: 420, damping: 27, mass: 0.8 } as const;

const AWAY_PX = 70;
const AWAY_SPEED = 420;
const LEARNED_KEY = "nuvo.toast.swiped";
/** The words about swiping are shown this many times at most, or until the first swipe. */
const LESSONS = 4;

const lessonsSeen = (): number => {
  try {
    return Number(localStorage.getItem(LEARNED_KEY)) || 0;
  } catch {
    return LESSONS;
  }
};
const learn = (count: number): void => {
  try {
    localStorage.setItem(LEARNED_KEY, String(count));
  } catch {
    // private storage off: the words simply come again
  }
};

/** Where a card let go flies off to: aside, up on a phone and down on a computer, where it came from. */
export function flyOff({ offset, velocity }: Pick<PanInfo, "offset" | "velocity">, up: boolean): { x: number; y: number } | null {
  if (Math.abs(offset.x) >= Math.abs(offset.y)) {
    if (Math.abs(offset.x) < AWAY_PX && Math.abs(velocity.x) < AWAY_SPEED) return null;
    return { x: (offset.x || velocity.x) > 0 ? 480 : -480, y: 0 };
  }
  const along = up ? -offset.y : offset.y;
  const speed = up ? -velocity.y : velocity.y;
  return along > 0 && (along > AWAY_PX / 2 || speed > AWAY_SPEED) ? { x: 0, y: up ? -140 : 140 } : null;
}

const NAMES: Partial<Record<ToastVariant, IconName>> = { success: "check", checkmark: "check", error: "warning", loader: "download", loading: "download" };

/** The sign of the message in a ring: the ring runs out with the time that is left, or fills with the work. */
function Glyph({ toast, paused }: { toast: Toast; paused: boolean }): JSX.Element {
  const glyph = useRef<HTMLSpanElement>(null);
  const waits = toast.variant === "loader" || toast.variant === "loading";
  useEffect(() => {
    const timer = setTimeout(() => glyph.current?.querySelectorAll("svg[data-icon]").forEach(playIcon), 260);
    return () => clearTimeout(timer);
  }, [toast.id, toast.variant]);
  const ring = toast.progress !== undefined ? "work" : waits ? "wait" : toast.duration < STICKY && !paused ? "time" : null;
  const style = ring === "work" ? { strokeDashoffset: 1 - Math.min(1, Math.max(0, toast.progress!)) } : ring === "time" ? { animationDuration: `${toast.duration}ms` } : undefined;
  return (
    <span ref={glyph} className={styles.glyph} data-variant={toast.variant === "checkmark" ? "success" : toast.variant}>
      {ring ? (
        <svg className={styles.ring} viewBox="0 0 44 44" aria-hidden="true" data-ring={ring}>
          <circle cx="22" cy="22" r="20" />
          <circle cx="22" cy="22" r="20" pathLength={1} style={style} />
        </svg>
      ) : null}
      <Icon name={NAMES[toast.variant] ?? "info"} size={20} />
    </span>
  );
}

export function Toaster(): JSX.Element {
  const queue = useToastStore((state) => state.queue);
  const toast = visibleToast(queue);
  const [hoveredId, setHoveredId] = useState<string | number | null>(null);
  const [held, setHeld] = useState(false);
  const paused = toast !== null && (hoveredId === toast.id || held);
  const still = useReducedMotion() === true;
  const { t } = useTranslation();
  const [away, setAway] = useState({ x: 0, y: phone ? -30 : 4 });
  const [lesson, setLesson] = useState(false);

  useEffect(() => useToastStore.getState().listen(), []);
  useStatusLine();

  const id = toast?.id;
  const duration = toast?.duration ?? STICKY;
  useEffect(() => {
    if (id === undefined || duration >= STICKY || paused) return;
    const timer = setTimeout(() => useToastStore.getState().dismiss(id), duration);
    return () => clearTimeout(timer);
  }, [id, duration, paused]);

  useEffect(() => {
    if (id === undefined) return;
    setHeld(false);
    setAway({ x: 0, y: phone ? -30 : 4 });
    const seen = lessonsSeen();
    setLesson(seen < LESSONS);
    if (seen < LESSONS) learn(seen + 1);
  }, [id]);

  return (
    <div className={styles.stage}>
      {/* the messages that wait their turn look out from behind this one */}
      {queue.slice(1, 3).map((waiting, at) => (
        <span key={waiting.id} className={styles.behind} style={{ "--at": at + 1 } as CSSProperties} />
      ))}
      <AnimatePresence initial={false} custom={away}>
        {toast ? (
          <motion.div
            key={toast.id}
            data-toast
            data-no-window-drag
            role={toast.variant === "error" ? "alert" : "status"}
            className={styles.card}
            data-kind={toast.variant}
            data-held={held ? "" : undefined}
            variants={{
              out: (to: { x: number; y: number }) => (still ? { opacity: 0, transition: { duration: 0.12 } } : { opacity: 0, ...to, transition: { duration: 0.2, ease: "easeIn" } }),
            }}
            initial={still ? { opacity: 0 } : { opacity: 0, y: phone ? -44 : 40, scaleX: 0.3, scaleY: 0.7, filter: "blur(10px)" }}
            animate={{ opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, filter: "blur(0px)", transition: still ? { duration: 0.12 } : GROW }}
            exit="out"
            drag
            dragDirectionLock
            dragSnapToOrigin
            dragMomentum={false}
            dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
            dragElastic={{ left: 0.9, right: 0.9, top: phone ? 0.9 : 0.1, bottom: phone ? 0.1 : 0.9 }}
            onDragStart={() => setHeld(true)}
            onDragEnd={(_event, info) => {
              setHeld(false);
              const to = flyOff(info, phone);
              if (!to) return;
              learn(LESSONS);
              setAway(to);
              useToastStore.getState().dismiss(toast.id);
            }}
            onMouseEnter={() => setHoveredId(toast.id)}
            onMouseLeave={() => setHoveredId(null)}
          >
            <Glyph toast={toast} paused={paused} />
            <span className={styles.text}>
              <span className={styles.message}>{toast.message}</span>
              {toast.description ? <span className={styles.description}>{toast.description}</span> : null}
              {lesson ? <span className={styles.lesson}>{t("ui.toast.swipe")}</span> : null}
            </span>
            {toast.later || toast.action ? (
              <span className={styles.actions}>
                {toast.later ? (
                  <button
                    type="button"
                    className={styles.later}
                    onClick={() => {
                      toast.later?.onClick();
                      useToastStore.getState().dismiss(toast.id);
                    }}
                  >
                    {toast.later.label}
                  </button>
                ) : null}
                {toast.action ? (
                  <button
                    type="button"
                    className={styles.action}
                    onClick={() => {
                      toast.action?.onClick();
                      useToastStore.getState().dismiss(toast.id);
                    }}
                  >
                    {toast.action.label}
                  </button>
                ) : null}
              </span>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
