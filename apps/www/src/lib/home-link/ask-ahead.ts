/**
 * What a list with a cap lets go to make room for a new one (LeetType's
 * answer notes, the grammar-lens entries) leaves as the
 * person makes that new one, maybe away from home, so nobody can ask home as
 * it goes. The Practice lane's run (`./going`, `./drain`) asks ahead instead.
 * The soundbites' records are asked about with them: none makes room since
 * their page went, but their store goes once home holds them all (C3202), and
 * only if home still does.
 *
 * **AHD1 (promise, Change-Kind: defect, #4399): what is next in line to leave
 * at a cap is asked of home again before it does.**
 * - _Claim:_ once each launch and pairing, a run sends home again each of the
 *   next `ASKED_AHEAD` in line to leave one of those lists that the phone
 *   remembers home holds. One home has lost is there again by that send, and
 *   one home answers it doesn't hold as sent no longer counts as home's, so
 *   it stays. One home gave no such answer for is asked again by the next run.
 * - _Family:_ the list (each of those) × how near its cap × what home says as
 *   it is asked (holds it, had lost it, holds other bytes, refuses it,
 *   fails, nothing, or nothing from partway on) × a new one kept between two
 *   answers × whether the list has some this build can't read × the same launch or another
 *   × the pairing (the same, another to the same home).
 * - _Proof:_ `__tests__/asked-again.test.ts`.
 * - _Tolerance:_ until a run gets that far and home answers, the list goes by
 *   what home last said, as it always has: away from home a full list would
 *   otherwise keep nothing new. So one can leave that a home put back since
 *   lacks. The same of a home put back after it was asked in this launch; of
 *   more than `ASKED_AHEAD` leaving, or refused, between two runs; of a
 *   soundbite's record home refuses as another's bytes while its own can't be
 *   read (SNH1), which waits to go again though home may have it; and of a
 *   phone too full to write down what home said. Not asked: a take's row, which
 *   goes by what home said of its recording (C2921), and a word set, which is
 *   content (C2415).
 */

/** How many next in line to leave each list a run asks about. */
export const ASKED_AHEAD = 20

let asked: { readonly pairing: string; readonly keys: Set<string> } | null =
  null

/** The app starts again, for a test. */
export const launchAgain = (): void => {
  asked = null
}

/** What home answered it holds, asked ahead under `pairing` since the app started. */
export function askedUnder(pairing: string): Set<string> {
  if (asked?.pairing !== pairing) asked = { pairing, keys: new Set() }
  return asked.keys
}
