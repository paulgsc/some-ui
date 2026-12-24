/**
 * The soundbites page, apart from its takes, as one state machine:
 * `step(state, event)` returns the next state and the effects to run, and
 * does nothing else. A take (record, hear it, Redo, Let go) is the take
 * pattern's (`@some-ui/voice-capture`'s `takePattern`, with the options in
 * `./policy`), so this keeps no copy of one: the page tells the pattern when
 * to start (an auto-start) and when it has gone (`leaveTake`), and keeps
 * what is the page's own. `runtime.ts` runs the effects and feeds their
 * results back in as events, and the component only renders a state and
 * turns taps into events (docs/monorepo-boundaries.md, "Inside a React
 * package: the component is not the coordinator").
 *
 * Rules that hold by structure, not by each async path remembering them:
 *
 * - **The list shown is a read that succeeded, or unknown.** `Library` is
 *   `reading`, `unreadable` or `read`; there is no stale list and no zero
 *   that was not read. A read whose number is not the latest is dropped.
 * - **Nothing records while the page is off screen.** Hidden, or left, the
 *   pattern is told the page went (`leaveTake`): a take recording is kept,
 *   one still opening is let go. An auto-start waits until the page is
 *   shown, the kept ones are read and what home holds of them is known, and
 *   gives way to one the person plays first (the button waits as it does).
 *   The runtime reports the page's visibility before it reports arrival.
 * - **A store change from elsewhere is read.** Another instance of this page
 *   (the one left mid-take, still saving) can commit after this one read
 *   the list; the store reports each commit, and the list is re-read.
 * - **The way in is kept until a take is stored.** `source` says how the
 *   person got here and becomes "direct" only on `saved`, so a retry after a
 *   failed save still records the way in.
 * - **The seventh makes room as the person picked.** `choice` is the kept
 *   one picked to be replaced next, carried to the save (`keptBite`), and
 *   cleared once a save used it or the list no longer has it.
 *
 * **SBF1: no soundbite is started that the six kept leave no place for.**
 *
 * - _Claim:_ while the phone keeps `SOUNDBITE_LIMIT` and none may leave for
 *   the next (`noRoomFor`, `./no-room`), or whether one may isn't known yet,
 *   the page's button and each Redo start nothing, and the page says why.
 *   Until the kept ones are read the button starts nothing either. An
 *   auto-start waits until that is known, then starts, or says there is no
 *   place and the page that makes one. Where one may leave, the line that
 *   names the one going says truly why it goes (`replacedBy`, `./words`).
 * - _Family:_ how many are kept × what home holds of them (none, some, not
 *   known yet), deleted, or gone from this phone for home × home's answers
 *   for its sound (it has it, or not) × its standing × the way to start
 *   (the button, a Redo, an auto-start with the page shown or hidden, or a
 *   playback first) × the read (under way, landed, failed, asked for again).
 * - _Proof:_ `components/soundbites/index.test.tsx`,
 *   `lib/__tests__/machine.test.ts` and `lib/__tests__/words.test.ts`, "SBF1".
 * - _Tolerance:_ with the kept ones unreadable the page can't count them, so
 *   one is started, and the store may still refuse it, as the page says. One
 *   already being said when the last place goes is refused as it is kept
 *   (#4253).
 */
import { assertNever } from "@some-ui/core-utils"
import type { Take } from "@some-ui/voice-capture"

import { byNewest, SOUNDBITE_MAX_MS } from "./policy"
import type { Soundbite, SoundbiteContext, SoundbiteSource } from "./types"

/** What the app knows when a take is kept, apart from the way in. */
export type SoundbiteSituation = Omit<SoundbiteContext, "source">

type Library =
  | { readonly kind: "reading" }
  | { readonly kind: "unreadable" }
  | { readonly kind: "read"; readonly kept: ReadonlyArray<Soundbite> }

export type SoundbitesState = {
  /** Whether the page is mounted. A take cut short by leaving is kept. */
  readonly page: "new" | "here" | "left"
  /** Whether the page is on screen. Nothing records while it is not. */
  readonly visible: boolean
  /**
   * An auto-start asked for and not settled: the page hidden, the kept ones
   * not read, or what home holds of them not known yet.
   */
  readonly autoStartPending: boolean
  /** The auto-start asked for was refused: there was no place for it. */
  readonly autoStartRefused: boolean
  readonly library: Library
  /** The kept one the person picked to be replaced next, if any. */
  readonly choice: string | null
  readonly notice: string
  readonly source: SoundbiteSource
  /** The latest list read asked for; a result for any other is stale. */
  readonly readSeq: number
}

/** What the person does, apart from the take pattern's own taps. */
export type SoundbitesIntent =
  | { readonly type: "replacePicked"; readonly id: string }
  | { readonly type: "retryRead" }
  /** The person closed what the page said. */
  | { readonly type: "noticeDismissed" }

/** What the page and the ports report. */
type SoundbitesSignal =
  | { readonly type: "arrived"; readonly autoStart: boolean }
  | { readonly type: "left" }
  | { readonly type: "hidden" }
  | { readonly type: "shown" }
  /** The store committed a change, possibly from another page instance. */
  | { readonly type: "storeChanged" }
  /** What home holds may have changed. */
  | { readonly type: "homeSaid" }
  /**
   * The auto-start is settled: a take starts, or it is refused for want of a
   * place, or neither, the person having played one first.
   */
  | {
      readonly type: "autoStartSettled"
      readonly as: "starts" | "refused" | "overtaken"
    }
  /** A take was stored. */
  | { readonly type: "saved" }
  | { readonly type: "setAsideFailed" }
  | {
      readonly type: "listed"
      readonly seq: number
      readonly kept: ReadonlyArray<Soundbite>
    }
  | { readonly type: "listFailed"; readonly seq: number }

