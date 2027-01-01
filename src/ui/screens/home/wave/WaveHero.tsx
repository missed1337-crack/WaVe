import { useState, useEffect, useRef, type CSSProperties, type JSX } from "react";
import { Icon } from "../../../icons/Icon";
import { genreSongs, shuffled, playSongs } from "../../../ports/homeShelves";
import { starterGenres } from "../homeModel";
import { Menu, type MenuItem } from "../../../components/Menu";
import { saveTuning, WaveOptions } from "./WaveOptions";
import { useWaveStyles } from "./useWaveStyles";
import { MorphPlayIcon } from "../../../components/MorphPlayIcon";
import { useTranslation } from "../../../ports/i18n";
import { playerEngine, usePlayerStore } from "../../../ports/player";
import { chosenWave, waveTuning, startWave, waveMode, type WaveMode } from "../../../ports/recs";
import { SwarmAnchor } from "../../../swarm/SwarmAnchor";
import { useBetaLook } from "../../../beta/betaStore";
import { WaveEye } from "./WaveEye";
import { FavoritesEditor } from "../../../recs/Favorites";
import styles from "./WaveHero.module.css";

export type DayPart = "morning" | "day" | "evening" | "night";

export function dayPart(hour: number): DayPart {
  if (hour < 5 || hour > 22) return "night";
  return hour < 12 ? "morning" : hour < 18 ? "day" : "evening";
}

export function WaveHero(): JSX.Element {
  const { t, locale } = useTranslation();
  const { picture } = useBetaLook();
  const on = usePlayerStore((state) => waveMode(state.playbackContext));
  const sounding = usePlayerStore((state) => state.status === "playing" || state.status === "loading");
  const [chosen, setChosen] = useState<WaveMode>(chosenWave);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    const update = () => setChosen(chosenWave());
    window.addEventListener("nuvo-wave-mode", update);
    return () => window.removeEventListener("nuvo-wave-mode", update);
  }, []);
  const tuneRef = useRef<HTMLButtonElement>(null);
  const [picking, setPicking] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [asked, setAsked] = useState(false);
  const { styles: genres } = useWaveStyles(asked);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const playing = on === chosen && sounding;
  const [part] = useState(() => dayPart(new Date().getHours()));

  const start = async (mode: WaveMode) => {
    setStarting(true);
    setProblem(null);
    try {
      if (!(await startWave(mode))) {
        if (mode === "mine" && !waveTuning().artists.length && !waveTuning().own) {
          const tracks = shuffled(await genreSongs(starterGenres(locale)[0].query));
          if (tracks.length) return playSongs(tracks, 0, "wave:mine");
        }
        setProblem(waveTuning().own ? "ui.home.wave.nothing_style" : mode === "new" ? "ui.home.wave.nothing_new" : "ui.home.wave.nothing_yet");
      }
    } catch {
      setProblem("ui.home.wave.failed");
    } finally {
      setStarting(false);
    }
  };

  const choose = (artists: string[], style?: string) => {
    saveTuning({ ...waveTuning(), artists: artists.slice(0, 24), style, own: undefined });
    void start(chosen);
  };
  const tuning = waveTuning();
  const items: MenuItem[] = [
    { label: t("ui.waveOptions.auto"), checked: !tuning.artists.length && !tuning.own, onSelect: () => choose([]) },
    ...genres.map((genre) => ({
      label: genre.name,
      note: `${genre.percent}%`,
      checked: tuning.style === genre.name,
      onSelect: () => choose(genre.artists, genre.name),
    })),
    "separator",
    { label: t("ui.taste_ask.title"), icon: "artist", onSelect: () => setChoosing(true) },
    { label: t("ui.waveOptions.moreOptions"), icon: "settings", onSelect: () => setEditing(true) },
  ];

  return (
    <section data-tour="home-start" className={styles.hero} aria-labelledby="wave-title" data-wave={chosen}>
      <div className={styles.art}>
        {picture !== "wave" ? (
          <SwarmAnchor shape={{ kind: "scene", scene: picture }} className={styles.anchor} />
        ) : (
          <WaveEye mode={chosen} playing={sounding} />
        )}
      </div>
      <div className={styles.copy}>
        <h2 id="wave-title" className={styles.title} data-zone="title">
          <span>{t(`ui.home.hero.${part}.first`)}</span> <span style={{ "--word": 1 } as CSSProperties}>{t(`ui.home.hero.${part}.second`)}</span>
        </h2>
        <p className={styles.line} aria-live="polite" data-problem={problem ? "" : undefined}>
          {t(problem ?? `ui.home.wave.${chosen}.tab`)}
        </p>
        <div className={styles.buttons}>
          <button
            type="button"
            className={styles.play}
            aria-label={t(starting ? "ui.home.wave.starting" : playing ? "ui.home.wave.pause" : "ui.home.wave.play")}
            data-playing={playing ? "" : undefined}
            disabled={starting}
            aria-busy={starting || undefined}
            onClick={() => (on === chosen ? void playerEngine.togglePlayPause() : void start(chosen))}
          >
            <MorphPlayIcon playing={playing} size={22} />
            <span>{t(starting ? "ui.home.wave.starting" : playing ? "ui.home.wave.pause" : "ui.home.wave.play")}</span>
          </button>
          <button
            ref={tuneRef}
            type="button"
            className={styles.tune}
            data-lens=""
            onPointerEnter={() => setAsked(true)}
            aria-label={t("ui.waveOptions.styles")}
            aria-haspopup="menu"
            aria-expanded={picking}
            onClick={() => {
              setAsked(true);
              setPicking(!picking);
            }}
          >
            <Icon name="equalizer" size={20} />
          </button>
          <Menu open={picking} anchor={tuneRef.current} items={items} onClose={() => setPicking(false)} />
        </div>
        <FavoritesEditor open={choosing} close={() => setChoosing(false)} />
        <WaveOptions open={editing} mode={chosen} close={() => setEditing(false)} listen={() => void start(chosen)} />
      </div>
    </section>
  );
}
