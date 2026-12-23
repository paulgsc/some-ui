/**
 * What was said and could not be kept: its audio, in the app's memory, until
 * the person keeps it or throws it away (#4253). The take's runtimes hand
 * each keep through `keepOrHold`, so no screen has to; the app says what is
 * held over whatever screen is open (`heldTakes`), since a take outlives the
 * screen it was said on.
 *
 * **FP1: on a full phone a take is refused before it is said, or its audio
 * is held until the person chooses.**
 *
 * - _Claim:_ a take started through the take kit, the take pattern or
 *   Studio's Record opens no microphone while the device has no room for
 *   the longest it may run (`roomForTake`, in `takeRunner`), and says so;
 *   and one whose keep answers `full` or `failed` is held here with its
 *   audio, its time and what it answers, until `keep` keeps it or `discard`
 *   is asked for.
 * - _Family:_ why it can't be kept (the device's room, a store's own count
 *   or bytes, the browser's storage refusing the list) × when the room went
 *   (before the take, while it ran) × what the person does (keeps it with
 *   room made or not, throws it away, records another first, leaves the
 *   screen) × how many are held.
 * - _Proof:_ `__tests__/held-takes.test.ts` (the room asked first, through
 *   the kit and the pattern, and each hold, retry and discard); www's
 *   `lib/takes-desk/__tests__/full-phone.test.ts` (both desks, over the
 *   real shelf's refusal and a list storage refuses) and
 *   `components/__tests__/held-takes.test.tsx` (what is said and its buttons); Studio's
 *   `studio.test.ts`.
 * - _Tolerance:_ closing the app, or Android ending it, loses what is held.
 *   Room that can't be measured lets a take start. Game Week holds its own
 *   bites (GWB19).
 */
import { createListeners } from "@some-ui/core-utils"

/** Why a take isn't kept: no room for it, or the store failed. */
type NotKept = "full" | "failed"

/** Keeps one take, then says how it went. */
type KeepAttempt = (done: (outcome: "kept" | NotKept) => void) => void

/** One take held in memory. */
export type HeldTake = {
  readonly id: number
  /** What the last try to keep it came to. */
  readonly why: NotKept
  /** A try is under way. */
  readonly trying: boolean
}

export type HeldTakes = {
  /** The takes held, oldest first; the same array while nothing changed. */
  readonly getSnapshot: () => ReadonlyArray<HeldTake>
  readonly subscribe: (listener: () => void) => () => void
  /** Holds what `again` keeps, until it does. */
  readonly hold: (why: NotKept, again: KeepAttempt) => void
  /** Tries to keep it again; nothing while a try is under way. */
  readonly keep: (id: number) => void
  /** Throws it away for good: only on the person's own act. */
  readonly discard: (id: number) => void
}

export function createHeldTakes(): HeldTakes {
  const listeners = createListeners()
  const attempts = new Map<number, KeepAttempt>()
  let held: ReadonlyArray<HeldTake> = []
  let made = 0
  const set = (next: ReadonlyArray<HeldTake>): void => {
    held = next
    listeners.notify()
  }
  const drop = (id: number): void => {
    attempts.delete(id)
    set(held.filter((each) => each.id !== id))
  }
  const change = (id: number, to: Partial<HeldTake>): void =>
    set(held.map((each) => (each.id === id ? { ...each, ...to } : each)))

  return {
    getSnapshot: () => held,
    subscribe: listeners.add,
    hold: (why, again): void => {
      made += 1
      attempts.set(made, again)
      set([...held, { id: made, why, trying: false }])
    },
    keep: (id): void => {
      const again = attempts.get(id)
      if (again === undefined || held.some((h) => h.id === id && h.trying))
        return
      change(id, { trying: true })
      let answered = false
      again((outcome) => {
        // Once: a second answer is for nobody.
        if (answered) return
        answered = true
        if (outcome === "kept") drop(id)
        else change(id, { why: outcome, trying: false })
      })
    },
    discard: (id): void => {
      // One being kept may land yet, so it isn't also thrown away.
      if (held.some((each) => each.id === id && !each.trying)) drop(id)
    },
  }
}

/** The phone's held takes, whichever screen they were said on. */
export const heldTakes: HeldTakes = createHeldTakes()

/** What a keep answers (`KeepResult`), as this reads it. */
type Kept = { readonly outcome: "kept"; readonly id: string }
type Unkept = { readonly outcome: NotKept; readonly held?: true }

/**
 * Runs `keep`, telling `told` how it went, once; what it didn't keep is held
 * (`held`), and `later` hears the id once a later try keeps it.
 */
export function keepOrHold(
  keep: (done: (result: Kept | Unkept) => void) => void,
  told: (result: Kept | Unkept) => void,
  later: (id: string) => void
): void {
  let answered = false
  keep((result) => {
    // Once: a second answer is for nobody.
    if (answered) return
    answered = true
    if (result.outcome === "kept") {
      told(result)
      return
    }
    heldTakes.hold(result.outcome, (done) =>
      keep((again) => {
        done(again.outcome)
        if (again.outcome === "kept") later(again.id)
      })
    )
    told({ outcome: result.outcome, held: true })
  })
}
