import { Sheet } from "../../components/Sheet";
import { Lens } from "../../components/Lens";
import look from "../look.module.css";
import { useEffect, useMemo, useState, type JSX, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { TasteAsk } from "../../recs/TasteAsk";
import { useSync } from "../../ports/sync";
import { EmptyState } from "../../components/EmptyState";
import { Enter } from "../../components/Enter";
import { useArranger } from "../../arrange/arrange";
import { offlineMixes, offlineSongs } from "../../ports/homeShelves";
import { useTranslation } from "../../ports/i18n";
import { useOfflineMode, useStreamingReachable } from "../../ports/network";
import { playMix, recs, recsChanged, type HomeMix, type Track } from "../../ports/recs";
import { navigateWithTransition } from "../../shell/navigate";
import { useAddMusic, useAddMusicFolder } from "../local/addMusic";
import { DiscoverArc } from "./discover/DiscoverArc";
import { ringTracks } from "./discover/ring";
import { arrangeMixes, likeArtists, mixText, starterGenres } from "./homeModel";
import { MixCard } from "./MixCard";
import { GenreShelf, LikeShelf, ShuffleShelf, SongsForYou, StyleShelf } from "./Shelves";
import { ColdStartSlot, HiddenLinkSlot } from "./slots";
import { CoverWall, MixBoard } from "../../beta/BetaHome";
import { NewCovers, TopPicks } from "../../pure/PureHome";
import { useBeta, usePure } from "../../shell/interfaceMode";
import { WaveHero } from "./wave/WaveHero";
import styles from "./Home.module.css";

const LIKE_SHELVES = 2;
const OFFLINE_MIN_SONGS = 4;

function useHomeMixes(): HomeMix[] | null {
  const [mixes, setMixes] = useState<HomeMix[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      void recs.homeMixes().then((all) => {
        if (live) setMixes(arrangeMixes(all));
      });
    load();
    recsChanged.addEventListener("change", load);
    return () => {
      live = false;
      recsChanged.removeEventListener("change", load);
    };
  }, []);
  return mixes;
}

function useOfflineHome(mixes: HomeMix[] | null): { mixes: HomeMix[]; songs: Track[] } | null {
  const [kept, setKept] = useState<{ mixes: HomeMix[]; songs: Track[] } | null>(null);
  useEffect(() => {
    setKept(null);
    if (!mixes) return;
    let live = true;
    void Promise.all([offlineMixes(mixes), offlineSongs()]).then(([playable, songs]) => {
      if (live) setKept({ mixes: playable, songs });
    });
    return () => {
      live = false;
    };
  }, [mixes]);
  return kept;
}

const ALPHA_SEEN = "wave.welcome.alpha-1.0";

function Welcome({ ru, online }: { ru: boolean; online: boolean }) {
  const [open, setOpen] = useState(() => {
    try { return !localStorage.getItem(ALPHA_SEEN); }
    catch { return false; }
  });
  return (
    <>
      <AlphaWelcome ru={ru} open={open} setOpen={setOpen} />
      <TasteAsk ready={!open && online} />
    </>
  );
}

function AlphaWelcome({ ru, open, setOpen }: { ru: boolean; open: boolean; setOpen: (open: boolean) => void }) {
  const close = () => {
    setOpen(false);
    try { localStorage.setItem(ALPHA_SEEN, "1"); }
    catch { /* The dialog still closes if storage is unavailable. */ }
  };
  return (
    <Sheet
      glass
      open={open}
      onClose={close}
      title={ru ? "Наконец-то вышла WaVe Alpha 1.0!" : "WaVe Alpha 1.0 is finally here!"}
      actions={[{ label: ru ? "Начать слушать" : "Start listening", primary: true, onClick: close }]}
    >
      {ru
        ? "Спасибо, что вы с нами! Теперь площадку можно выбрать прямо в строке поиска. А если трек не запустится, WaVe попробует найти его на другой площадке."
        : "Thanks for being here! Pick a service right in the search bar. If a track won’t play, WaVe will try to find it on the other service."}
    </Sheet>
  );
}

