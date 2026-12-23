/** What is said of recordings held in the app's memory (FP1), in the person's terms. */
const others = (more: boolean): string =>
  more ? " More than one waits; this is the first." : ""

export const HELD_TAKES = {
  said: {
    full: (more: boolean): string =>
      `This phone is full, so what you just said isn't kept yet. It's held while the app stays open, and closing the app loses it.${others(more)}`,
    failed: (more: boolean): string =>
      `What you just said couldn't be kept yet. It's held while the app stays open, and closing the app loses it.${others(more)}`,
  },
  keep: "Keep it",
  keeping: "Keeping it…",
  throwAway: "Throw it away",
  throwAwaySure: "Tap again to throw it away for good",
} as const
