/** Lets go of a city. */
export type Release = () => void;
/** Resolves to null when another tab is playing this city. `patience` is how many milliseconds to wait for that tab to let go. */
export type Claim = (id: string, patience: number) => Promise<Release | null>;

/**
 * Marks a city as being played in this tab, so two tabs never save over each
 * other. The browser lets go by itself when a tab closes or reloads.
 */
export const claimCity: Claim = (id, patience) => {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  // Very old browsers cannot tell tabs apart, so there the last tab to save wins.
  if (!locks) return Promise.resolve(() => {});
  return new Promise((resolve) => {
    const giveUp = new AbortController();
    const timer = setTimeout(() => giveUp.abort(), patience);
    const hold = () => {
      clearTimeout(timer);
      return new Promise<void>((letGo) => resolve(letGo));
    };
    locks.request(`mayor-city-${id}`, { signal: giveUp.signal }, hold).catch(() => {
      clearTimeout(timer);
      // Anything but running out of patience means locks do not work here at all.
      resolve(giveUp.signal.aborted ? null : () => {});
    });
  });
};
