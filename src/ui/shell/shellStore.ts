import { create } from "zustand";

export const useShellStore = create<{
  nowOpen: boolean;
  setNowOpen: (open: boolean) => void;
  /** The words of the song stand in the place of its cover. */
  nowWords: boolean;
  queueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  toggleQueue: () => void;
}>((set) => ({
  nowOpen: false,
  setNowOpen: (nowOpen) => set({ nowOpen }),
  nowWords: false,
  queueOpen: false,
  setQueueOpen: (queueOpen) => set({ queueOpen }),
  toggleQueue: () => set((state) => ({ queueOpen: !state.queueOpen })),
}));
