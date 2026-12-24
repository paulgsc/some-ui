/**
 * The steps of one run with home, one after another (STEP1, #4340).
 *
 * **STEP1 (promise): a step home fails at holds back no step that doesn't
 * need it.**
 * - _Claim:_ `inSteps` runs each step it is given whether or not one before
 *   it ended `failed`, and ends as the first that failed did. The lanes with
 *   more than one step (Jobs with the interview week, Rust Rounds, voice;
 *   apps/www's `lib/home-link`) run theirs through it, and Practice's
 *   (`drain`) keeps the same rule in its own code; a step that needs
 *   the one before it is joined to it by `onceSynced`, which says why there.
 * - _Family:_ which steps fail × how each step ends (synced, failed,
 *   forgotten, thrown) × which steps need another.
 * - _Proof:_ `__tests__/steps.test.ts` runs every such ending of four steps;
 *   the "STEP1" tests of each lane fail in turn each step that has another
 *   after it; Practice's fail its first two, the shelf's removals and the sessions copy.
 * - _Tolerance:_ `forgotten` (home no longer knows this phone) ends the run,
 *   and so does what a step throws: no answer, a stop, or a fault on this
 *   phone (a store it can't read). Once home says it
 *   is busy (`429`), the link answers for it, so the steps after ask home
 *   nothing. Inside a step, one thing home fails at may still hold back that
 *   step's next ones (#4349).
 */
import { assertNever } from "./assert-never"
import type { HomeExchanged } from "./home-exchange"

/** One step of a run. Throws what `send` throws. */
export type Step = () => Promise<HomeExchanged>

/** Runs `steps` in order, and says how the run ended (STEP1). */
export async function inSteps(
  steps: ReadonlyArray<Step>
): Promise<HomeExchanged> {
  let first: HomeExchanged = { kind: "synced" }
  for (const step of steps) {
    const ended = await step()
    switch (ended.kind) {
      case "forgotten": {
        return ended
      }
      case "failed": {
        if (first.kind === "synced") first = ended
        break
      }
      case "synced": {
        break
      }
      default: {
        return assertNever(ended)
      }
    }
  }
  return first
}

/** `needed`, then `step`, which can't go without it: only once it synced. */
export function onceSynced(needed: Step, step: Step): Step {
  return async () => {
    const ended = await needed()
    return ended.kind === "synced" ? step() : ended
  }
}
