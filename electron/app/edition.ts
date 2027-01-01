export type Edition = "plain" | "encrypted";

/** A trial copy stands beside WaVe, with its own name, profile and library; its build marks it so. */
export const isTrial = (manifest: { waveTrial?: unknown }): boolean => manifest.waveTrial === true;

/** Where a trial copy's core keeps its library, its cache and its key. */
export const trialCore = (userData: string): Record<string, string> => ({
  XDG_DATA_HOME: userData,
  XDG_CACHE_HOME: userData,
  XDG_STATE_HOME: userData,
  NUVO_CORE_KEYRING_SERVICE: "wave-test-core",
});

export const editionOf = (manifest: { nuvoEdition?: unknown }): Edition => (manifest.nuvoEdition === "encrypted" ? "encrypted" : "plain");

// The standard edition keeps the feed every earlier release reads, so those installs update into it
export const updateChannel = (edition: Edition): string | null => (edition === "encrypted" ? "encrypted" : null);
