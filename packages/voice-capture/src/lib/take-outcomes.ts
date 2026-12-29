/**
 * Every take's outcome, from whichever screen recorded it (CK2, #2381): how
 * it ended, how long the microphone took to open, how long it ran and how
 * loud it got. The two runtimes (`takeKit`, `takePattern`) report each
 * ending here as their step records it, so no screen has to; the app
 * installs where outcomes go once, at boot (`setTakeOutcomes`), as it
 * installs the storage budget (`./room`).
 *
 * Nothing of what was said: no audio, no words, no item content (the
 * owner's C3, #2369). `answers` is the screen's id for its item, so it is
 * left out too.
 *
 * Without an installed sink nothing is reported: the web builds' tests, and
 * this package's.
 *
 * **VC6: a take lost once its screen had gone is told.**
 *
 * - _Claim:_ a take that ends without being kept, because the recording
 *   failed or the phone had no room for it or refused it, is told to the
 *   person where they are. If the kit had been told its screen left it
 *   (`leave`: the screen went, or moved on to another item; or the page
 *   hidden while the microphone opened or recorded; `TakeEnded`'s `left`),
 *   the shell's notice says it once, by what the take was, with the way to
 *   make room when there was none, and the take pattern's parts don't say it
 *   again. Otherwise its screen, still on it, does. One whose write storage
 *   refused is held in memory instead, on the screens that hold them (`HOLDS`), and the app's notice says so wherever
 *   the person is, its own screen included, with Try again (`./held-takes`). Every screen that records
 *   tells the kit as it goes, or moves on to another item. A card that waited
 *   on the take still shows that it has none, and what to do about it. Studio,
 *   which runs its own takes, says it on its next Start. A bite Game Week's
 *   store refused, and still tries to keep, is told as that (`gameBite`).
 * - _Family:_ whether and how the screen leaves the take (`leave` as it
 *   records or as it is being kept; the page hidden; its week seen to have
 *   closed, the cards giving way to the read-back; not at all), how the
 *   take ends (each `TakeEnding`), and who runs it: the kit, the take
 *   pattern, a screen whose own machine embeds the pattern (Game Week), and
 *   Studio.
 * - _Proof:_ `__tests__/take-outcomes.test.ts` (every ending, however the
 *   screen leaves, through the kit and the pattern); `take-list.test.tsx` and
 *   `take-family.test.tsx` in `@some-ui/shared` (the parts leave it to the
 *   shell, which is told each time, on every generated trace); Game Week's
 *   `runtime.test.ts`, Studio's `studio.test.ts` and Rust Rounds'
 *   `runtime.test.ts` (each way on from a note); www's `not-kept.test.tsx`
 *   (the notice, its way to make room, its Try again, and a start after one
 *   nobody read), `__tests__/held-takes.test.ts` (each order of refusing,
 *   trying and closing, over one screen and several), and its interview week's and
 *   Studio's Spoken's `runtime.test.ts` (a page gone while its runtime stays,
 *   and the week closing). That every screen that records has words, and a
 *   page that makes room, is the type `TakeScreen`. That each calls `leave`
 *   was read screen by screen; nothing fails for a new one that doesn't.
 * - _Tolerance:_ a take too short to keep, or let go before the microphone
 *   listened, is said only by its own screen, on return. One held is lost if
 *   the app closes, the notice is closed, or `HELD_TAKES_MAX` were refused
 *   after it, which its notice says. One a try kept is found at the
 *   next start, and shown but where its week or idea is done with, when it
 *   goes home unshown (C3019).
 *   What was not closed is said again at the next start, unless storage
 *   refused that note too. The app closed while a take records or is being
 *   kept says nothing (C3043). A list at its cap holds none, nor
 *   does a screen `HOLDS` or a line `mayComeLate` leaves out, or Studio's own
 *   takes: those are lost as they are refused. `gameBite`'s notice stays until it is closed, though a later try
 *   may have kept the bite.
 */
import type { TakeScreen } from "@some-ui/intent-kit"
import { reportNotKept } from "@some-ui/intent-kit"

import type { TakeEnded, TakeKitState } from "./take-kit"

export type TakeOutcome = {
  /** The screen, as its ports name it (`TakeKitPorts.screen`). */
  readonly screen: TakeScreen
  readonly ended: TakeEnded
  /** Milliseconds since the epoch; null when the start carried no time. */
  readonly startedAt: number | null
  readonly readyMs: number | null
  readonly durationMs: number | null
  /** The loudest measured level, 0 to 1; null when nothing was measured. */
  readonly peak: number | null
}

type TakeOutcomes = (outcome: TakeOutcome) => void

let sink: TakeOutcomes | null = null

/** Where every take's outcome goes from now on; null for nowhere. */
export function setTakeOutcomes(next: TakeOutcomes | null): void {
  sink = next
}

/**
 * Whether `ended` is the shell's to say, so its screen doesn't (VC6): a take
 * lost once its screen had gone, or one held to be tried again, wherever the
 * person is, since the app's notice is what offers it.
 */
export const lostUnseen = (ended: TakeEnded): boolean =>
  ended.held === true || (ended.left && isLost(ended))

const isLost = ({ ending }: TakeEnded): boolean =>
  ending === "full" || ending === "failed"

/** Tells the person of `ended`, if it was lost, where no screen will (VC6). */
export function tellLost(screen: TakeScreen, ended: TakeEnded): void {
  // One held isn't lost: its own notice says it (`./held-takes`).
  if (isLost(ended) && ended.held !== true)
    reportNotKept(`take:${screen}`, ended.ending === "full" ? "full" : "failed")
}

/**
 * Tells the person of the take `after` ended, when it was lost once its
 * screen had gone (VC6). A screen whose own machine embeds the pattern's
 * step calls it for itself; the kit's runtimes do through `reportTakeEnded`.
 */
export function tellLostTake(
  screen: TakeScreen,
  before: TakeKitState,
  after: TakeKitState
): void {
  const { ended } = after
  if (ended === null || ended === before.ended || !ended.left) return
  tellLost(screen, ended)
}

/** The outcome `after` records, when its step ended a take `before` had not. */
function takeOutcomeOf(
  screen: TakeScreen,
  before: TakeKitState,
  after: TakeKitState
): TakeOutcome | null {
  const { ended } = after
  if (ended === null || ended === before.ended) return null
  return {
    screen,
    ended,
    startedAt: after.startedAt,
    readyMs: after.readyMs,
    durationMs: after.durationMs,
    peak: after.peak,
  }
}

/**
 * Tells the person of the take `after` ended when it was lost unseen (VC6),
 * and hands it to the sink. A sink that throws is skipped:
 * a take's ending is the screen's, and never waits on its report.
 */
export function reportTakeEnded(
  screen: TakeScreen,
  before: TakeKitState,
  after: TakeKitState
): void {
  tellLostTake(screen, before, after)
  if (sink === null) return
  const outcome = takeOutcomeOf(screen, before, after)
  if (outcome === null) return
  try {
    sink(outcome)
  } catch {
    // Ignored: the outcome is lost, the take is not.
  }
}
