export type MusicSource = "all" | "youtube" | "soundcloud";
const key = "nuvo.music.source";
const changes = new EventTarget();
let session: MusicSource = "all";

export function musicSource(): MusicSource {
  try {
    const saved = localStorage.getItem(key);
    return saved === "youtube" || saved === "soundcloud" ? saved : "all";
  } catch {
    return session;
  }
}

export function setMusicSource(value: MusicSource): void {
  session = value;
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private storage */
  }
  changes.dispatchEvent(new Event("change"));
}

export function watchMusicSource(update: () => void): () => void {
  changes.addEventListener("change", update);
  return () => changes.removeEventListener("change", update);
}
