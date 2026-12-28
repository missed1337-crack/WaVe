import { useEffect, useState, type JSX } from "react";
import { motion, AnimatePresence, useReducedMotion, type PanInfo } from "framer-motion";
import { useTranslation } from "../ports/i18n";
import { phone } from "../ports/platform";
import { Icon } from "../icons/Icon";
import { useStatusLine } from "./statusLine";
import { STICKY, useToastStore, visibleToast, type ToastVariant } from "./toastStore";
import styles from "./Toaster.module.css";

const EASE_OUT = [0.2, 0.7, 0.2, 1] as const;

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

// work with a known end shows its line instead of a spinner, so nothing spins for minutes
function Glyph({ variant, measured }: { variant: ToastVariant; measured: boolean }): JSX.Element {
  if (variant === "loader" || variant === "loading") {
    return measured ? (
      <span className={styles.glyph}>
        <Icon name="download" size={16} />
      </span>
    ) : (
      <span className={styles.spinner} data-variant="loader" />
    );
  }
  const name = variant === "success" || variant === "checkmark" ? "check" : variant === "error" ? "warning" : "info";
  return (
    <span className={styles.glyph} data-variant={variant === "checkmark" ? "success" : variant}>
      <Icon name={name} size={16} />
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
      <AnimatePresence initial={false} custom={away}>
        {toast ? (
          <motion.div
            key={toast.id}
            data-toast
            data-no-window-drag
            role={toast.variant === "error" ? "alert" : "status"}
            className={styles.card}
            data-action={toast.action ? "" : undefined}
            data-progress={toast.progress !== undefined ? "" : undefined}
            data-held={held ? "" : undefined}
            variants={{
              out: (to: { x: number; y: number }) => (still ? { opacity: 0, transition: { duration: 0.12 } } : { opacity: 0, ...to, transition: { duration: 0.2, ease: "easeIn" } }),
            }}
            initial={still ? { opacity: 0 } : { opacity: 0, y: phone ? -30 : 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.26, ease: EASE_OUT } }}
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
            <Glyph variant={toast.variant} measured={toast.progress !== undefined} />
            <span className={styles.text}>
              <span className={styles.message}>{toast.message}</span>
              {toast.description ? (
                <>
                  <span aria-hidden="true" className={styles.dot}>
                    ·
                  </span>
                  <span className={styles.description} title={toast.description}>
                    {toast.description}
                  </span>
                </>
              ) : null}
              {lesson ? <span className={styles.lesson}>{t("ui.toast.swipe")}</span> : null}
            </span>
            <span className={styles.grip} aria-hidden="true" />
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
            {toast.progress !== undefined ? (
              <span className={styles.progress} style={{ transform: `scaleX(${Math.min(1, Math.max(0, toast.progress))})` }} />
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
