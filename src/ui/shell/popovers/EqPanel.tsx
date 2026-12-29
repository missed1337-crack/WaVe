import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type JSX, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Icon } from "../../icons/Icon";
import { useReducedEffects } from "../../effects";
import { useTranslation } from "../../ports/i18n";
import { usePlayerStore } from "../../ports/player";
import {
  applyTempo, TEMPO_PRESETS,
  BUILT_IN_PRESETS,
  clampGain,
  EQ_FREQUENCIES,
  EQ_MAX_DB,
  EQ_MIN_DB,
  presetNameFor,
  profileGains,
  selectArtist,
  snapGain,
  subscribeSpectrum,
  useSoundStore,
  type BuiltInPreset,
  type EqGains,
  type Profile,
  type ProfileScope,
} from "../../ports/sound";
import { LabeledSwitch, PanelChip, Switch } from "./controls";
import { PresetCurve, PresetGrid, PresetTile } from "./PresetTile";
import { bandX, throughBands } from "./eqCurve";
import styles from "./EqPanel.module.css";
import popover from "./popovers.module.css";
import { BACK_WAVE, CALM_WAVE, FRONT_WAVE, follow, shapeBands, wavePath } from "./spectrumWave";

const linkedTempo = { sped_up:"spedUp", slowed:"slowed", slowed_reverb:"slowedReverb", nightcore:"nightcore", daycore:"daycore" } as const;
const PRESET_KEYS = Object.keys(BUILT_IN_PRESETS) as BuiltInPreset[];
const PLOT_HEIGHT = 128;
// keeps a handle at +12 or -12 dB fully inside the plot
const PLOT_PAD = 10;
// the path is drawn in a 1000-wide box stretched to the panel; strokes keep their width
const VIEW_WIDTH = 1000;
const MAX_PRESET_NAME = 32;

const yOf = (db: number) => PLOT_PAD + ((EQ_MAX_DB - Math.min(EQ_MAX_DB, Math.max(EQ_MIN_DB, db))) / (EQ_MAX_DB - EQ_MIN_DB)) * (PLOT_HEIGHT - PLOT_PAD * 2);
const bandLabel = (hz: number) => (hz >= 1000 ? `${hz / 1000}k` : String(hz));
const percentX = (index: number) => `${(bandX(index, EQ_FREQUENCIES.length) * 100).toFixed(3)}%`;
// how far down the track a value stands, 0 at +12 dB and 100 at -12 dB
const percentY = (db: number) => ((EQ_MAX_DB - Math.min(EQ_MAX_DB, Math.max(EQ_MIN_DB, db))) / (EQ_MAX_DB - EQ_MIN_DB)) * 100;
// a tip over a handle this close to the top would leave the plot, so it hangs under the handle instead
const TIP_FLIP_Y = 34;
const shortDb = (db: number) => `${db > 0 ? "+" : ""}${Number(db.toFixed(1))}`;
const formatDb = (db: number) => `${db > 0 ? "+" : ""}${db.toFixed(1)}`;

type View = "curve" | "sliders";
const VIEW_KEY = "wave.eq.view";

function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === "sliders" ? "sliders" : "curve";
  } catch {
    return "curve";
  }
}

function curvePaths(gains: EqGains): { line: string; area: string } {
  const points = throughBands(gains).map(({ x, db }) => `${(x * VIEW_WIDTH).toFixed(1)},${yOf(db).toFixed(1)}`);
  const line = `M${points.join("L")}`;
  const zero = yOf(0).toFixed(1);
  return { line, area: `${line}L${VIEW_WIDTH},${zero}L0,${zero}Z` };
}

