/**
 * How much game audio waits on this phone for home (#2264), and the bites'
 * limit on it. Pure.
 *
 * The take pattern's `full: "refuse"` (`@some-ui/voice-capture`), measured
 * in how long the bites waiting run rather than in how many: past the limit,
 * no new bite starts, the screen says why and what frees room, and nothing
 * kept is let go for it (call C2410).
 *
 * **GWR1 (promise): no new bite starts past the bites' limit, and none
 * kept is let go for it.**
 * - _Claim:_ in `../machine`, a tap to say a bite starts nothing while the
 *   bites the store keeps, less those home holds and those `doneWaiting`
 *   names, run the limit or more (`waitingFull` over `state.shelf` and
 *   `state.doneWaiting`, against `state.waitingMaxMs`), says why
 *   (`atLimitLine`), and changes no kept bite; once home holds enough of
 *   them, or enough stop waiting, a tap starts one.
 * - _Family:_ the audio waiting (under the limit by a minute, at it, past
 *   it) × bites home holds (by the record's stamp, or by home's word), home
 *   refused and nobody tried again, or whose recording is gone, which don't
 *   count × home coming to hold one, or one stopping waiting × the notice
 *   dismissed and the tap made again.
 * - _Proof:_ `__tests__/machine.test.ts` "GWR1" (the limit, bites done
 *   waiting, home holding one), `__tests__/runtime.test.ts` "GWR1" (the
 *   runtime follows the `doneWaiting` port while attached),
 *   `components/game-week/index.test.tsx` "GWR1" (the notice at every tap),
 *   and www's `lib/home-link/__tests__/voice-outbox.test.ts` "GWR1" (which
 *   bites are done waiting). The port is required, so a screen without it
 *   doesn't compile.
 * - _Tolerance:_ the limit is checked when a bite starts, so one recording
 *   as it is reached is kept and may pass it by its own length; a bite
 *   handed to the store and not yet kept, saved aside for a later try, or
 *   in a record this build can't read isn't counted until it is kept; nor is
 *   one a home held whose sound is still here for another home (HP1); bites
 *   home refused, or whose recording is gone, don't count, since waiting
 *   never sends them, though home's refused ones still take room.
 */
import type { StoredBite } from "./ports"

/**
 * Forty minutes of bites waiting for home: forty takes of the soundbites'
 * longest, about 9.6 MB at their 32 kbps, near two fifths of the phone's
 * 25 MiB budget, the bytes Jobs notes and LeetType answers each may keep.
 * It counts how long the bites run, not their bytes, so a recording's
 * container can take somewhat more than that estimate. Policy (CLAUDE.md,
 * "Policy limits move with the story"), and the owner's to set (#3984).
 */
export const BITES_WAITING_MS_MAX = 40 * 60_000

/**
 * How long the bites waiting for home run, together: those the record
 * doesn't stamp as home's, less those `doneWaiting` names (home holds them,
 * refused them, or their recording is gone).
 */
function waitingMs(
  bites: ReadonlyArray<StoredBite>,
  doneWaiting: ReadonlySet<string>
): number {
  return bites
    .filter((bite) => bite.homeSince === undefined && !doneWaiting.has(bite.id))
    .reduce((sum, bite) => sum + Math.max(0, bite.durationMs), 0)
}

/** Whether a new bite would go past `limitMs`: none is started then. */
export function waitingFull(
  bites: ReadonlyArray<StoredBite>,
  doneWaiting: ReadonlySet<string>,
  limitMs: number
): boolean {
  return waitingMs(bites, doneWaiting) >= limitMs
}
