/**
 * What a screen brings from home, read beside the queue (HERD9, C3105): the
 * lanes' runs only send, so what home holds for a screen never waits behind
 * another lane's backlog. A read is a list of requests (`BesideParts`), one
 * out at a time (the link's `read`): each takes its turn on the
 * phone's one pace (AD3) ahead of the lanes' and behind a tap's, and holds
 * the link for nobody, so a tap or another screen's own read goes first.
 *
 * **HERD9 (promise): what a screen brings waits on no lane's backlog.**
 * - _Claim:_ a read made here goes ahead of what every lane has waiting, one
 *   request at a time among all the reads made here, each within the phone's
 *   pace; one read of a kind is out at once, however often it is asked for;
 *   one asked for by itself (`watch`) again within `FRESH_MS` of being read
 *   whole asks nothing until then, and once then (#4572); and one that ended unanswered for a wait of
 *   the link's goes again by itself once that wait is over.
 * - _Family:_ how much every lane has waiting × which screens read, and how
 *   often they open, come back and are pulled × how home answers a request
 *   (well, slowly, busy, a fault, nothing) × what the link does meanwhile
 *   (paired anew, unpaired, held away, the app left, its record unreadable)
 *   × when a wait of the link's ends, from the read's first try to after its last
 *   × what else the person's side asks for meanwhile.
 * - _Proof:_ `__tests__/beside.test.ts`, over the real link, pace and lanes
 *   against home's limiter; `__tests__/rust-reads.test.ts` for a read of the
 *   work time that the lane's send overtakes.
 * - _Tolerance:_ only what Jobs (`./jobs-reads`) and Rust Rounds
 *   (`./rust-reads`) show, the other phone's reading aloud
 *   (`./practice-beside`) and aph's record (`./aph`, AR1); Quickfire's sets
 *   are read in its lane, the most urgent one (#4580). A lane still reads back
 *   the work time it sent (`./rust-spans`) and aph's record after each run
 *   (`./aph`), and applies a clear that takes rows home may lack
 *   (`./korean-record`). A read that failed is tried again as home
 *   can be asked again, and at the next moment; one home answered with a fault, or
 *   whose pairing this phone couldn't read, at the next moment, or once more
 *   where the link also made it wait. A pull
 *   whose read takes longer than a pull may (`CHECK_MS`: a new phone's many
 *   briefs) says it is still checking, and the read goes on and shows. A read
 *   that failed by itself shows on no mark; the native log hears of it. What
 *   moved behind a read already out as the app came back shows at the next
 *   moment.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { createListeners, inSteps } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { FRESH_MS, justRead } from "@/lib/pull-refresh/policy"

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
  /** When it was last read whole under this pairing since the app opened, a read that failed since or not (epoch ms); else null. */
  readonly lastRead: () => number | null
  /**
   * Reads home now, and again as the app or the network comes back, the phone
   * is paired, or home can be asked again after a read that couldn't, until
   * the returned stop; moments after a whole read, once as that one stops
   * answering.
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

/** Whether the link waits to ask home again: home is busy or away, or an Unpair is under way, which can fail. */
const isHeld = (): boolean => {
  const state = homeLink().getSnapshot()
  const now = LINK_CLOCK.now()
  return (
    state.activity.kind === "unpairing" ||
    homeBusy(state, now) ||
    awayHeld(state, now)
  )
}

const pairedAs = (): string | null => {
  const now = pairing()
  return now.kind === "paired" ? now.id : null
}

