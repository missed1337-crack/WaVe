/** The song in the window of the first page is played by the player itself, which lies ready under the page. */
import { useEffect, useState, useSyncExternalStore, type JSX } from "react";
import { useCoverColors } from "@/data/covers/colors";
import { windowCover } from "@/data/covers/coverUrl";
import { searchSoundCloud } from "@/data/search/soundcloudSearch";
import { soundBus } from "@/engine";
import { playerEngine, playerRuntime, usePlayerStore } from "@/engine/compat";
import type { Track } from "@/engine/types";
import { lyrics } from "@/lyrics";
import { createPulse } from "@/ui/screens/home/wave/pulse";
import { beat } from "./Figure";
import { Stage, WAITING, type StageProps } from "./Stage";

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

const subscribeLyrics = (listener: () => void) => lyrics().subscribe(listener);
const readLyrics = () => lyrics().getState();

export function LiveStage(props: Omit<StageProps, "view" | "onPlay" | "onSeek" | "busy" | "note">): JSX.Element {
  const { t } = props;
  const track = usePlayerStore((state) => state.currentTrack);
  const status = usePlayerStore((state) => state.status);
  const durationMs = usePlayerStore((state) => state.durationMs);
  const words = useSyncExternalStore(subscribeLyrics, readLyrics);
  const colours = useCoverColors(track?.coverUrl ?? "");
  const [positionMs, setPosition] = useState(0);
  const playing = status === "playing";

  useEffect(() => {
    if (track) void lyrics().follow(track);
  }, [track]);

  useEffect(() => {
    const read = () => setPosition(playerRuntime.getCurrentTimeMs());
    read();
    if (!playing) return;
    const timer = setInterval(read, TICK_MS);
    return () => clearInterval(timer);
  }, [playing, track?.id]);

  useEffect(() => {
    if (!playing) return;
    const pulse = createPulse();
    const stop = soundBus().subscribeSpectrum(({ bands, wave, sampleRate }) => pulse.hear(bands, wave, sampleRate));
    let last = performance.now();
    let handle = requestAnimationFrame(function step(at) {
      const seconds = Math.min(0.1, (at - last) / 1000);
      last = at;
      pulse.step(seconds);
      const ease = Math.min(1, seconds * 24);
      beat.bass += (pulse.now.beat * 0.35 + pulse.now.kick * 0.65 - beat.bass) * ease;
      beat.high += (pulse.now.high - beat.high) * ease;
      handle = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(handle);
      stop();
      beat.bass = 0;
      beat.high = 0;
    };
  }, [playing]);

  const timed = words.trackId === track?.id && words.synced ? words.lines.map((line) => line.text) : [];
  const quiet = status === "paused" || status === "idle";
  return (
    <Stage
      {...props}
      busy={!playing && !quiet}
      note={playing ? t.demo.note : !quiet ? t.demo.starting : positionMs === 0 ? t.demo.again : ""}
      view={{
        title: track?.title ?? WAITING.title,
        artist: track?.artists ?? WAITING.artist,
        cover: (track && windowCover(track.coverUrl, 512)) ?? "",
        colours: colours ? [colours.color1, colours.color2] : null,
        playing,
        positionMs,
        durationMs: durationMs || track?.durationMs || 0,
        lines: timed,
        line: words.currentLine,
      }}
      onPlay={() => playerEngine.togglePlayPause()}
      onSeek={(ms) => {
        setPosition(ms);
        playerEngine.seek(ms);
      }}
    />
  );
}
