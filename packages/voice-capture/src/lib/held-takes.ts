/**
 * The takes this phone's storage refused to write, held in memory so their
 * words aren't lost at once (#4224). Each is held as the write that was
 * refused (`KeepResult`'s `again`): its sound with its entry, made as the
 * take ended, so a later try stores it as what it is, said when it was and
 * about what it was about, whatever the screen has gone on to.
 *
 * A try only writes. Which takes its item has may have moved since, so
 * nothing is told to the screen: the next start finds the take on the shelf,
 * as it does any whose list lacks it (KS1, `./take-shelf`), and shows it. Where
 * a newer was said since, that one stays the item's, and the late one is
 * listed beside it; on the Rust week and an idea said again, once the newer
 * was sent, the week is over or the idea was set aside, it goes home set
 * aside and isn't shown (C3019). Only takes that is right
 * for are held (`HOLDS`).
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

/**
 * Whether a take each screen's storage refused is held. Only where the next
 * start puts one written late where it belongs, whatever was done since: an
 * item is one thing for good (a question of a week, a card of a set, a
 * session, a day), and
 * nothing but another take answers it. A desk with one line for which that
 * isn't so leaves that line's `again` out (www's `takes-desk/pattern`,
 * `mayComeLate`). `false` is a take still lost as it is refused (#4224):
 *
 * - `jobs.notes`, `topik.scene-voice`: the scout form and the next scene's
 *   ask are one name for each in turn, so a late one would join the next;
 * - `studio.new-idea`, `studio.idea-answers`: typed words can answer
 *   instead, and a late take would stand in front of them. The answers'
 *   desk says its own refusals, so holding one there is that desk's to
 *   leave unsaid too (`lostUnseen`);
 * - `rust-rounds.note`, `leetype.spoken-answer`, `topik.shop`,
 *   `topik.grammar-lens`, `studio.video-notes`: what was being answered
 *   takes its take as it is kept, and may have gone on without one;
 * - `soundbites`, `game-week`: stores of their own, which offer no write to
 *   make again.
 */
const HOLDS: Readonly<Record<TakeScreen, boolean>> = {
  "clock.today": true,
  "game-week": false,
  "interview-week": true,
  "jobs.notes": false,
  "leetype.spoken-answer": false,
  quickfire: true,
  "reflection.voice": true,
  "rust-rounds.note": false,
  "rust-rounds.week": true,
  soundbites: false,
  speak: true,
  "studio.idea-answers": false,
  "studio.idea-say-again": true,
  "studio.new-idea": false,
  "studio.take-library": true,
  "studio.video-notes": false,
  "topik.grammar-lens": false,
  "topik.scene-voice": false,
  "topik.shop": false,
}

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

/** The tries under way: closing a screen's notice ends its own. */
const tries = new Map<TakeScreen, symbol>()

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

/**
 * What a screen's runtime hears of how its take was kept: a refusal whose
 * write can be made again is held where the screen holds takes, and is
 * otherwise a refusal like any other, with nothing to make again.
 */
export function heldOrLost(screen: TakeScreen, result: KeepResult): KeepResult {
  if (result.outcome === "kept" || result.again === undefined) return result
  if (!HOLDS[screen]) return { outcome: result.outcome }
  holdTake(screen, result.outcome, result.again)
  return result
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
  // None was held: whatever a try came to was of others.
  const isFirst = (shown.get(screen)?.held ?? 0) === 0
  change(screen, isFirst ? { why, refusedAgain: false } : { why })
}

/** The person closed what is said of `screen`'s: those still held go. */
export function letHeldGo(screen: TakeScreen): void {
  tries.delete(screen)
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
  if (mine.length === 0 || tries.has(screen)) return
  const turn = Symbol(screen)
  tries.set(screen, turn)
  change(screen, { trying: true })
  for (const holding of mine) {
    if (!holdings.includes(holding)) continue
    // Ignored: `again` says how it went, and one that throws was refused.
    const went = await holding.again().catch((): Why => "failed")
    // Closed meanwhile: what is said now is of takes refused since.
    if (tries.get(screen) !== turn) return
    const wasHeld = holdings.includes(holding)
    if (went === "kept") {
      holdings = holdings.filter((each) => each !== holding)
      const { kept = 0, dropped = 0 } = shown.get(screen) ?? {}
      // One dropped as it was written isn't lost after all.
      change(screen, {
        kept: kept + 1,
        dropped: wasHeld ? dropped : Math.max(0, dropped - 1),
      })
    } else if (wasHeld) change(screen, { why: went, refusedAgain: true })
  }
  tries.delete(screen)
  change(screen, { trying: false })
}
