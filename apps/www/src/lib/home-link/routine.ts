/**
 * The runtime behind `./routine-model`: Korean's look at a list home holds
 * for it, through the link's `keep`, on a paired phone (LA8, LA15,
 * docs/learner-data-authority.md). One runtime per list (`HomeList`): what
 * the reflections routine left (`GET /routine/files`, paulgsc/server
 * `handlers/routine.rs`), and the word sets home's Korean record keeps
 * (`GET /korean/set`, `handlers/korean.rs`; KO-HOME KH4, #2104), which no
 * one tells home of opening, so `tellOpened` is the routine's alone.
 *
 * - **Only paired, only under the pairing this phone holds, only in
 *   front.** `list` sends nothing unless the phone is paired and the app is
 *   visible; otherwise it answers with what it last read under that
 *   pairing, or no files.
 * - **One read at a time:** a call while one is on its way, under the same
 *   pairing, shares it. A look the link turns away (it is busy with another
 *   send) is said nowhere and answers what was held.
 * - **Never rejects, never asks home again.** The app's query retries a
 *   rejection, and LA15 allows no retry, so every way a read ends resolves:
 *   a refusal, home's silence or a fault on this phone is said in `last`,
 *   and the answer is the last one read under the same pairing. Only a look
 *   this phone's own link turned away for another send asks again, through
 *   `./while-busy`'s `askWhileBusy`, where its list asks while busy (the
 *   Korean sets, opened beside the routine's look; not the routine's
 *   files), and only while the pairing holds and the app is in front.
 * - **Nothing outlives its pairing.** An answer that lands once the pairing
 *   is gone is dropped; an unpairing or a new pairing clears what was held.
 *   Home's files are held in memory only.
 * - **Which lessons were opened is told to home.** `tellOpened` sends one
 *   `PUT /routine/opened` of names, when Korean opens one, with the app in
 *   front, one at a time, never retried and never rejected, so the routine
 *   keeps three ready. One asked for while a look or another telling is on
 *   its way, or turned away by another send, waits: the newest is told once
 *   that look or telling settles, while the pairing is still this phone's,
 *   and the next open tells them all again.
 */
import type { HomeAnswer } from "@some-ui/core-utils"
import { isRecord, jsonOf } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { ForeignCallError } from "@/lib/intent/foreign"

import type { HomeLink } from "./contract"
import { homeLink } from "./index"
import type { Refusal, Run } from "./model"
import type { ReadEvent, ReadState, Under } from "./routine-model"
import { heldFor, INITIAL_READ, mayRead, stepRead } from "./routine-model"
import { blockedOf, unanswered } from "./settle"
import type { NotAnswered } from "./while-busy"
import { askWhileBusy } from "./while-busy"

/** One run of the link that ended other than turned away for another send. */
type Ran =
  | { readonly kind: "answered"; readonly outcome: Run<HomeAnswer> }
  | { readonly kind: "answered"; readonly error: unknown }

/** The lists Korean reads from home: closed, so no caller names a path. */
export type HomeListName = "routine-files" | "korean-sets"

/** A list home holds, as a look reads it. */
type HomeList = {
  readonly path: string
  /** What `list` answers when nothing was read under the pairing held now. */
  readonly none: unknown
  /** The port a fault on this phone is reported under. */
  readonly port: string
  /**
   * A look the link turns away for another send asks again while it is
   * busy (`askWhileBusy`); false, the next look asks.
   */
  readonly whileBusy: boolean
}

const LISTS = {
  /** What the reflections routine left. */
  "routine-files": {
    path: "/routine/files",
    none: { files: [] },
    port: "home server (routine)",
    whileBusy: false,
  },
  /** The word sets home's Korean record keeps (KH4). */
  "korean-sets": {
    path: "/korean/set",
    none: { entries: [] },
    port: "home server (Korean)",
    // Asked as the lesson opens, beside the routine's look, so the link is
    // often busy with that look or a record draining.
    whileBusy: true,
  },
} as const satisfies Record<HomeListName, HomeList>

/** How the link turns a run away for another send: asked again while busy. */
const TURNED_AWAY: ReadonlySet<Refusal> = new Set([
  "busy",
  "pairing",
  "preempted",
])