function useSpectrum(shown: boolean): {
  frontRef: RefObject<SVGPathElement | null>;
  backRef: RefObject<SVGPathElement | null>;
  clipRef: RefObject<HTMLSpanElement | null>;
} {
  const frontRef = useRef<SVGPathElement>(null);
  const backRef = useRef<SVGPathElement>(null);
  const clipRef = useRef<HTMLSpanElement>(null);
  const levels = useRef({ target: new Float32Array(0), front: new Float32Array(0), back: new Float32Array(0) });
  const playing = usePlayerStore((state) => state.status === "playing");
  const reduced = useReducedEffects();
  useEffect(() => {
    if (!shown) return;
    const span = PLOT_HEIGHT - PLOT_PAD * 3;
    // frames arrive every animation frame, so they go straight to the DOM; once paused the waves sink and the subscription ends
    try {
      const stop = subscribeSpectrum((frame) => {
        const wave = levels.current;
        if (wave.target.length !== frame.bands.length) {
          wave.target = new Float32Array(frame.bands.length);
          wave.front = new Float32Array(frame.bands.length);
          wave.back = new Float32Array(frame.bands.length);
        }
        shapeBands(frame.bands, wave.target);
        const target = playing ? wave.target : null;
        const front = reduced && playing ? CALM_WAVE : FRONT_WAVE;
        const frontDone = follow(wave.front, target, front);
        const backDone = follow(wave.back, target, playing ? (reduced ? CALM_WAVE : BACK_WAVE) : FRONT_WAVE);
        frontRef.current?.setAttribute("d", wavePath(wave.front, VIEW_WIDTH, PLOT_HEIGHT, span));
        backRef.current?.setAttribute("d", wavePath(wave.back, VIEW_WIDTH, PLOT_HEIGHT, span));
        clipRef.current?.toggleAttribute("data-on", playing && frame.clip);
        if (!playing && frontDone && backDone) stop();
      });
      return stop;
    } catch {
      return undefined;
    }
  }, [playing, reduced, shown]);
  return { frontRef, backRef, clipRef };
}

type Naming = { mode: "save" } | { mode: "rename"; name: string };

export function EqHeader(): JSX.Element {
  const { t } = useTranslation();
  const enabled = useSoundStore((state) => state.eqEnabled);
  const autoGain = useSoundStore((state) => state.autoGain);
  const bypass = useSoundStore((state) => state.bypass);
  const store = useSoundStore.getState();
  return (
    <div className={styles.header}>
      <PanelChip pressed={autoGain} title={t("sound.auto_gain_hint")} onClick={() => store.setAutoGain(!autoGain)}>
        {t("sound.auto_gain")}
      </PanelChip>
      <PanelChip pressed={bypass} onClick={() => store.setBypass(!bypass)}>
        {t("sound.compare")}
      </PanelChip>
      <span className={styles.divider} aria-hidden="true" />
      <Switch label={t("sound.title")} checked={enabled} onChange={(on) => useSoundStore.getState().setEnabled(on)} />
    </div>
  );
}

