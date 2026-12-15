/**
 * How much game audio waits on this phone for home (#2264): the bites' one
 * limit. Pure.
 *
 * Game bites share the phone's one storage budget with everything else it
 * keeps, and their audio leaves only once home holds it (LG1). With no limit
 * of their own, a phone away from home could fill that budget with bites and
 * refuse every other save. So past `WAITING_MAX_MS` of audio home doesn't
 * hold yet, a new bite isn't started: the screen says why and what frees
 * room. Nothing already kept is let go to make room (CLAUDE.md, "Never lose
 * the record"); a bite already recording when the limit is reached is kept.
 *
 * **GWR1 (promise): no new bite starts past the bites' limit, and none
 * kept is let go for it.**
 * - _Claim:_ in `../machine`, a tap to say a bite starts nothing while the
 *   bites the store keeps that home doesn't hold run `WAITING_MAX_MS` or
 *   more (`waitingFull` over `state.shelf`), says why (`NOTICES.full`), and
 *   changes no kept bite; once home holds enough of them, a tap starts one.
 * - _Family:_ the audio waiting (under the limit by a minute, at it, past
 *   it) × bites home holds, or won't take as they are, which don't count ×
 *   home coming to hold one × the notice dismissed and the tap made again.
 * - _Proof:_ `__tests__/machine.test.ts` "GWR1" (the limit, stuck bites,
 *   home holding one), `__tests__/runtime.test.ts` "GWR1" (the runtime
 *   follows the `stuck` port while attached), `components/game-week/
 *   index.test.tsx` "GWR1" (the notice at every tap), and www's
 *   `lib/home-link/__tests__/voice-outbox.test.ts` "GWR1" (which bites are
 *   stuck). The port is required, so a screen without it doesn't compile.
 * - _Tolerance:_ the limit is checked when a bite starts, so one recording
 *   as it is reached is kept and may pass it by its own length; a bite
 *   handed to the store and not yet kept, saved aside for a later try, or
 *   in a record this build can't read isn't counted until it is kept; bites
 *   home refused, or whose recording is gone, don't count (`stuck`), since
 *   waiting never sends them, though home's refused ones still take room.
 *
 * `WAITING_MAX_MS` is policy, not a guard: a story that outgrows it moves it
 * (CLAUDE.md, "Policy limits move with the story").
 */
import type { StoredBite } from "./ports"

/**
 * Forty minutes of bites waiting for home: forty takes of the soundbites'
 * longest, about 9.6 MB at their 32 kbps, near two fifths of the phone's
 * 25 MiB budget, the bytes Jobs notes and LeetType answers each may keep.
 * It counts how long the bites run, not their bytes, so a recording's
 * container can take somewhat more than that estimate.
 */
export const WAITING_MAX_MS = 40 * 60_000

const NONE: ReadonlySet<string> = new Set()

/**
 * How long the bites waiting for home run, together: those home doesn't
 * hold yet, but for those `stuck` names (home refused them, or their
 * recording is gone), which waiting never sends.
 */
export function waitingMs(
  bites: ReadonlyArray<StoredBite>,
  stuck: ReadonlySet<string> = NONE
): number {
  return bites
    .filter((bite) => bite.homeSince === undefined && !stuck.has(bite.id))
    .reduce((sum, bite) => sum + Math.max(0, bite.durationMs), 0)
}

/** Whether a new bite would go past the limit: none is started then. */
export function waitingFull(
  bites: ReadonlyArray<StoredBite>,
  stuck: ReadonlySet<string> = NONE
): boolean {
  return waitingMs(bites, stuck) >= WAITING_MAX_MS
}
