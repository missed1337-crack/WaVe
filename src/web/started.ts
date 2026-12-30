let tell: () => void = () => undefined;

/** Kept once the player's page has been drawn and can play. */
export const playerStarted = new Promise<void>((resolve) => {
  tell = resolve;
});
export const sayStarted = (): void => tell();
