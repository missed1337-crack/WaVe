/** Songs whose author keeps them for SoundCloud's own player: it gives no sound to any other. */
const locked = new Set<string>();
const MOST = 500;

export const isLocked = (trackId: string): boolean => locked.has(trackId);

export function noteLocked(trackId: string): void {
  if (locked.size >= MOST) locked.clear();
  locked.add(trackId);
}
