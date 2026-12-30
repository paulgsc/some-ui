/**
 * What a screen brings from home, read beside the queue (HERD9, C3105): the
 * lanes' runs only send, so what home holds for a screen never waits behind
 * another lane's backlog. A read is a list of requests (`BesideParts`), and
 * each goes as the person's own, by itself (the link's `keep`): it takes its
 * turn on the phone's one pace (AD3), and a tap or another screen's read
 * waits on one request at most, never on the whole read.
 *
 * **HERD9 (promise): what a screen brings waits on no lane's backlog.**
 * - _Claim:_ a read made here goes ahead of what every lane has waiting, one
 *   request at a time among all the reads made here, each within the phone's
 *   pace; one read of a kind is out at once, however often it is asked for;
 *   and one asked for by itself (`watch`) again within `FRESH_MS` of being
 *   read whole asks nothing (#4572).
 * - _Family:_ how much every lane has waiting × which screens read, and how
 *   often they open, come back and are pulled × how home answers a request
 *   (well, slowly, busy, a fault, nothing) × what the link does meanwhile
 *   (paired anew, unpaired, held away, the app left).
 * - _Proof:_ `__tests__/beside.test.ts`, over the real link, pace and lanes
 *   against home's limiter.
 * - _Tolerance:_ only the kinds `BESIDE` names so far; the others are read in
 *   their lanes (#4580). A read that failed is tried again as home can be
 *   asked again, and at the next moment; one home answered with a fault, at
 *   the next moment only.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { inSteps } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { justRead } from "@/lib/pull-refresh/policy"

import { homeLink, LINK_CLOCK, pairing } from "./index"
import { awayHeld, homeBusy } from "./model"
import { inFront, whileOpen } from "./visibility"
import type { NotAnswered } from "./while-busy"
import { answered, askWhileBusy } from "./while-busy"

/** How a read ended: as home answered it, or why it wasn't. */
export type BesideEnd = HomeExchanged | NotAnswered

/** The parts of one read, in order; none needs one before it (STEP1). */
export type BesideParts = ReadonlyArray<
  (send: HomeCall) => Promise<HomeExchanged>
>

export type Beside = {
  /** Reads home now, or joins the read out; never rejects but on a fault here. */
  readonly ask: () => Promise<BesideEnd>
  /** Whether the last read got all of it. */
  readonly stands: () => boolean
  /**
   * Reads home now unless just read, and again as the app or the network
   * comes back, the phone is paired, or home can be asked again after a read
   * that couldn't, until the returned stop.
   */
  readonly watch: () => () => void
}

/** A request that got no answer ends its read with why. */
class NotReadError extends Error {
  override readonly name = "NotReadError"
  constructor(readonly why: NotAnswered) {
    super(`home gave no answer: ${why.kind}`)
  }
}

/** The last request asked for of all these reads: they go one at a time. */
let last: Promise<unknown> = Promise.resolve()

function inLine<T>(ask: () => Promise<T>): Promise<T> {
  const mine = last.then(ask)
  // Ignored: `mine` is returned, and whoever asked hears it there.
  last = mine.catch(() => undefined)
  return mine
}

const pairedAs = (): string | null => {
  const now = pairing()
  return now.kind === "paired" ? now.id : null
}

/** `parts` read of home, under one pairing: paired anew, the rest isn't asked for. */
async function readAll(parts: BesideParts): Promise<BesideEnd> {
  // Not read yet, the first request waits for it as the link does (PO1).
  let under: string | null = null
  const stands = (): boolean => under === null || under === pairedAs()
  const send: HomeCall = (...call) =>
    inLine(async () => {
      if (!stands()) throw new NotReadError({ kind: "unpaired" })
      const asked = await askWhileBusy(
        () =>
          answered(
            () => homeLink().keep((ask) => ask(...call), { onItsOwn: true }),
            (answer) => ({ kind: "answered" as const, answer })
          ),
        // Left, the rest waits for the app to be back in front.
        () => stands() && inFront(),
        (ms) =>
          new Promise((resolve) => {
            LINK_CLOCK.after(ms, resolve)
          })
      )
      if (asked.kind !== "answered") throw new NotReadError(asked)
      if (!stands()) throw new NotReadError({ kind: "unpaired" })
      // Home asked to be left alone: the rest waits until it can be asked.
      if (asked.answer.status === 429) throw new NotReadError({ kind: "busy" })
      under ??= pairedAs()
      return asked.answer
    })
  try {
    return await inSteps(parts.map((part) => () => part(send)))
  } catch (error) {
    if (error instanceof NotReadError) return error.why
    throw error
  }
}

export function createBeside(parts: () => BesideParts): Beside {
  /** The read out, and the pairing it was asked under. */
  let out: {
    readonly of: string | null
    readonly end: Promise<BesideEnd>
  } | null = null
  /** The last one that got all of it; null once one didn't. */
  let read: { readonly of: string | null; readonly at: number } | null = null
  /** The last one got no answer at all, so it waits for home to be asked again. */
  let isOwed = false

  const ask = (): Promise<BesideEnd> => {
    const of = pairedAs()
    if (out !== null && (out.of === of || out.of === null)) return out.end
    isOwed = false
    const end = readAll(parts()).then(
      (ended) => {
        settle(mine, ended)
        return ended
      },
      (error: unknown) => {
        settle(mine, null)
        throw error
      }
    )
    const mine = { of, end }
    out = mine
    return end
  }
  const settle = (mine: typeof out, ended: BesideEnd | null): void => {
    // Another pairing's came after it.
    if (out !== mine) return
    out = null
    read =
      ended?.kind === "synced" ? { of: pairedAs(), at: LINK_CLOCK.now() } : null
    isOwed = ended?.kind === "busy" || ended?.kind === "unreachable"
  }
  const stands = (): boolean => read !== null && read.of === pairedAs()

  const look = (): void => {
    if (pairing().kind === "unpaired") return
    if (stands() && read !== null && justRead(read.at, LINK_CLOCK.now())) return
    // What home said of it is kept above; what is thrown is this phone's fault.
    ask().catch((error: unknown) => {
      reportFailure({
        port: "home link: a screen's read of home",
        error: toIntentError(error),
      })
    })
  }

  return {
    ask,
    stands,
    watch: () => {
      const link = homeLink()
      let was = pairedAs()
      let isDue = false
      // What got no answer goes once home can be asked. After a stretch away
      // a lane's run looks for home first, so there is one try (AW1): this
      // waits for home to answer it, or goes itself where no lane does.
      const lookIfOwed = (): void => {
        isDue = false
        const state = link.getSnapshot()
        const now = LINK_CLOCK.now()
        if (!isOwed || homeBusy(state, now) || awayHeld(state, now)) return
        if (state.away === null || state.drain.kind === "idle") look()
      }
      const heard = link.subscribe(() => {
        const next = pairedAs()
        const isAnew = next !== null && next !== was
        was = next
        if (isAnew) look()
        else if (isOwed && !isDue) {
          isDue = true
          // After the lanes, which hear the link too.
          LINK_CLOCK.after(0, lookIfOwed)
        }
      })
      const stopOpen = whileOpen(look)
      window.addEventListener("online", look)
      return (): void => {
        heard()
        stopOpen()
        window.removeEventListener("online", look)
      }
    },
  }
}