export type RoutinePorts = {
  keep: HomeLink["keep"]
  /** The id of the pairing this phone holds, or null. */
  pairing: () => string | null
  /** The app is in front. */
  visible: () => boolean
  now: () => number
  /** Calls `listener` when the link changes (an unpairing, a new pairing). */
  onLink: (listener: () => void) => () => void
}

export type RoutineReads = {
  getSnapshot: () => ReadState
  subscribe: (listener: () => void) => () => void
  /** Home's answer, as it came (topik parses it); never rejects. */
  list: () => Promise<unknown>
  /**
   * The stamp of the newest ask for a next scene home holds, from any of the
   * owner's phones, as it last answered (HS5); null when it said none.
   */
  asked: () => string | null
  /**
   * Tells home which of the routine's lessons this phone opened, by
   * `<folder>/<name>`, while paired and in front; never rejects.
   */
  tellOpened: (keys: ReadonlyArray<string>) => void
}

type Ended = Extract<ReadEvent, { type: "ended" }>["kind"]

/** What a read's answer says: home's files, or how it ended without them. */
function answerOf(answer: HomeAnswer): { files: unknown } | { ended: Ended } {
  if (answer.status === 401) return { ended: "forgotten" }
  if (answer.status === 429) return { ended: "busy" }
  if (answer.status !== 200) return { ended: "failed" }
  const files = jsonOf(answer.body)
  return files === undefined ? { ended: "failed" } : { files }
}

function reportFault(port: string, error: unknown): void {
  // A fault on this phone, not home's silence: it goes to the native log
  // (once: a foreign call's own port has already reported it).
  if (error instanceof ForeignCallError) return
  reportFailure({
    port,
    error: {
      ...toIntentError(error),
      summary: "Something on this phone went wrong.",
    },
  })
}

