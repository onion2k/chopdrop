/** How loud the player would have the game: chosen in the panel, kept in the save, and off and on again by a key. */
export const SOUND_LEVELS = ['off', 'quiet', 'medium', 'loud'] as const;
export type SoundLevel = (typeof SOUND_LEVELS)[number];

/** How loud each is, as a share of all there is. */
export const LOUDNESS: Readonly<Record<SoundLevel, number>> = { off: 0, quiet: 0.35, medium: 0.7, loud: 1 };

/** What it is until the player says. */
export const FIRST_LEVEL: SoundLevel = 'medium';

/** What the key makes of `now`: off, or on again as loud as it `was` last on. */
export const toggled = (now: SoundLevel, was: SoundLevel): SoundLevel =>
  now !== 'off' ? 'off' : was === 'off' ? FIRST_LEVEL : was;
