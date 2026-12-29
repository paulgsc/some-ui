/**
 * The takes this phone's storage refused to write, held in memory so their
 * words aren't lost at once (#4224). Each is held as the write that was
 * refused (`KeepResult`'s `again`): its sound with its entry, made as the
 * take ended, so a later try stores it as what it is, said when it was and
 * about what it was about, whatever the screen has gone on to.
 *
 * A try only writes. Which takes its item has may have moved since (one said
 * again, words typed, an idea sent), so nothing is told to the screen: the
 * next start finds the take on the shelf and puts it where it belongs, as
 * it does any whose list lacks it (KS1, `./take-shelf`).
 *
 * `HELD_TAKES_MAX` in all, over every screen, the oldest going first, since
 * sound in memory is the app's own room: a take the kit records runs three
 * minutes at most, about 720 KB, so what is held stays near 2 MB.
 *
 * The runtimes hold each (`takeKit`, `takePattern`); the app's notice says
 * them and offers Try again (www's `components/not-kept-notice`).
 */
import { createListeners } from "@some-ui/core-utils"
import type { TakeScreen } from "@some-ui/intent-kit"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import type { KeepResult } from "./take-kit"

/** The most takes held at once, over every screen. */
export const HELD_TAKES_MAX = 3

/** Why a take was refused. */
type Why = Exclude<KeepResult["outcome"], "kept">

/** What a screen's takes came to, as the notice says it; until it is closed. */
export type HeldTakes = {
  /** How many are held now. */
  readonly held: number
  readonly trying: boolean
  /** Why the last was refused. */
  readonly why: Why
  /** Whether a try has been refused. */
  readonly refusedAgain: boolean
  /** How many were kept by a try. */
  readonly kept: number
  /** How many went to make room for others, and are lost. */
  readonly dropped: number
}

/** The write that was refused, to be made again: resolves once it lands. */
type Again = () => Promise<Why | "kept">

const listeners = createListeners()
let shown: ReadonlyMap<TakeScreen, HeldTakes> = new Map()
/** Every held take, the oldest first. */
let holdings: ReadonlyArray<{
  readonly screen: TakeScreen
  readonly again: Again
}> = []

const NONE: HeldTakes = {
  held: 0,
  trying: false,
  why: "failed",
  refusedAgain: false,
  kept: 0,
  dropped: 0,
}

const change = (screen: TakeScreen, by: Partial<HeldTakes>): void => {
  shown = new Map(shown).set(screen, {
    ...(shown.get(screen) ?? NONE),
    ...by,
    held: holdings.filter((each) => each.screen === screen).length,
  })
  listeners.notify()
}

/** What is held, and what became of it, by screen; the same map until it changes. */
export const heldTakes = {
  getSnapshot: (): ReadonlyMap<TakeScreen, HeldTakes> => shown,
  subscribe: listeners.add,
}

/** Holds a take `screen`'s storage refused, `again` being that write. */
export function holdTake(screen: TakeScreen, why: Why, again: Again): void {
  reportFailure({
    port: `take refused, held (${screen})`,
    error: {
      ...toIntentError(new Error(`storage refused the write: ${why}`)),
      summary: "This device didn't keep a take yet.",
    },
  })
  holdings = [...holdings, { screen, again }]
  const [oldest] = holdings
  if (oldest !== undefined && holdings.length > HELD_TAKES_MAX) {
    holdings = holdings.slice(1)
    change(oldest.screen, {
      dropped: (shown.get(oldest.screen)?.dropped ?? 0) + 1,
    })
  }
  change(screen, { why })
}

/** The person closed what is said of `screen`'s: those still held go. */
export function letHeldGo(screen: TakeScreen): void {
  holdings = holdings.filter((each) => each.screen !== screen)
  const next = new Map(shown)
  if (next.delete(screen)) {
    shown = next
    listeners.notify()
  }
}

/**
 * Tries to write each of `screen`'s held takes once more, the oldest first,
 * one at a time; nothing while they are being tried. One closed or dropped
 * as its write is under way may land all the same.
 */
export async function tryHeldAgain(screen: TakeScreen): Promise<void> {
  const mine = holdings.filter((each) => each.screen === screen)
  if (mine.length === 0 || shown.get(screen)?.trying === true) return
  change(screen, { trying: true })
  for (const holding of mine) {
    if (!holdings.includes(holding)) continue
    // Ignored: `again` says how it went, and one that throws was refused.
    const went = await holding.again().catch((): Why => "failed")
    if (!shown.has(screen)) return
    if (went === "kept") {
      const wasHeld = holdings.includes(holding)
      holdings = holdings.filter((each) => each !== holding)
      const { kept = 0, dropped = 0 } = shown.get(screen) ?? {}
      // One dropped as it was written isn't lost after all.
      change(screen, {
        kept: kept + 1,
        dropped: wasHeld ? dropped : Math.max(0, dropped - 1),
      })
    } else change(screen, { why: went, refusedAgain: true })
  }
  if (shown.has(screen)) change(screen, { trying: false })
}
