import { useSyncExternalStore } from "react";
import { musicSource, watchMusicSource } from "@/engine/musicSource";
export { musicSource, setMusicSource } from "@/engine/musicSource";
export const useMusicSource = () => useSyncExternalStore(watchMusicSource, musicSource);