export type SoundbitesEvent = SoundbitesIntent | SoundbitesSignal

export type SoundbitesEffect =
  | { readonly type: "read"; readonly seq: number }
  /** Says how the auto-start is settled, or leaves it waiting on home. */
  | { readonly type: "autoStart" }
  /** The take pattern's tap, starting a take: only when none is under way. */
  | { readonly type: "startTake" }
  /** The page went, or went off screen: the pattern's `leave`. */
  | { readonly type: "leaveTake" }
  /** The page took the auto-start over: the host forgets the request. */
  | { readonly type: "announceAutoStart" }

export type Step = {
  readonly state: SoundbitesState
  readonly effects: ReadonlyArray<SoundbitesEffect>
}

export const NOTICES = {
  notSetAside: "That one couldn't be set aside. Try again?",
} as const

export function initialState(source: SoundbiteSource): SoundbitesState {
  return {
    page: "new",
    visible: true,
    autoStartPending: false,
    autoStartRefused: false,
    library: { kind: "reading" },
    choice: null,
    notice: "",
    source,
    readSeq: 0,
  }
}

const stay = (state: SoundbitesState): Step => ({ state, effects: [] })

function read(state: SoundbitesState): Step {
  const seq = state.readSeq + 1
  return { state: { ...state, readSeq: seq }, effects: [{ type: "read", seq }] }
}

/**
 * Asks the runtime to settle the auto-start asked for, if it still waits:
 * once the page is on screen and the kept ones are read (SBF1).
 */
function startedIfDue(state: SoundbitesState): Step {
  return state.autoStartPending &&
    state.visible &&
    state.page === "here" &&
    state.library.kind !== "reading"
    ? { state, effects: [{ type: "autoStart" }] }
    : stay(state)
}

/**
 * The soundbite a kept take becomes: what the app knew as it was handed
 * over, the way in, and the one it replaces at the cap (`choice`).
 */
export function keptBite(
  state: SoundbitesState,
  take: Take,
  kept: {
    readonly id: string
    readonly at: string
    readonly situation: SoundbiteSituation
  }
): { readonly bite: Soundbite; readonly replace: string | null } {
  return {
    bite: {
      id: kept.id,
      recordedAt: kept.at,
      durationMs: Math.min(take.durationMs, SOUNDBITE_MAX_MS),
      mimeType: take.mimeType,
      bytes: take.blob.size,
      context: { ...kept.situation, source: state.source },
    },
    replace: state.choice,
  }
}

export function step(state: SoundbitesState, event: SoundbitesEvent): Step {
  switch (event.type) {
    case "arrived": {
      // Arriving again after leaving is StrictMode's remount, or a return
      // to the page: what was in flight carries on, nothing restarts.
      if (state.page !== "new") return stay({ ...state, page: "here" })
      const here = read({ ...state, page: "here" })
      // Listens once the kept ones are read, so one that couldn't be kept
      // isn't started (SBF1), and the page is on screen: launched in the
      // background, say, it isn't yet.
      return event.autoStart
        ? {
            state: { ...here.state, autoStartPending: true },
            // Taken over at once, so leaving before it starts and coming back
            // doesn't ask for it again.
            effects: [...here.effects, { type: "announceAutoStart" }],
          }
        : here
    }

    case "left": {
      return {
        // Gone before it could listen: coming back starts nothing by itself.
        state: { ...state, page: "left", autoStartPending: false },
        effects: [{ type: "leaveTake" }],
      }
    }

    case "hidden": {
      return {
        state: { ...state, visible: false },
        effects: [{ type: "leaveTake" }],
      }
    }

    case "shown": {
      const shown = { ...state, visible: true }
      return startedIfDue(shown)
    }

    case "storeChanged": {
      // A save or a mark committed, maybe by the page instance that was
      // left mid-take: re-read, so a remount does not keep a pre-save list.
      // A write landed, so an earlier one that failed is old news.
      const settled = { ...state, notice: "" }
      return state.page === "here" ? read(settled) : stay(settled)
    }

    case "homeSaid": {
      return startedIfDue(state)
    }

    case "autoStartSettled": {
      if (!state.autoStartPending) return stay(state)
      return {
        state: {
          ...state,
          autoStartPending: false,
          autoStartRefused: event.as === "refused",
          notice: "",
        },
        effects: event.as === "starts" ? [{ type: "startTake" }] : [],
      }
    }

    case "saved": {
      return stay({
        ...state,
        source: "direct",
        choice: null,
        notice: "",
        autoStartRefused: false,
      })
    }

    case "setAsideFailed": {
      return stay({ ...state, notice: NOTICES.notSetAside })
    }

    case "listed": {
      if (event.seq !== state.readSeq) return stay(state)
      const kept = byNewest(event.kept)
      return startedIfDue({
        ...state,
        library: { kind: "read", kept },
        // A pick let go elsewhere (a share's hand-off, say) is no pick.
        choice: kept.some((b) => b.id === state.choice) ? state.choice : null,
      })
    }

    case "listFailed": {
      if (event.seq !== state.readSeq) return stay(state)
      return startedIfDue({ ...state, library: { kind: "unreadable" } })
    }

    case "retryRead": {
      return read({ ...state, library: { kind: "reading" } })
    }

    case "replacePicked": {
      return stay({ ...state, choice: event.id })
    }

    case "noticeDismissed": {
      return stay({ ...state, notice: "", autoStartRefused: false })
    }

    default: {
      return assertNever(event)
    }
  }
}