/** `parts` read of home, under one pairing: paired anew, the rest isn't asked for. `asks` hears each request. */
async function readAll(
  parts: BesideParts,
  asks: () => void
): Promise<BesideEnd> {
  const under = pairedAs()
  if (under === null) return { kind: "unpaired" }
  const stands = (): boolean => under === pairedAs()
  const send: HomeCall = (method, path) =>
    inLine(async () => {
      if (method !== "GET") throw new Error(`only reads go beside: ${method}`)
      if (!stands()) throw new NotReadError({ kind: "unpaired" })
      // Left, the rest waits for the app to be back in front.
      if (!inFront()) throw new NotReadError({ kind: "busy" })
      asks()
      const asked = await askWhileBusy(
        () =>
          answered(
            () => homeLink().read(path),
            (answer) => ({ kind: "answered" as const, answer })
          ),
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
      return asked.answer
    })
  try {
    return await inSteps(parts.map((part) => () => part(send)))
  } catch (error) {
    if (error instanceof NotReadError) return error.why
    throw error
  }
}

/** A read that got all of it: under which pairing, and when. */
type Whole = { readonly of: string | null; readonly at: number }

export function createBeside(parts: () => BesideParts): Beside {
  /** The read out, and the pairing it was asked under. */
  let out: {
    readonly of: string | null
    readonly end: Promise<BesideEnd>
  } | null = null
  /** The last one that got all of it; null once one didn't. */
  let read: Whole | null = null
  /** The last one that did get all of it, one that failed after it or not. */
  let whole: Whole | null = null
  /** The last one got no answer at all, so it waits for home to be asked again. */
  let isOwed = false
  /** What each `watch` does once one is owed: its wait may be over already. */
  const owed = createListeners()

  const ask = (): Promise<BesideEnd> => {
    // The pairing not read yet: it is, and then home.
    if (pairing().kind === "reading")
      return homeLink()
        .load()
        .then(() =>
          pairing().kind === "reading" ? { kind: "unreachable" } : ask()
        )
    const of = pairedAs()
    if (out !== null && out.of === of) return out.end
    isOwed = false
    let wasHeld = isHeld()
    const heard = homeLink().subscribe(() => {
      wasHeld ||= isHeld()
    })
    let hasAsked = false
    const end = readAll(parts(), () => {
      hasAsked = true
    }).then(
      (ended) => {
        heard()
        settle(mine, ended, wasHeld, hasAsked)
        return ended
      },
      (error: unknown) => {
        heard()
        settle(mine, null, wasHeld, hasAsked)
        throw error
      }
    )
    const mine = { of, end }
    out = mine
    return end
  }
  const settle = (
    mine: typeof out,
    ended: BesideEnd | null,
    wasHeld: boolean,
    hasAsked: boolean
  ): void => {
    // Another pairing's came after it.
    if (out !== mine) return
    out = null
    // One that had nothing to ask read nothing: the last still stands as it
    // did, and gives no new time of a last read.
    if (ended?.kind !== "synced") read = null
    else if (hasAsked) read = { of: pairedAs(), at: LINK_CLOCK.now() }
    whole = read ?? whole
    // Only what a wait of the link's explains: its end is what to ask again
    // at, or came already, too late in this read for it to go on. Any other
    // cause (a record the phone can't read) would come again.
    isOwed =
      (ended?.kind === "busy" || ended?.kind === "unreachable") &&
      (wasHeld || isHeld())
    if (isOwed) owed.notify()
    if (ended?.kind === "failed")
      reportFailure({
        port: "home link: a screen's read of home",
        error: { ...toIntentError(null), summary: ended.why },
      })
  }
  const stands = (): boolean => read !== null && read.of === pairedAs()

  /** How many watch it, and the look waiting for the last read to stop answering. */
  let watches = 0
  let later: (() => void) | null = null
  const look = (): void => {
    // Not read yet: paired, it is asked for then.
    if (pairedAs() === null) return
    const now = LINK_CLOCK.now()
    if (stands() && read !== null && justRead(read.at, now)) {
      // What moved since that read is read as it stops answering, once however
      // many looked meanwhile, so a screen left open doesn't go on without it.
      later ??= LINK_CLOCK.after(FRESH_MS - (now - read.at), () => {
        later = null
        look()
      })
      return
    }
    later?.()
    later = null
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
    lastRead: () => (whole?.of === pairedAs() ? whole.at : null),
    watch: () => {
      watches += 1
      const link = homeLink()
      let was = pairedAs()
      let isDue = false
      // What got no answer goes once home can be asked. After a stretch away
      // a lane's run looks for home first, so there is one try (AW1): this
      // waits for home to answer it, or goes itself where no lane does.
      const lookIfOwed = (): void => {
        isDue = false
        const state = link.getSnapshot()
        if (!isOwed || isHeld()) return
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
      const stopOwed = owed.add(lookIfOwed)
      const stopOpen = whileOpen(look)
      window.addEventListener("online", look)
      return (): void => {
        heard()
        stopOwed()
        stopOpen()
        window.removeEventListener("online", look)
        watches -= 1
        if (watches > 0) return
        later?.()
        later = null
      }
    },
  }
}
