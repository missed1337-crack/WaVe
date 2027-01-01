import "./interfaceMode";
import { BetaLayer } from "../beta/BetaFx";
import { BETA_SIDE, BetaSide } from "../beta/BetaSide";
import { BetaTop } from "../beta/BetaTop";
import { BetaDock } from "../phone/BetaDock";
import { recognitionEnabled } from "@/features";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type JSX,
  type ReactNode,
  type UIEvent,
} from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useShallow } from "zustand/react/shallow";
import { hasOpenLayer, usePresence } from "../components/layers";
import { useScrollActivity } from "../components/useScrollActivity";
import { Field } from "../field/Field";
import { useSongColours } from "../song/songColour";
import { Opening } from "../swarm/Opening";
import { Swarm } from "../swarm/Swarm";
import { useDotReveal } from "../swarm/dotReveal";
import { Now } from "../now/Now";
import { reducedEffectsNow } from "../effects";
import { DURATION_MS, EASE, seconds } from "../motion";
import { useTranslation } from "../ports/i18n";
import { bootImports } from "../ports/importsRuntime";
import { Karaoke, KaraokeOverlay } from "../ports/karaoke";
import { Studio } from "../visual/Studio";
import { useStudioOpen } from "../visual/studioOpen";
import { useDisableButtonFocus, useModalStore, useWindowState } from "../ports/navigation";
import { onShareLink } from "../ports/links";
import { playerEngine, usePlayerStore } from "../ports/player";
import { WarmPhoneCovers } from "../phone/CoverBack";
import { phone } from "../ports/platform";
import { useCustomizationStore } from "../ports/settings";
import { usePhoneBack } from "../phone/back";
import { MiniPlayer } from "../phone/MiniPlayer";
import { PhoneBar } from "../phone/PhoneBar";
import { useAppShortcuts } from "../ports/shortcuts";
import { useToolDownloadToast } from "./useToolDownloadToast";
import { useAppIconSync, useLookSync } from "../ports/theme";
import { ImportsHost } from "../screens/imports/ImportsHost";
import { LookPreview } from "../screens/home/LookPreview";
import { LyricsToolsHost } from "../screens/lyrics/LyricsToolsHost";
import { useGateStore } from "../screens/lock/gateState";
import { useImportToast } from "../screens/imports/importToast";
import { useAddMusic } from "../screens/local/addMusic";
import { useWindowDrop } from "../screens/recognize/recognizeDrop";
import { useUndoToast } from "../recs/UndoNotice";
import { ShareSheetHost } from "../sheets/ShareSheet";
import { SourceSheetHost } from "../sheets/SourceSheet";
import { NoteSheetHost } from "../sheets/NoteSheet";
import { TrimSheetHost } from "../sheets/TrimSheet";
import { SizeEditor } from "../sizes/SizeEditor";
import { menuSpace, sizeSheet, useSizes, type Frame } from "../sizes/sizes";
import { ArrangeLayer } from "../arrange/ArrangeLayer";
import { useIconMotion } from "../icons/iconMotion";
import { Island } from "./island/Island";
import { useHistoryKeys, useScrollMemory } from "./history";
import { bindNavigate, isEntityRoute } from "./navigate";
import { ShellScrollContext } from "./scroller";
import { useShellStore } from "./shellStore";
import styles from "./Shell.module.css";
import { TourLayer } from "../tour/TourLayer";
import { ProfilePicker } from "./profiles/ProfilePicker";
import { useProfilesStore } from "../ports/profiles";

export interface ShellProps {
  children: ReactNode;
  overlays?: ReactNode;
}

const KARAOKE_PATH = "/player";
const STAY_IN_PLACE = { replace: true } as const;
const LEGACY_SCROLLERS = ".overflow-y-auto";

const CHROME = { hidden: { opacity: 0 }, shown: { opacity: 1 } };
// not the header: Windows takes the place where a handle of the window stood when it began to move, and presses go astray
const BESIDE_RAIL = "[data-island], [data-beside-rail]";

const watchEngine = (notify: () => void) => playerEngine.subscribe(notify);
const engineHasTrack = () => playerEngine.getSnapshot().currentTrack !== null;

/** Pins the window box at 0,0: focus may scroll an overflow:hidden box, the window must never move. */
function pinWindow(event: UIEvent<HTMLDivElement>): void {
  event.currentTarget.scrollTo(0, 0);
}

