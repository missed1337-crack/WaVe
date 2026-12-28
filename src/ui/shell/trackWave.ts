import { useState } from "react";
import { useToastStore } from "../feedback/toastStore";
import { playerEngine, type Track } from "../ports/player";

export function useTrackWave(ru: boolean) {
  const [busy, setBusy] = useState(false);
  async function start(track: Track) {
    if (busy) return;
    setBusy(true);
    const notify = (message: string) => useToastStore.getState().show({ message, variant: "info" });
    notify(ru ? "Ищем похожие треки…" : "Finding similar tracks…");
    try {
      const status = await playerEngine.startTrackWave(track);
      if (status === "started") notify((ru ? "Моя волна по треку · " : "Track radio · ") + track.title);
      if (status === "empty") notify(ru ? "Похожих треков пока нет. Очередь сохранена." : "No matches yet. Queue unchanged.");
    } catch {
      notify(ru ? "Не удалось загрузить волну. Попробуй ещё раз." : "Could not load radio. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, start };
}
