/** The song of the first page is played by the player itself, which lies ready under the page. */
import { useEffect, useSyncExternalStore } from "react";
import { useCoverColors } from "@/data/covers/colors";
import { windowCover } from "@/data/covers/coverUrl";
import { searchSoundCloud } from "@/data/search/soundcloudSearch";
import { soundBus } from "@/engine";
import { playerEngine, playerRuntime, usePlayerStore } from "@/engine/compat";
import type { Track } from "@/engine/types";
import { autoPreamp } from "@/features/sound/lib/eq";
import { useSoundStore } from "@/features/sound/store/soundStore";
import { lyrics } from "@/lyrics";
import { createPulse } from "@/ui/screens/home/wave/pulse";
import { beat } from "./Figure";
import { readSong, writeSong } from "./song";

const SONG = "случайно наступил на шприц";
/** The artist's own upload. */
const OWN = "sc:2161100271";
const TICK_MS = 250;

export async function findSong(): Promise<Track> {
  const hits = await searchSoundCloud(SONG, new AbortController().signal);
  const hit = hits.find(({ track }) => track.id === OWN) ?? hits.find(({ preview }) => !preview) ?? hits[0];
  if (!hit) throw new Error("the song was not found");
  return hit.track;
}

export function playSong(song: Track): void {
  // whoever has a queue from the last visit keeps it
  if (usePlayerStore.getState().queue.length > 0) {
    playerEngine.playNext(song);
    playerEngine.skipNext();
    playerEngine.resume();
  } else playerEngine.playTrack(song, [song]);
}

export const toggle = (): void => playerEngine.togglePlayPause();
export const seek = (ms: number): void => playerEngine.seek(ms);

/** Tries an equalizer on the song without writing it into the visitor's settings; null brings those back. */
export function shape(gains: number[] | null): void {
  const { eqEnabled, gains: own, bypass, autoGain } = useSoundStore.getState();
  const now = gains ?? own;
  soundBus().shapeEq({ enabled: gains ? true : eqEnabled, gains: now, preampDb: gains || autoGain ? autoPreamp(now) : 0, bypass: gains ? false : bypass });
}

const subscribeLyrics = (listener: () => void) => lyrics().subscribe(listener);
const readLyrics = () => lyrics().getState();

/** Draws nothing: it tells the page what the player does. */
export function LiveSong(): null {
  const track = usePlayerStore((state) => state.currentTrack);
  const status = usePlayerStore((state) => state.status);
  const durationMs = usePlayerStore((state) => state.durationMs);
  const words = useSyncExternalStore(subscribeLyrics, readLyrics);
  const colours = useCoverColors(track?.coverUrl ?? "");
  const playing = status === "playing";

  useEffect(() => {
    if (!track) return;
    void lyrics().follow(track);
    writeSong({ title: track.title, artist: track.artists, ...(track.id !== OWN && { cover: windowCover(track.coverUrl, 512) ?? "" }) });
    // the player sets its own equalizer for every new track
    const again = setTimeout(() => readSong().gains && shape(readSong().gains), 300);
    return () => clearTimeout(again);
  }, [track]);

  useEffect(() => {
    if (colours) writeSong({ colours: [colours.color1, colours.color2] });
  }, [colours]);

  useEffect(() => {
    writeSong({ playing, loading: !playing && status !== "paused" && status !== "idle", durationMs: durationMs || track?.durationMs || 0 });
  }, [playing, status, durationMs, track]);

  const synced = words.trackId === track?.id && words.synced;
  const { lines, currentLine } = words;
  useEffect(() => writeSong({ lines: synced ? lines.map((line) => line.text) : [] }), [synced, lines]);
  useEffect(() => writeSong({ line: currentLine }), [currentLine]);

  useEffect(() => {
    const read = () => writeSong({ positionMs: playerRuntime.getCurrentTimeMs() });
    read();
    if (!playing) return;
    const timer = setInterval(read, TICK_MS);
    return () => clearInterval(timer);
  }, [playing, track?.id]);

  useEffect(() => {
    if (!playing) return;
    const pulse = createPulse();
    const stop = soundBus().subscribeSpectrum(({ bands, wave, sampleRate }) => pulse.hear(bands, wave, sampleRate));
    const page = document.getElementById("wave-welcome");
    let last = performance.now();
    let handle = requestAnimationFrame(function step(at) {
      const seconds = Math.min(0.1, (at - last) / 1000);
      last = at;
      pulse.step(seconds);
      const ease = Math.min(1, seconds * 24);
      beat.bass += (pulse.now.beat * 0.35 + pulse.now.kick * 0.65 - beat.bass) * ease;
      beat.high += (pulse.now.high - beat.high) * ease;
      page?.style.setProperty("--bass", beat.bass.toFixed(3));
      handle = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(handle);
      stop();
      beat.bass = 0;
      beat.high = 0;
      page?.style.setProperty("--bass", "0");
    };
  }, [playing]);

  // the visitor's own sound comes back when the page goes
  useEffect(() => () => shape(null), []);
  return null;
}