export function Shell({ children, overlays }: ShellProps): JSX.Element {
  const { t } = useTranslation();
  useLookSync();
  useAppIconSync();
  useSongColours();
  useToolDownloadToast();
  useEffect(() => void useProfilesStore.getState().load(), []);
  // idempotent: builds the import runtime once, later calls only pass the current translator
  bootImports(t);
  const location = useLocation();
  const { pathname, search } = location;
  const navigate = useNavigate();
  useEffect(() => bindNavigate(navigate), [navigate]);
  useEffect(() => onShareLink((link) => void navigate(`/search?link=1&q=${encodeURIComponent(link)}`)), [navigate]);
  const edgeToEdge = useWindowState().isEdgeToEdge;

  const modal = useModalStore(
    useShallow((store) => ({
      searchOpen: store.searchOpen,
      closeSearch: store.closeSearch,
      openSearch: store.openSearch,
      showSettings: store.openSettingsSection,
    })),
  );
  const { queueOpen, setQueueOpen, nowOpen, setNowOpen } = useShellStore(
    useShallow(({ queueOpen, setQueueOpen, nowOpen, setNowOpen }) => ({ queueOpen, setQueueOpen, nowOpen, setNowOpen })),
  );
  const { fullscreen, setFullscreen } = usePlayerStore(useShallow(({ fullscreen, setFullscreen }) => ({ fullscreen, setFullscreen })));
  const gated = useGateStore((store) => store.locked);
  const trackLoaded = useSyncExternalStore(watchEngine, engineHasTrack, () => false);
  const side = useCustomizationStore((state) => state.navigation) === "side" && !phone;
  const sizes = useSizes((state) => state.sizes);
  const frame: Frame = { phone, side };
  const space = menuSpace(side ? BETA_SIDE : 0, sizes, frame);
  const tones = useSizes((state) => state.tones);
  const sheet = sizeSheet(sizes, frame, space, tones);

  const onKaraokeRoute = pathname === KARAOKE_PATH;
  const studioPhase = usePresence(useStudioOpen() && !phone);
  const karaokeShown = fullscreen || onKaraokeRoute;
  const nowShown = nowOpen && trackLoaded && !gated;
  useUndoToast(trackLoaded && !karaokeShown && !gated);

  const [underlay, setUnderlay] = useState<ReactNode>(children);
  if (!onKaraokeRoute && underlay !== children) setUnderlay(children);

  const scroller = useRef<HTMLDivElement>(null);

  const drawnSpace = useRef(space);
  useLayoutEffect(() => {
    const from = drawnSpace.current - space;
    drawnSpace.current = space;
    if (from === 0 || reducedEffectsNow() || useSizes.getState().editing) return;
    for (const box of scroller.current?.parentElement?.querySelectorAll(BESIDE_RAIL) ?? []) {
      box.animate([{ transform: `translateX(${from}px)` }, { transform: "none" }], {
        duration: DURATION_MS.base,
        easing: `cubic-bezier(${EASE.out.join(", ")})`,
      });
    }
  }, [space]);
  useScrollActivity(scroller);
  useDotReveal(scroller, pathname);

  const settingsLink = pathname === "/settings" ? (new URLSearchParams(search).get("section") ?? "") : null;
  const { showSettings } = modal;
  useEffect(() => {
    if (settingsLink === null) return;
    showSettings(settingsLink);
    void navigate("/", STAY_IN_PLACE);
  }, [settingsLink, showSettings, navigate]);

  useScrollMemory(scroller, location, LEGACY_SCROLLERS);

  const leaveKaraoke = useCallback(() => {
    if (fullscreen) setFullscreen(false);
    else if (onKaraokeRoute) void navigate("/", STAY_IN_PLACE);
  }, [fullscreen, onKaraokeRoute, navigate, setFullscreen]);

  usePhoneBack(phone && !gated);
  useEffect(() => {
    if (!phone) return;
    const home = () => {
      useModalStore.getState().closeSearch();
      if (pathname === "/search") void navigate("/", STAY_IN_PLACE);
    };
    window.addEventListener("nuvo-launcher-home", home);
    return () => window.removeEventListener("nuvo-launcher-home", home);
  }, [navigate, pathname]);

  // A desktop palette request (for example a restored tour) must not change the phone tab.
  useEffect(() => {
    if (phone && modal.searchOpen) useModalStore.getState().closeSearch();
  }, [modal.searchOpen]);

  const emptyKaraoke = karaokeShown && !trackLoaded;
  useEffect(() => {
    if (emptyKaraoke) leaveKaraoke();
  }, [emptyKaraoke, leaveKaraoke]);

  const { closeSearch } = modal;
  useEffect(() => {
    if (!karaokeShown) return;
    closeSearch();
    setQueueOpen(false);
  }, [karaokeShown, setQueueOpen, closeSearch]);

  // whoever goes to another page wants to see it
  useEffect(() => setNowOpen(false), [pathname, search, setNowOpen]);

  const onEntityPage = isEntityRoute(pathname);
  const escapeBack = useCallback(() => {
    const covered = karaokeShown || queueOpen || modal.searchOpen || hasOpenLayer();
    if (covered) return false;
    if (nowShown) {
      setNowOpen(false);
      return true;
    }
    if (!onEntityPage) return false;
    void (window.history.length > 1 ? navigate(-1) : navigate("/library"));
    return true;
  }, [karaokeShown, queueOpen, modal.searchOpen, onEntityPage, navigate, nowShown, setNowOpen]);

  const { openSearch } = modal;

  const openRecognize = () => {
    setFullscreen(false);
    if (recognitionEnabled && pathname !== "/recognize") void navigate("/recognize");
  };

  useHistoryKeys(navigate, () => useGateStore.getState().locked || karaokeShown || modal.searchOpen || hasOpenLayer());
  useDisableButtonFocus();
  const unlocked =
    <T,>(action: () => T, otherwise: T) =>
    () =>
      useGateStore.getState().locked ? otherwise : action();
  useAppShortcuts({
    fullscreenOpen: karaokeShown,
    openFullscreen: unlocked(() => setFullscreen(true), undefined),
    closeFullscreen: leaveKaraoke,
    rightPanelOpen: queueOpen,
    openRightPanel: unlocked(() => setQueueOpen(true), undefined),
    closeRightPanel: () => setQueueOpen(false),
    searchOpen: modal.searchOpen,
    openSearch: unlocked(phone ? () => void navigate("/search") : openSearch, undefined),
    closeSearch,
    onEscapeFallback: unlocked(escapeBack, false),
    openRecognize: unlocked(openRecognize, undefined),
  });
  const addMusic = useAddMusic();
  useIconMotion();
  useImportToast();
  useWindowDrop(unlocked(openRecognize, undefined), (files) => {
    if (!useGateStore.getState().locked) void addMusic(files);
  });

  const chrome = karaokeShown || (phone && nowShown) ? null : (
    <motion.div
      key="chrome"
      variants={CHROME}
      initial={false}
      animate="shown"
      exit="hidden"
      transition={{ ease: EASE.in, duration: seconds(DURATION_MS.quick) }}
    >
      {phone ? <PhoneBar /> : side ? <BetaSide /> : <BetaTop />}
      {phone ? <BetaDock /> : null}
    </motion.div>
  );

  return (
    <div
      className={styles.shell}
      data-edge={edgeToEdge ? "" : undefined}
      data-nav={side ? "side" : "top"}
      data-now={nowShown ? "" : undefined}
      style={side ? ({ "--rail-space": `${space}px` } as CSSProperties) : undefined}
      onScroll={pinWindow}
    >
      {sheet ? <style>{sheet}</style> : null}
      <Field />
      <Swarm />
      <Opening />
      {phone && !gated && <WarmPhoneCovers />}
      <AnimatePresence>{chrome}</AnimatePresence>
      <div ref={scroller} className={`${styles.content} n-scroll`} data-beside-rail data-zone="page" data-locked={karaokeShown || modal.searchOpen ? "" : undefined}>
        <ShellScrollContext.Provider value={scroller}>
          <div className={styles.column} data-page>
            {onKaraokeRoute ? underlay : children}
          </div>
        </ShellScrollContext.Provider>
      </div>
      {nowShown ? <Now onClose={() => setNowOpen(false)} /> : null}
      {gated ? null : phone ? karaokeShown || nowShown ? null : <MiniPlayer /> : <Island />}
      {gated || karaokeShown || studioPhase ? null : <LookPreview />}
      {overlays}
      <ImportsHost />
      <ProfilePicker />
      <ShareSheetHost />
      <TrimSheetHost />
      <NoteSheetHost />
      <SourceSheetHost />
      <LyricsToolsHost />
      <TourLayer />
      <BetaLayer />
      <SizeEditor frame={frame} />
      <ArrangeLayer panels={!phone} />
      <KaraokeOverlay open={fullscreen} onClose={() => setFullscreen(false)} />
      {studioPhase ? <Studio phase={studioPhase} /> : null}
      {!fullscreen && onKaraokeRoute ? (
        <div className={styles.karaoke} data-theme="dark">
          <Karaoke onClose={leaveKaraoke} />
        </div>
      ) : null}
    </div>
  );
}
