/**
 * Away from home as one state the phone knows (#2928): home's name answers
 * only on the home network, so off it every request waits out the connect
 * timeout and finds nothing. Pure; `./runtime` keeps the timer and feeds the
 * events, `./model` holds the state.
 *
 * **AW1: away from home is said once and waited out, not a failure per call.**
 *
 * - _Claim:_ once a request to home other than a pairing's or an Unpair's
 *   finds no answer (a refused connection or a timeout, `native-http`'s
 *   `HomeNoAnswerError`; or a name this phone can't find or a certificate
 *   it doesn't trust, which are held the same but said as themselves, NA1
 *   in `__tests__/blocked.test.ts`; or home's door answering for its server,
 *   a `502` or `504`, held and said the same way, HR1 in
 *   `__tests__/home-restart.test.ts`), the link tells it once (`report`, as the stretch
 *   starts) and, until home answers, sends nothing the phone starts on its
 *   own (a lane's drain, a screen's read on its own, home's word on itself,
 *   Game day's socket, the one for what another phone wrote) but one try each hold, and beside it the ask of
 *   home's word on itself while that went unanswered (HR1), `holdMs` doubling from 30 s to
 *   10 minutes; a network change, a pull, Send now or a study-context export lets the next try go at
 *   once (a network change starts the stretch's tries over; a pull or Send
 *   now keeps them, so the next silence holds as long as they say, HERD1),
 *   what the person asks for (a sync, a send, a screen's read) still
 *   goes, and nothing waiting on the phone is dropped. The lanes say "Away
 *   from home since …" (`./words`).
 * - _Family:_ every ordering of a silence, an answer, the hold's end, a
 *   network change, a pull, and time passing (six long); requests in
 *   flight as a stretch starts, settling in either order; an answer to a
 *   request sent before the stretch began; every moment a lane is asked
 *   (an edit, the app in front, the network, a pull, the hold's end); either
 *   socket made, found silent or opened against a hold beginning or
 *   ending; a screen's read asked for or on its own; a pairing or Unpair
 *   finding no answer; a request failing for a name not found or an
 *   untrusted certificate, which holds as a silence does (#3099); home's
 *   door answering `502` or `504` while its server restarts (HR1).
 * - _Proof:_ `__tests__/away.test.ts` ("AW1"), over `stepAway` and over the
 *   real link, lanes and watches; `__tests__/live-machine.test.ts` and
 *   `__tests__/live.test.ts` for Game day's socket, and
 *   `__tests__/moved.test.ts` for the other, over the same machine
 *   (`./socket-machine`); `__tests__/pull.test.ts` and
 *   `components/__tests__/device-home-glyph.test.tsx` for a pull;
 *   `__tests__/words.test.ts` for the line.
 * - _Tolerance:_ the phone cannot tell off the home network from home being
 *   down on it, so either is one stretch, told once; a network change the
 *   WebView does not announce (`online`) waits for the hold. A socket that
 *   finds no home starts no hold itself: between holds, with nothing else to
 *   ask, it tries on its own growing wait (LA21, `./socket-machine`).
 */
import { assertNever } from "@some-ui/core-utils"

/** A stretch away from home. */
export type Away = {
  /** When the first request of the stretch found no answer. */
  readonly since: number
  /** Tries that found no answer this stretch, for the next hold's length. */
  readonly tries: number
  /** Until when nothing the phone starts on its own is sent; null once over. */
  readonly heldUntil: number | null
}

export type AwayEvent =
  /** A request found no answer from home, at `now`. */
  | { readonly type: "unanswered"; readonly now: number }
  /** Home answered something. */
  | { readonly type: "answered" }
  /** The hold's time has passed. */
  | { readonly type: "lapsed" }
  /**
   * The network changed (`fresh`: a new network, so the stretch's tries
   * start over), or the person pulled, or tapped Send now or an export: the hold ends,
   * and the next silence holds as long as the tries say (HERD1).
   */
  | { readonly type: "lookAgain"; readonly fresh: boolean }

/** The first hold of a stretch: longer than one try's own wait. */
export const FIRST_HOLD_MS = 30_000
/** The longest hold: while away, at most one try each this long. */
export const LONGEST_HOLD_MS = 600_000

/** The hold after the `tries`th try that found no answer: 30 s doubling to 10 minutes. */
export function holdMs(tries: number): number {
  return Math.min(LONGEST_HOLD_MS, FIRST_HOLD_MS * 2 ** Math.min(tries, 5))
}

/** Whether `away`'s hold lasts at `now`: a hold whose time has passed is over. */
export function held(away: Away | null, now: number): boolean {
  return away?.heldUntil != null && now < away.heldUntil
}

export function stepAway(away: Away | null, event: AwayEvent): Away | null {
  switch (event.type) {
    case "unanswered": {
      // Sent before this hold began: it says nothing new.
      if (held(away, event.now)) return away
      const tries = away?.tries ?? 0
      return {
        since: away?.since ?? event.now,
        tries: tries + 1,
        heldUntil: event.now + holdMs(tries),
      }
    }
    case "answered": {
      return null
    }
    case "lapsed": {
      return away?.heldUntil == null ? away : { ...away, heldUntil: null }
    }
    case "lookAgain": {
      if (away === null) return away
      const tries = event.fresh ? 0 : away.tries
      return away.heldUntil === null && away.tries === tries
        ? away
        : { ...away, tries, heldUntil: null }
    }
    default: {
      return assertNever(event)
    }
  }
}
