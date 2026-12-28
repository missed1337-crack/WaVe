import { create } from "zustand";

export const useAdminWindow = create<{ open: boolean }>(() => ({ open: false }));
