import { Sheet } from "../../components/Sheet";
import look from "../look.module.css";
import { reveal } from "../reveal";
import { useEffect, useMemo, useState, type JSX, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useAgreement } from "../../legal/agreementStore";
import { useTour } from "../../tour/tourStore";
import { TasteAsk } from "../../recs/TasteAsk";
import { useSync } from "../../ports/sync";
import { EmptyState } from "../../components/EmptyState";
import { Enter } from "../../components/Enter";
import { offlineMixes, offlineSongs } from "../../ports/homeShelves";
import { useTranslation } from "../../ports/i18n";
import { useOfflineMode, useStreamingReachable } from "../../ports/network";
import { recs, recsChanged, type HomeMix, type Track } from "../../ports/recs";
import { navigateWithTransition } from "../../shell/navigate";
import { useAddMusic, useAddMusicFolder } from "../local/addMusic";
import { ringTracks } from "./discover/ring";
import { arrangeMixes, likeArtists, starterGenres } from "./homeModel";
import { newsRead, newsWaiting } from "./releaseNews";
import { GenreShelf, LikeShelf, ShuffleShelf, SongsForYou, StyleShelf } from "./Shelves";
import { ColdStartSlot, HiddenLinkSlot } from "./slots";
import { CoverWall, MixBoard } from "../../beta/BetaHome";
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

function Welcome({ ru, online }: { ru: boolean; online: boolean }) {
  const agreed = useAgreement((state) => state.accepted);
  // one window at a time: the agreement, the tour, and only then the welcome
  const toured = useTour(({ phase, status }) => phase === "off" && (status === "new" || status === "done"));
  const [open, setOpen] = useState(newsWaiting);
  return (
    <>
      <ReleaseNews ru={ru} open={open && agreed && toured} setOpen={setOpen} />
      <TasteAsk ready={!open && online && agreed && toured} />
    </>
  );
}

function ReleaseNews({ ru, open, setOpen }: { ru: boolean; open: boolean; setOpen: (open: boolean) => void }) {
  const close = () => {
    setOpen(false);
    newsRead();
  };
  return (
    <Sheet
      glass
      open={open}
      onClose={close}
      title={ru ? "Добро пожаловать в WaVe" : "Welcome to WaVe"}
      actions={[{ label: ru ? "Начать слушать" : "Start listening", primary: true, onClick: close }]}
    >
      {ru
        ? "Спасибо, что вы с нами! Фигуру и цвет выбирают в настройках, в разделе «Тема». Лайки и плейлисты из других сервисов переносит «Импорт музыки»."
        : "Thanks for being here! The figure and the colour are picked in Settings, under Theme. Likes and playlists from other services are moved over under Import music."}
    </Sheet>
  );
}

export function Home(): JSX.Element | null {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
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

  if (mixes === null) return null;
  const open = (href: string) => navigateWithTransition(navigate, href);

  const sections: Array<{ key: string; node: ReactNode; own?: boolean }> = [];
  const starter = !offline && mixes.length === 0;
  if (!offline) sections.push({ key: "wave", node: <WaveHero /> });
  if (starter) {
    sections.push({ key: "cold-start", node: <ColdStartSlot />, own: true });
    for (const { genre, query } of starterGenres(locale)) sections.push({ key: `genre:${genre}`, node: <GenreShelf genre={genre} query={query} /> });
  }
  if (ring.length > 0) sections.push({ key: "discover", node: <CoverWall tracks={ring} /> });
  if (mixes.length > 0) {
    sections.push({ key: "mixes", node: <MixBoard mixes={mixes} onOpen={(mix) => open(`/collection?type=playlist&id=${encodeURIComponent(mix.id)}`)} /> });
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

  const ru = locale === "ru";
  const groups = [
    { id: "all", name: ru ? "Всё" : "All", show: (_: string) => true },
    { id: "mix", name: ru ? "Миксы" : "Mixes", show: (k: string) => k === "mixes" },
    { id: "new", name: ru ? "Открытия" : "Discover", show: (k: string) => k === "discover" || k.startsWith("shuffle") || k.startsWith("genre:") },
    { id: "artists", name: ru ? "Артисты" : "Artists", show: (k: string) => k.startsWith("like:") },
  ].filter((g) => sections.some((s) => g.show(s.key)));
  const selected = groups.find((g) => g.id === filter) ?? groups[0];
  // Home opens with the wave as a stage; its tabs stand under it and never take it away
  const stage = sections.find((section) => section.key === "wave");
  return (
    <div className={styles.home} data-offline={offline ? "" : undefined}>
      <Welcome ru={ru} online={!offline} />
      {stage?.node}
      <header className={styles.welcome}>
        <h1>{account ? (ru ? "Привет, " : "Hi, ") + account.user : ru ? "Для вас" : "For you"}</h1>
        <div className={look.words} onClick={reveal}>
          {groups.map((group) => (
            <button key={group.id} type="button" aria-pressed={selected === group} onClick={() => setFilter(group.id)}>
              {group.name}
            </button>
          ))}
        </div>
      </header>
      <div key={selected.id} className={styles.feed}>
        {sections
          .filter((s) => s !== stage && selected.show(s.key))
          .map((section, index) => (
            <div key={section.key}>
              {section.own ? (
                section.node
              ) : (
                <Enter index={index} screen="home">
                  <div data-zone={section.key === "discover" ? "covers" : section.key === "mixes" ? "mixes" : section.key === "wave" ? undefined : "shelves"}>
                    {section.node}
                  </div>
                </Enter>
              )}
            </div>
          ))}
      </div>
      <HiddenLinkSlot />
    </div>
  );
}
