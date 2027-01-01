import { create } from "zustand";

export const useShellStore = create<{
  nowOpen: boolean;
  setNowOpen: (open: boolean) => void;
  queueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  toggleQueue: () => void;
}>((set) => ({
  nowOpen: false,
  setNowOpen: (nowOpen) => set({ nowOpen }),
  queueOpen: false,
  setQueueOpen: (queueOpen) => set({ queueOpen }),
  toggleQueue: () => set((state) => ({ queueOpen: !state.queueOpen })),
}));
