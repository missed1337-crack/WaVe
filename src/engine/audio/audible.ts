import { MAX_SILENCE_MS, type Span } from "./decks";

/** Enough to tell sound from silence, and a small piece of memory even for a long song. */
const RATE = 8000;
const WINDOW_MS = 50;
/** This much below the loud parts of the song nothing is heard under another one. */
const QUIET = 10 ** (-38 / 20);
const MAX_LEAD_MS = 10_000;
const MAX_BYTES = 40 * 1024 * 1024;

/** Where the sound of a song starts and ends, without the silence around it. */
export function audibleSpan(channels: Float32Array[], sampleRate: number): Span | null {
  const size = Math.max(1, Math.round((sampleRate * WINDOW_MS) / 1000));
  const length = channels[0]?.length ?? 0;
  const levels: number[] = [];
  for (let from = 0; from < length; from += size) {
    const to = Math.min(length, from + size);
    let sum = 0;
    for (const channel of channels) for (let i = from; i < to; i++) sum += channel[i] * channel[i];
    levels.push(Math.sqrt(sum / ((to - from) * channels.length)));
  }
  const loud = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.9)] ?? 0;
  if (loud <= 0) return null;
  const heard = (level: number) => level > loud * QUIET;
  const first = levels.findIndex(heard);
  let last = levels.length - 1;
  while (last > first && !heard(levels[last])) last -= 1;
  const durationMs = (length / sampleRate) * 1000;
  return {
    startMs: Math.min(first * WINDOW_MS, MAX_LEAD_MS),
    endMs: Math.max(Math.min((last + 1) * WINDOW_MS, durationMs), durationMs - MAX_SILENCE_MS),
  };
}

export async function measureAudible(url: string): Promise<Span | null> {
  const response = await fetch(url);
  if (!response.ok || Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) {
    void response.body?.cancel();
    return null;
  }
  const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await response.arrayBuffer());
  return audibleSpan(
    Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)),
    buffer.sampleRate,
  );
}
