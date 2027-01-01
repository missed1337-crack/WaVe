import { create } from "zustand";

export const CONTACT = "https://t.me/devmode_wtf";
/** Where rights holders write; public on purpose. */
export const COMPLAINTS = "missed133777@gmail.com";

interface Free {
  /** The subscription lies in pieces until the app is started again. */
  broken: boolean;
  /** What a free player means, in words. */
  noteOpen: boolean;
}

export const useFree = create<Free>(() => ({ broken: false, noteOpen: false }));
