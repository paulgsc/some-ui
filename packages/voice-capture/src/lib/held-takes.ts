/**
 * The takes this phone's storage refused, held in memory so their words
 * aren't lost at once (#4224): each with the `keep` that was refused, which
 * Try again runs once more. The runtimes hold each (`takeKit`,
 * `takePattern`); the shell's notice says them and offers Try again
 * (www's `lib/not-kept`).
 *
 * One a screen, the last it was refused, and `HELD_TAKES_MAX` in all, the
 * oldest going first, since audio in memory is the app's own room: a take is
 * at most three minutes, about 720 KB, so what is held stays near 2 MB. It
 * is held until it is kept, said again, closed by the person, or the app
 * closes.
 */
import { createListeners } from "@some-ui/core-utils"
import type { TakeScreen } from "@some-ui/intent-kit"

import type { KeepResult } from "./take-kit"

/** The most takes held at once, over every screen. */
export const HELD_TAKES_MAX = 3

/** A held take, as the notice says it. */
export type HeldTake = {
  /**
   * `kept`: a try kept it. `dropped`: it made room for others held since, and
   * is lost. Neither has audio held here.
   */
  readonly at: "held" | "trying" | "kept" | "dropped"
  /** Why it was last refused. */
  readonly why: Exclude<KeepResult["outcome"], "kept">
  /** How many times it was tried again and refused. */
  readonly tries: number
}

type Holding = {
  readonly answers: string
  readonly keep: (done: (result: KeepResult) => void) => void
  readonly onKept: (id: string) => void
}

const listeners = createListeners()
let shown: ReadonlyMap<TakeScreen, HeldTake> = new Map()
/** Each held take's audio, in its `keep`, by screen, oldest first. */
const holdings = new Map<TakeScreen, Holding>()

const show = (screen: TakeScreen, take: HeldTake | null): void => {
  const next = new Map(shown)
  if (take === null) next.delete(screen)
  else next.set(screen, take)
  shown = next
  listeners.notify()
}

/**
 * What is held now, by screen; the same map until it changes. One that goes
 * from it was closed or said again: nothing is left to say of it.
 */
export const heldTakes = {
  getSnapshot: (): ReadonlyMap<TakeScreen, HeldTake> => shown,
  subscribe: listeners.add,
}

/** Lets the take held for `screen` go: closed by the person. */
export function letHeldGo(screen: TakeScreen): void {
  holdings.delete(screen)
  if (shown.has(screen)) show(screen, null)
}

/** Holds a take `screen`'s storage refused; `keep` is what refused it. */
export function holdTake(
  screen: TakeScreen,
  why: HeldTake["why"],
  holding: Holding
): void {
  holdings.delete(screen)
  holdings.set(screen, holding)
  for (const oldest of holdings.keys()) {
    if (holdings.size <= HELD_TAKES_MAX) break
    holdings.delete(oldest)
    const take = shown.get(oldest)
    if (take !== undefined) show(oldest, { ...take, at: "dropped" })
  }
  show(screen, { at: "held", why, tries: 0 })
}

/**
 * The item `answers` has a new take, kept, on a screen where the newest
 * takes the place of the one before: the one held for it was said again, and
 * kept now it would take that place back.
 */
export function heldSaidAgain(screen: TakeScreen, answers: string): void {
  if (holdings.get(screen)?.answers === answers) letHeldGo(screen)
}

/** Tries to keep the take held for `screen` once more; once at a time. */
export function tryHeldAgain(screen: TakeScreen): void {
  const holding = holdings.get(screen)
  const take = shown.get(screen)
  if (holding === undefined || take?.at !== "held") return
  show(screen, { ...take, at: "trying" })
  let answered = false
  holding.keep((result) => {
    if (answered) return
    answered = true
    if (result.outcome === "kept") {
      // Another refused meanwhile holds its own place.
      if (holdings.get(screen) === holding) {
        holdings.delete(screen)
        show(screen, { ...take, at: "kept" })
      }
      holding.onKept(result.id)
    } else if (holdings.get(screen) === holding) {
      show(screen, {
        at: "held",
        why: result.outcome,
        tries: take.tries + 1,
      })
    }
  })
}