export function createRoutineReads(
  ports: RoutinePorts,
  name: HomeListName = "routine-files"
): RoutineReads {
  const list: HomeList = LISTS[name]
  let state: ReadState = INITIAL_READ
  const listeners = new Set<() => void>()
  const dispatch = (event: ReadEvent): void => {
    const next = stepRead(state, event)
    if (next === state) return
    state = next
    for (const listener of listeners) listener()
  }

  // The pairing what is held was read under; cleared once it is not the one
  // this phone holds.
  let heldUnder: Under | null = null
  const settle = (): void => {
    if (heldUnder === null || heldUnder === ports.pairing()) return
    heldUnder = null
    dispatch({ type: "cleared" })
  }
  ports.onLink(settle)

  const heldNow = (): unknown => heldFor(state, ports.pairing()) ?? list.none

  // A read that ended without files, said for the pairing it was made
  // under; dropped once that is not the one this phone holds.
  const end = (under: Under, kind: Ended): unknown => {
    if (under === ports.pairing()) {
      dispatch({ type: "ended", kind, at: ports.now() })
    } else {
      dispatch({ type: "dropped" })
      settle()
    }
    return heldNow()
  }

  /** One run of the link: turned away for another send is `busy`. */
  const runOnce = async (): Promise<Ran | NotAnswered> => {
    try {
      const outcome = await ports.keep((send) => send("GET", list.path))
      return outcome.kind === "refused" && TURNED_AWAY.has(outcome.why)
        ? { kind: "busy" }
        : { kind: "answered", outcome }
    } catch (error) {
      return { kind: "answered", error }
    }
  }

  const readUnder = async (under: Under): Promise<unknown> => {
    // The first ask is the look's; another only where its list asks while
    // busy, and only while the pairing holds and the app is in front. A
    // list that doesn't asks once, and a turn-away answers at once.
    let asks = 0
    const wanted = (): boolean =>
      asks++ === 0 || (under === ports.pairing() && ports.visible())
    const ran = list.whileBusy
      ? await askWhileBusy(runOnce, wanted)
      : await runOnce()
    if (ran.kind !== "answered") {
      // Turned away throughout, or no longer wanted: as a refusal, below.
      dispatch({ type: "dropped" })
      settle()
      return heldNow()
    }
    if ("error" in ran) {
      const { error } = ran
      // Home not reached, for no reason on this phone (AW1, NA1).
      if (unanswered(error) || blockedOf(error) !== null) {
        return end(under, "unreachable")
      }
      reportFault(list.port, error)
      return end(under, "failed")
    }
    const { outcome } = ran
    if (outcome.kind === "refused") {
      // The phone is no longer paired, or its pairing is gone (a turn-away
      // for another send is `runOnce`'s `busy`, above), which `settle`
      // clears. Not home's to answer for, so nothing is said; the next look
      // asks again.
      dispatch({ type: "dropped" })
      settle()
      return heldNow()
    }
    if (outcome.kind === "stopped") {
      dispatch({ type: "dropped" })
      return heldNow()
    }
    const read = answerOf(outcome.value)
    if ("ended" in read) return end(under, read.ended)
    // Landed after an unpairing or a new pairing: nothing of it is kept.
    if (under !== ports.pairing()) {
      dispatch({ type: "dropped" })
      settle()
      return heldNow()
    }
    heldUnder = under
    dispatch({ type: "answered", under, files: read.files, at: ports.now() })
    return read.files
  }

  // The look on its way, and the pairing it was made under: a call under
  // another pairing does not share it.
  let inFlight: { under: Under; reading: Promise<unknown> } | null = null

  let telling = false
  // The newest names asked for while a look or a telling was on its way, or
  // that the link turned away for another send, with the pairing they were
  // asked under: told once that look or telling settles, and only while
  // that pairing is this phone's, so no home is told of another's.
  let waiting: { under: Under; keys: ReadonlyArray<string> } | null = null
  const startTelling = (under: Under, keys: ReadonlyArray<string>): void => {
    telling = true
    void tell(under, keys)
  }
  // A new pairing drops what waits under the old one.
  ports.onLink(() => {
    if (waiting !== null && waiting.under !== ports.pairing()) waiting = null
  })
  const flush = (): void => {
    if (waiting === null || telling || inFlight !== null) return
    const { under, keys } = waiting
    waiting = null
    if (ports.visible() && under === ports.pairing()) startTelling(under, keys)
  }
  const tell = async (
    under: Under,
    keys: ReadonlyArray<string>
  ): Promise<void> => {
    let turnedAway = false
    try {
      const outcome = await ports.keep((send) =>
        send("PUT", "/routine/opened", JSON.stringify({ opened: keys }))
      )
      if (outcome.kind === "refused") {
        turnedAway = true
        waiting ??= { under, keys }
      }
    } catch (error) {
      // Home's silence is said nowhere: the next open tells it again.
      if (!unanswered(error)) reportFault(list.port, error)
    } finally {
      telling = false
      // Turned away: told when the next look settles, not straight back.
      if (!turnedAway) flush()
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    list(): Promise<unknown> {
      settle()
      const under = ports.pairing()
      if (under === null) return Promise.resolve(list.none)
      if (inFlight !== null && inFlight.under === under) {
        return inFlight.reading
      }
      if (!mayRead(state, { under, visible: ports.visible() })) {
        return Promise.resolve(heldNow())
      }
      heldUnder ??= under
      dispatch({ type: "started" })
      const reading = readUnder(under)
      const looking = { under, reading }
      inFlight = looking
      const done = (): void => {
        if (inFlight === looking) inFlight = null
        flush()
      }
      reading.then(done, done)
      return reading
    },
    asked(): string | null {
      const answer = heldFor(state, ports.pairing())
      return isRecord(answer) && typeof answer.asked === "string"
        ? answer.asked
        : null
    },
    tellOpened(keys): void {
      const under = ports.pairing()
      if (keys.length === 0 || under === null || !ports.visible()) return
      if (telling || inFlight !== null) {
        waiting = { under, keys }
        return
      }
      startTelling(under, keys)
    },
  }
}

const reads = new Map<HomeListName, RoutineReads>()

/**
 * One runtime per list per page load, over the link; reads only this
 * phone's pairing.
 */
export function routineReads(
  list: HomeListName = "routine-files"
): RoutineReads {
  const held = reads.get(list)
  if (held !== undefined) return held
  const made = createRoutineReads(
    {
      // Asked as the lesson opens, not by a tap: held away from home (AW1).
      keep: (run) => homeLink().keep(run, { onItsOwn: true }),
      pairing: () => {
        const { link } = homeLink().getSnapshot()
        return link.kind === "paired" ? link.id : null
      },
      visible: () => document.visibilityState === "visible",
      now: Date.now,
      onLink: (listener) => homeLink().subscribe(listener),
    },
    list
  )
  reads.set(list, made)
  return made
}
