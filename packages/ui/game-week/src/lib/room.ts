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
 *   it) × bites home holds, which don't count × home coming to hold one.
 * - _Proof:_ `__tests__/machine.test.ts` "#2264".
 * - _Tolerance:_ the limit is checked when a bite starts, so one recording
 *   as it is reached is kept and may pass it by its own length; a bite
 *   handed to the store and not yet kept isn't counted until it is; bites
 *   home refused stay on the phone and count until they leave it.
 *
 * `WAITING_MAX_MS` is policy, not a guard: a story that outgrows it moves it
 * (CLAUDE.md, "Policy limits move with the story").
 */
import type { StoredBite } from "./ports"

/**
 * Forty minutes of bites waiting for home: forty takes of the soundbites'
 * longest, about 9.6 MB at their 32 kbps, near two fifths of the phone's
 * 25 MiB budget, as Jobs notes and LeetType answers each have.
 */
export const WAITING_MAX_MS = 40 * 60_000

/** How long the bites home doesn't hold yet run, together. */
export function waitingMs(bites: ReadonlyArray<StoredBite>): number {
  return bites
    .filter((bite) => bite.homeSince === undefined)
    .reduce((sum, bite) => sum + Math.max(0, bite.durationMs), 0)
}

/** Whether a new bite would go past the limit: none is started then. */
export function waitingFull(bites: ReadonlyArray<StoredBite>): boolean {
  return waitingMs(bites) >= WAITING_MAX_MS
}
