import { create } from "zustand";

/** Shared listening is turned on only by its own question, which says what goes to the server. */
export const useShareQuestion = create<{ open: boolean }>(() => ({ open: false }));

export const useAdminWindow = create<{ open: boolean }>(() => ({ open: false }));
