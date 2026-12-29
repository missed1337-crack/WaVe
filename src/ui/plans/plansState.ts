import { create } from "zustand";

export const usePlans = create<{ open: boolean }>(() => ({ open: false }));

/** Roubles a month; a year costs ten of them. */
export const PRICE = { plus: 99, pro: 199 } as const;
export const YEAR_MONTHS = 10;
export const CONTACT = "https://t.me/devmode_wtf";
