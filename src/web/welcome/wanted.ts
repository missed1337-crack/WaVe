/** The first page is for whoever comes to the site itself: not for an icon on a phone's screen, a link into the player or a reload of it. */
export function welcomeWanted({ search, hash, standalone }: { search: string; hash: string; standalone: boolean }): boolean {
  return !standalone && !hash.startsWith("#/") && !new URLSearchParams(search).has("bar");
}

export const standaloneNow = (): boolean =>
  matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