export function Home(): JSX.Element | null {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const beta = useBeta();
  const pure = usePure();
  const account = useSync()?.account;
  const [filter, setFilter] = useState("all");
  const all = useHomeMixes();
  const offlineMode = useOfflineMode();
  const reachable = useStreamingReachable();
  const offline = offlineMode || !reachable;
  const kept = useOfflineHome(offline ? all : null);
  const addMusic = useAddMusic();
  const addFolder = useAddMusicFolder();
  const mixes = offline ? (kept?.mixes ?? null) : all;
  const ring = useMemo(() => (mixes ? ringTracks(mixes) : []), [mixes]);

  // the hook has to stand before the early return, so it is given the finished list through a function
  const arrange = useArranger("home");
  if (mixes === null) return null;
  const open = (href: string) => navigateWithTransition(navigate, href);

  const sections: Array<{ key: string; node: ReactNode; own?: boolean }> = [];
  const starter = !offline && mixes.length === 0;
  if (!offline) sections.push({ key: "wave", node: <WaveHero /> });
  if (starter) {
    sections.push({ key: "cold-start", node: <ColdStartSlot />, own: true });
    for (const { genre, query } of starterGenres(locale)) sections.push({ key: `genre:${genre}`, node: <GenreShelf genre={genre} query={query} /> });
  }
  if (ring.length > 0) sections.push({ key: "discover", node: pure ? <NewCovers tracks={ring} /> : beta ? <CoverWall tracks={ring} /> : <DiscoverArc tracks={ring} /> });
  if (mixes.length > 0) {
    sections.push({
      key: "mixes",
      node: pure ? (
        <TopPicks mixes={mixes} onOpen={(mix) => open(`/collection?type=playlist&id=${encodeURIComponent(mix.id)}`)} />
      ) : beta ? (
        <MixBoard mixes={mixes} onOpen={(mix) => open(`/collection?type=playlist&id=${encodeURIComponent(mix.id)}`)} />
      ) : (
        <div className={styles.mixes} data-reveal="">
          {mixes.map((mix, index) => (
            <MixCard
              key={mix.id}
              mix={mix}
              number={index + 1}
              {...mixText(mix, t)}
              onOpen={() => open(`/collection?type=playlist&id=${encodeURIComponent(mix.id)}`)}
              onPlay={() => playMix(mix.id, mix.tracks, 0)}
            />
          ))}
        </div>
      ),
    });
  }
  sections.push({ key: "songs", node: <SongsForYou mixes={mixes} /> });
  const [firstArtist, secondArtist] = offline ? [] : likeArtists(mixes, LIKE_SHELVES);
  if (firstArtist) sections.push({ key: `like:${firstArtist.name}`, node: <LikeShelf artist={firstArtist} /> });
  sections.push({ key: offline ? "shuffle:offline" : "shuffle", node: <ShuffleShelf songs={kept?.songs} /> });
  if (secondArtist) sections.push({ key: `like:${secondArtist.name}`, node: <LikeShelf artist={secondArtist} /> });
  sections.push({ key: "style", node: <StyleShelf /> });
  if (offline && mixes.length === 0 && (kept?.songs.length ?? 0) < OFFLINE_MIN_SONGS) {
    sections.push({
      key: "offline",
      node: (
        <EmptyState
          title={t("ui.home.offline.title")}
          message={t("ui.home.offline.message")}
          actions={[
            { label: t("ui.local.add_folder"), primary: true, onClick: () => void addFolder() },
            { label: t("ui.local.add_files"), onClick: () => void addMusic() },
          ]}
        />
      ),
    });
  }

  // shelves of an artist change from day to day: the first and the second of them have a place each
  const likes = sections.filter(({ key }) => key.startsWith("like:"));
  const placeOf = (section: { key: string }) => (section.key.startsWith("like:") ? `like-${likes.findIndex(({ key }) => key === section.key) + 1}` : section.key.replace(/:offline$/, ""));
  const ru = locale === "ru";
  const groups = [
    { id: "all", name: ru ? "Всё" : "All", show: (_: string) => true },
    { id: "mix", name: ru ? "Миксы" : "Mixes", show: (k: string) => k === "mixes" },
    { id: "new", name: ru ? "Открытия" : "Discover", show: (k: string) => k === "discover" || k.startsWith("shuffle") || k.startsWith("genre:") },
    { id: "artists", name: ru ? "Артисты" : "Artists", show: (k: string) => k.startsWith("like:") },
  ].filter(g => sections.some(s => g.show(s.key)));
  const selected = groups.find(g => g.id === filter) ?? groups[0];
  const arranged = arrange(sections, placeOf);
  // the beta opens with the wave as a stage; its tabs stand under it and never take it away
  const stage = beta ? sections.find((section) => section.key === "wave") : undefined;
  return (
    <div className={styles.home} data-offline={offline ? "" : undefined}>
      <Welcome ru={ru} online={!offline} />
      {stage?.node}
      <header className={styles.welcome}>
        <h1 data-beta-title=""><span>{account ? (ru ? "Привет, " : "Hi, ") + account.user : ru ? "Для вас" : "For you"}</span></h1>
        <div className={look.sectionSwitch}>
          {groups.map(group => (
            <button key={group.id} type="button" aria-pressed={selected === group} onClick={() => setFilter(group.id)}>
              {selected === group && <Lens group="home-feed" value={group.id} radius={17} />}
              {group.name}
            </button>
          ))}
        </div>
      </header>
      <div key={selected.id} className={styles.feed} data-arrange="home">
      {arranged.items.filter(s => s !== stage && selected.show(s.key)).map((section, index) => (
        <div key={section.key} {...arranged.marks(placeOf(section))}>
          {section.own ? (
            section.node
          ) : (
            <Enter index={index} screen="home">
              <div data-zone={section.key === "discover" && beta ? "covers" : section.key === "mixes" ? "mixes" : section.key === "wave" ? undefined : "shelves"}>{section.node}</div>
            </Enter>
          )}
        </div>
      ))}
      </div>
      <HiddenLinkSlot />
    </div>
  );
}