export function EqPanel(): JSX.Element {
  const { t, locale } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState(readView);
  const enabled = useSoundStore((state) => state.eqEnabled);
  const bypass = useSoundStore((state) => state.bypass);
  const gains = useSoundStore((state) => state.gains);
  const presetName = useSoundStore((state) => state.presetName);
  const customPresets = useSoundStore((state) => state.customPresets);
  const byTrack = useSoundStore((state) => state.byTrack);
  const byArtist = useSoundStore((state) => state.byArtist);
  const trackId = usePlayerStore((state) => state.currentTrack?.id ?? null);
  const artist = usePlayerStore(selectArtist);
  const [dragBand, setDragBand] = useState<number | null>(null);
  const [focusBand, setFocusBand] = useState<number | null>(null);
  const [hoverBand, setHoverBand] = useState<number | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [draftName, setDraftName] = useState("");
  const spectrum = useSpectrum(view === "curve");
  const waveFill = `eq-wave-${useId().replace(/[^\w-]/g, "")}`;

  useEffect(
    () => () => {
      if (useSoundStore.getState().bypass) useSoundStore.getState().setBypass(false);
    },
    [],
  );

  const trackProfile = trackId !== null ? byTrack[trackId] : undefined;
  const artistProfile = artist !== null ? byArtist[artist.toLowerCase()] : undefined;
  const scope: { kind: ProfileScope; key: string } | null =
    trackProfile !== undefined && trackId !== null
      ? { kind: "track", key: trackId }
      : artistProfile !== undefined && artist !== null
        ? { kind: "artist", key: artist }
        : null;
  const activeProfile = trackProfile ?? artistProfile;
  const shownGains = activeProfile === undefined ? gains : profileGains(activeProfile, customPresets);
  const preferred = typeof activeProfile === "string" ? activeProfile : activeProfile === undefined ? presetName : "custom";
  const shownPreset = presetNameFor(shownGains, preferred, customPresets);
  const shownProfile: Profile = activeProfile ?? (presetName !== "custom" ? presetName : gains);

  const curve = useMemo(() => curvePaths(shownGains), [shownGains]);

  const edit = (change: () => void) => {
    const store = useSoundStore.getState();
    if (!store.eqEnabled) store.setEnabled(true);
    if (store.bypass) store.setBypass(false);
    change();
  };

  const commitGains = (next: EqGains) =>
    edit(() => {
      const store = useSoundStore.getState();
      if (!scope) return store.setGains(next);
      const clamped = next.map(clampGain);
      const name = presetNameFor(clamped, shownPreset, customPresets);
      store.setProfile(scope.kind, scope.key, name === "custom" ? clamped : name);
    });

  const setBand = (index: number, db: number) => {
    const next = [...shownGains];
    next[index] = db;
    commitGains(next);
  };

  const choosePreset = (name: string) =>
    edit(() => {
      const store = useSoundStore.getState();
      if (scope) store.setProfile(scope.kind, scope.key, name);
      else store.applyPreset(name);
      if (Object.hasOwn(linkedTempo, name)) applyTempo(TEMPO_PRESETS[linkedTempo[name as keyof typeof linkedTempo]]);
      else if (Object.hasOwn(linkedTempo, shownPreset) || name === "flat") applyTempo(TEMPO_PRESETS.normal);
      setExpanded(false);
    });

  const remember = (kind: ProfileScope, key: string | null, on: boolean) => {
    if (key === null) return;
    const store = useSoundStore.getState();
    if (on) store.setProfile(kind, key, shownProfile);
    else store.forget(kind, key);
  };

  const cleanName = draftName.trim().slice(0, MAX_PRESET_NAME);
  const renaming = naming?.mode === "rename" ? naming.name : null;
  const reserved = ["custom", t("sound.custom"), ...PRESET_KEYS, ...PRESET_KEYS.map((key) => t(`sound.presets.${key}`)), ...Object.keys(customPresets)];
  const nameTaken =
    cleanName !== "" && cleanName.toLowerCase() !== renaming?.toLowerCase() && reserved.some((name) => name.toLowerCase() === cleanName.toLowerCase());

  const closeNaming = () => {
    setNaming(null);
    setDraftName("");
  };

  const submitName = () => {
    if (cleanName === "") return closeNaming();
    if (nameTaken || !naming) return;
    const store = useSoundStore.getState();
    if (naming.mode === "rename") {
      store.renameCustomPreset(naming.name, cleanName);
    } else if (scope) {
      store.saveCustomPreset(cleanName, shownGains);
      store.setProfile(scope.kind, scope.key, cleanName);
    } else {
      store.saveCustomPreset(cleanName);
    }
    closeNaming();
  };

  const chooseView = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // storage blocked: the choice lasts while the panel is open
    }
  };

  // a press anywhere on the track takes the knob there; on the knob itself it only holds it
  const onTrackDown = (index: number) => (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.focus({ preventScroll: true });
    target.setPointerCapture(event.pointerId);
    const track = target.getBoundingClientRect();
    if (track.height === 0) return;
    const at = (y: number) => EQ_MAX_DB - ((y - track.top) / track.height) * (EQ_MAX_DB - EQ_MIN_DB);
    const held = (event.target as Element).hasAttribute("data-knob") ? shownGains[index] - at(event.clientY) : 0;
    const take = (from: { clientY: number; shiftKey: boolean }) => setBand(index, snapGain(at(from.clientY) + held, from.shiftKey));
    setDragBand(index);
    if (held === 0) take(event);
    const up = () => {
      setDragBand(null);
      target.removeEventListener("pointermove", take);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", take);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };

  const onHandleDown = (index: number) => (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const startY = event.clientY;
    const startDb = shownGains[index];
    const usable = PLOT_HEIGHT - PLOT_PAD * 2;
    setDragBand(index);
    const target = event.currentTarget;
    const move = (moveEvent: globalThis.PointerEvent) => {
      const deltaDb = ((startY - moveEvent.clientY) / usable) * (EQ_MAX_DB - EQ_MIN_DB);
      setBand(index, snapGain(startDb + deltaDb, moveEvent.shiftKey));
    };
    const up = () => {
      setDragBand(null);
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };

  const onHandleKey = (index: number) => (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 0.1 : 0.5;
    const moves: Record<string, number> = {
      ArrowUp: shownGains[index] + step,
      ArrowRight: shownGains[index] + step,
      ArrowDown: shownGains[index] - step,
      ArrowLeft: shownGains[index] - step,
      PageUp: shownGains[index] + 3,
      PageDown: shownGains[index] - 3,
      Home: 0,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    setBand(index, snapGain(moves[event.key], event.shiftKey));
  };

  const shownBand = dragBand ?? hoverBand ?? focusBand;
  const lastBand = useRef(0);
  if (shownBand !== null) lastBand.current = shownBand;
  const tipBand = lastBand.current;
  const tipY = yOf(shownGains[tipBand]);
  const bandName = (hz: number) => t(`ui.eq.bands.${hz}`);
  const live = enabled && !bypass;
  const sliderProps = (hz: number, index: number) => ({
    role: "slider",
    tabIndex: 0,
    "aria-label": `${bandName(hz)}, ${hz >= 1000 ? t("sound.khz", { value: hz / 1000 }) : t("sound.hz", { value: hz })}`,
    "aria-orientation": "vertical" as const,
    "aria-valuemin": EQ_MIN_DB,
    "aria-valuemax": EQ_MAX_DB,
    "aria-valuenow": shownGains[index],
    "aria-valuetext": `${formatDb(shownGains[index])} dB`,
    "data-active": dragBand === index ? "" : undefined,
    onKeyDown: onHandleKey(index),
    onDoubleClick: () => setBand(index, 0),
  });

  return (
    <div className={popover.panel}>
      <div className={styles.eq} data-off={live ? undefined : ""} data-dragging={dragBand !== null ? "" : undefined}>
        {view === "sliders" ? (
          <div className={styles.sliders} role="group" aria-label={t("ui.eq.view_sliders")}>
            {EQ_FREQUENCIES.map((hz, index) => (
              <div key={hz} className={styles.column} title={bandName(hz)}>
                <strong data-zero={shownGains[index] === 0 ? "" : undefined} aria-hidden="true">
                  {shortDb(shownGains[index])}
                </strong>
                <div {...sliderProps(hz, index)} className={styles.track} onPointerDown={onTrackDown(index)}>
                  <span
                    className={styles.fill}
                    style={{ top: `${Math.min(50, percentY(shownGains[index]))}%`, bottom: `${100 - Math.max(50, percentY(shownGains[index]))}%` }}
                  />
                  <span data-knob="" className={styles.knob} style={{ top: `${percentY(shownGains[index])}%` }} />
                </div>
                <span className={styles.hz} aria-hidden="true">
                  {bandLabel(hz)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className={styles.plot} role="group" aria-label={t("ui.eq.curve")}>
              <svg className={styles.waves} viewBox={`0 0 ${VIEW_WIDTH} ${PLOT_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id={waveFill} gradientUnits="userSpaceOnUse" x1="0" y1={PLOT_PAD} x2="0" y2={PLOT_HEIGHT}>
                    <stop offset="0" className={styles.waveTop} />
                    <stop offset="1" className={styles.waveBottom} />
                  </linearGradient>
                </defs>
                <path ref={spectrum.backRef} className={styles.waveBack} fill={`url(#${waveFill})`} />
                <path ref={spectrum.frontRef} className={styles.waveFront} fill={`url(#${waveFill})`} />
              </svg>
              <svg className={styles.curve} viewBox={`0 0 ${VIEW_WIDTH} ${PLOT_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
                <path className={styles.area} style={{ d: `path("${curve.area}")` } as CSSProperties} />
                <path className={styles.line} style={{ d: `path("${curve.line}")` } as CSSProperties} />
              </svg>
              <span className={styles.zero} style={{ top: Math.round(yOf(0)) }} aria-hidden="true" />
              {EQ_FREQUENCIES.map((hz, index) => (
                <div
                  key={hz}
                  {...sliderProps(hz, index)}
                  className={styles.handle}
                  style={{ left: percentX(index), translate: `-50% calc(-50% + ${yOf(shownGains[index]).toFixed(1)}px)` }}
                  onPointerDown={onHandleDown(index)}
                  onPointerEnter={() => setHoverBand(index)}
                  onPointerLeave={() => setHoverBand(null)}
                  onFocus={() => setFocusBand(index)}
                  onBlur={() => setFocusBand(null)}
                />
              ))}
              <span ref={spectrum.clipRef} className={styles.clip} role="img" aria-label={t("ui.eq.clip")} title={t("ui.eq.clip")} />
              <span
                className={styles.tip}
                aria-hidden="true"
                data-on={shownBand !== null ? "" : undefined}
                data-below={tipY < TIP_FLIP_Y ? "" : undefined}
                style={{ left: percentX(tipBand), top: `${tipY.toFixed(1)}px` }}
              >
                {bandName(EQ_FREQUENCIES[tipBand])}
              </span>
            </div>
            <div className={styles.bands} aria-hidden="true">
              {EQ_FREQUENCIES.map((hz, index) => (
                <span key={hz} className={styles.band} style={{ left: percentX(index) }}>
                  {bandLabel(hz)}
                  <strong>{shortDb(shownGains[index])}</strong>
                </span>
              ))}
            </div>
          </>
        )}
      </div>
      <div className={styles.under}>
      <button type="button" className={styles.presetToggle} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <svg width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M2 4h14M2 9h14M2 14h14"/></svg>
        {locale === "ru" ? "Пресеты" : "Presets"}
        <span>{shownPreset === "custom" ? t("sound.custom") : PRESET_KEYS.includes(shownPreset as BuiltInPreset) ? t(`sound.presets.${shownPreset as BuiltInPreset}`) : shownPreset}</span>
        <small>{locale === "ru" ? "дБ" : "dB"}</small>
      </button>
      <div className={styles.views}>
        {(["curve", "sliders"] as const).map((kind) => (
          <button key={kind} type="button" aria-label={t(`ui.eq.view_${kind}`)} title={t(`ui.eq.view_${kind}`)} aria-pressed={view === kind} onClick={() => chooseView(kind)}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
              <path d={kind === "curve" ? "M2 6c4 0 4 7 7 7s3-9 7-9" : "M4 3v12M9 3v12M14 3v12M2.5 7h3M7.5 11h3M12.5 6h3"} />
            </svg>
          </button>
        ))}
      </div>
      </div>
      <PresetGrid className={styles.presets} hidden={!expanded && !naming}>
        {shownPreset === "custom" ? (
          <PresetTile label={t("sound.custom")} pressed>
            <PresetCurve gains={shownGains} />
          </PresetTile>
        ) : null}
        {PRESET_KEYS.map((key) => (
          <PresetTile key={key} label={t(`sound.presets.${key}`)} pressed={shownPreset === key} onClick={() => choosePreset(key)}>
            <PresetCurve gains={BUILT_IN_PRESETS[key]} />
          </PresetTile>
        ))}
        {Object.keys(customPresets).map((name) => (
          <span key={name} className={styles.ownChip} data-pressed={shownPreset === name || renaming === name ? "" : undefined}>
            <button type="button" aria-pressed={shownPreset === name} className={styles.ownName} onClick={() => choosePreset(name)}>
              {name}
            </button>
            <button
              type="button"
              aria-label={t("sound.rename_preset", { name })}
              className={styles.ownIcon}
              onClick={() => setNaming({ mode: "rename", name })}
            >
              <Icon name="edit" size={14} />
            </button>
            <button
              type="button"
              aria-label={t("sound.delete_preset", { name })}
              className={styles.ownIcon}
              onClick={() => useSoundStore.getState().deleteCustomPreset(name)}
            >
              <Icon name="close" size={14} />
            </button>
          </span>
        ))}
        <div className={styles.save} data-naming={naming ? "" : undefined}>
          {naming ? (
            <>
              {nameTaken ? (
                <span role="alert" className={styles.taken}>
                  {t("sound.name_taken")}
                </span>
              ) : null}
              <input
                autoFocus
                className={styles.name}
                data-taken={nameTaken ? "" : undefined}
                value={draftName}
                maxLength={MAX_PRESET_NAME}
                placeholder={t("sound.preset_name")}
                aria-label={naming.mode === "rename" ? t("sound.rename_preset", { name: naming.name }) : t("sound.preset_name")}
                aria-invalid={nameTaken}
                onChange={(event) => setDraftName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") submitName();
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    closeNaming();
                  }
                }}
                onBlur={closeNaming}
              />
              <button
                type="button"
                className={styles.confirm}
                aria-label={t("sound.save_preset")}
                disabled={cleanName === "" || nameTaken}
                // the field must not lose focus first: that would close it
                onPointerDown={(event) => event.preventDefault()}
                onClick={submitName}
              >
                <Icon name="check" size={16} />
              </button>
            </>
          ) : (
            <button type="button" className={styles.saveChip} onClick={() => setNaming({ mode: "save" })}>
              <Icon name="add" size={14} />
              {t("sound.save_preset")}
            </button>
          )}
        </div>
      </PresetGrid>
      <div className={popover.remember}>
        <LabeledSwitch
          label={t("sound.remember_track")}
          checked={trackProfile !== undefined}
          disabled={trackId === null}
          onChange={(on) => remember("track", trackId, on)}
        />
        <LabeledSwitch
          label={t("sound.remember_artist")}
          checked={artistProfile !== undefined}
          disabled={artist === null}
          onChange={(on) => remember("artist", artist, on)}
        />
      </div>
    </div>
  );
}
