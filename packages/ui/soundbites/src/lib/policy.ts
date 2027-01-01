import type { Soundbite } from "./types"

/** A soundbite stops itself, and is kept, at one minute. */
export const SOUNDBITE_MAX_MS = 60_000

/** The recorder's target bitrate: Opus is clear for a voice at 32 kbps. */
export const SOUNDBITE_BITS_PER_SECOND = 32_000

/** One full-length take at the target bitrate, for budgeting its storage. */
export const SOUNDBITE_TAKE_MAX_BYTES =
  (SOUNDBITE_MAX_MS / 1000) * (SOUNDBITE_BITS_PER_SECOND / 8)

/** How often a take's clock and level are read while it records. */
export const TAKE_TICK_MS = 100

/** Shorter than this is a stray double-tap, not something said. */
export const SOUNDBITE_MIN_MS = 1_000

/** A take's bounds, as the voice-capture take reads them. */
export const SOUNDBITE_TAKE_LIMITS = {
  minMs: SOUNDBITE_MIN_MS,
  maxMs: SOUNDBITE_MAX_MS,
} as const

/** Newest first. */
export function byNewest(bites: ReadonlyArray<Soundbite>): Array<Soundbite> {
  return [...bites].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
}

/**
 * The longest a Build Journal episode's takes may run in total: six minutes,
 * a version 2 primer's budget (`@some-ui/video-render`'s
 * `PRIMER_V2_BUDGET_MS`, held equal by `journal/__tests__/primer.test.ts`;
 * this module is the contract's, which imports no other workspace).
 */
export const JOURNAL_BUDGET_MAX_MS = 360_000

/**
 * The most take audio the phone keeps for the Build Journal and Studio's
 * projects together: twice a full budget at the target bitrate, since the
 * recorder's rate is a target, not a promise.
 */
export const JOURNAL_TAKES_MAX_BYTES =
  2 * (JOURNAL_BUDGET_MAX_MS / 1_000) * (SOUNDBITE_BITS_PER_SECOND / 8)
