/**
 * Each way into a practice (#3933, RD3b; the owner's C2390, the reach
 * C2350): how the owner reached TOPIK, Rust Rounds or the interview week,
 * as one `entered` event of `@some-ui/engagement`'s, and the id the
 * practice's own evidence then carries. Pure: the runtime beside it
 * (`./index`) feeds it what the page sees and sends what it returns.
 *
 * - **A way in is a navigation into a practice's place** (`PRACTICE_AREA`)
 *   from outside it, or the page's first place when it starts inside one. A
 *   step within the place (Practice Home to a lesson) is no new way in.
 * - **How it was reached** (`route`) is the mark its opener left just before
 *   it went there: Clock's suggestion (`clock-offer`, with the offer's id
 *   when it came from one), a reminder's tap (`reminder`), a wing's icon
 *   (`direct`). With no mark it is `direct` from the practice's own wing or
 *   the foyer, `other` from anywhere else in the app, and `unknown` for a
 *   page that starts inside a practice nothing opened it at.
 * - **Whether the app had to start** (`launch`) is the stretch at the
 *   front's: `cold` when the page started for it, `warm` once it came back
 *   or was brought back by an icon or a notification. A mark is used once,
 *   by the next place, wherever that is.
 * - **The newest way into each practice holds, for the stretch at the
 *   front.** The practice's `taken` and `left` carry it until another way in
 *   replaces it, so the `left` a screen sends as the owner leaves still names
 *   the way it was reached. A later way in is its own entry, never credited
 *   to one before it: a mark (a wing's icon, Clock's Open) makes one even
 *   inside the practice's place, and the app coming back to the front ends
 *   every way in, so its first place after makes a new one and what is
 *   practised before any place reads as unknown.
 *
 * Promise ENT2: held by `__tests__/way-in.test.ts`.
 */
import { assertNever } from "@some-ui/core-utils"
import type { EntryLaunch, EntryRoute } from "@some-ui/engagement"

import type { PracticeId } from "@/lib/clock/types"
import { FOYER, owns, PRACTICE_HOME, wingOf } from "@/lib/wings"

/**
 * Where each practice is done, the screens a way in reaches: its home
 * (`PRACTICE_HOME`) and what that opens. TOPIK's lessons play in the session
 * player, so its place holds `/sessions` beside Practice Home.
 */
const PRACTICE_AREA: Readonly<Record<PracticeId, ReadonlyArray<string>>> = {
  topik: [PRACTICE_HOME.topik, "/sessions"],
  "rust-rounds": [PRACTICE_HOME["rust-rounds"]],
  interview: [PRACTICE_HOME.interview],
}

export const PRACTICES: ReadonlyArray<PracticeId> = [
  "topik",
  "rust-rounds",
  "interview",
]

/** The practice whose place `path` is in, or null. */
export function practiceAt(path: string): PracticeId | null {
  return (
    PRACTICES.find((p) => PRACTICE_AREA[p].some((root) => owns(root, path))) ??
    null
  )
}

/** What an opener says of the way in it is about to make. */
export type Way =
  /** Clock's suggestion: Now's Open (with its offer) or the foyer's nudge line. */
  | { readonly route: "clock-offer"; readonly offer?: string }
  /** A reminder's tap. */
  | { readonly route: "reminder" }
  /** A wing's icon on the launcher. */
  | { readonly route: "direct" }

/** A way about to be made: into `practice`, or into wherever it leads (null). */
export type Mark = { readonly practice: PracticeId | null; readonly way: Way }

/** One way in, as the `entered` event says it. */
export type Entered = {
  readonly practice: PracticeId
  readonly entry: string
  readonly route: EntryRoute
  readonly launch: EntryLaunch
  readonly offer?: string
}

export type EntryState = {
  /** The stretch at the front's: whether the app had to start for it. */
  readonly launch: EntryLaunch
  /** The last place seen, or null before the page's first. */
  readonly path: string | null
  readonly mark: Mark | null
  /** The newest way into each practice, by its id, in this stretch at the front. */
  readonly current: { readonly [P in PracticeId]?: string }
  /**
   * Whether the next place is the first since the stretch began: a way in
   * of its own even within a practice's place.
   */
  readonly fresh: boolean
}

export type EntryInput =
  /** The page started: `cold`, or as a reload handed it on (`mark`, `launch`). */
  | {
      readonly k: "began"
      readonly launch: EntryLaunch
      readonly mark: Mark | null
    }
  /**
   * The page is at the front: for the first time since it loaded hidden
   * (`started`: still the start the page began with), or again, already
   * open (warm).
   */
  | { readonly k: "front"; readonly started: boolean }
  /** An opener is about to go somewhere. */
  | { readonly k: "mark"; readonly mark: Mark }
  /** The page is at `path`; `id` names the way in, should this be one. */
  | { readonly k: "at"; readonly path: string; readonly id: string }

export const NO_ENTRY: EntryState = {
  launch: "unknown",
  path: null,
  mark: null,
  current: {},
  fresh: true,
}

/** How a way into `practice` at `path` was reached, from what came before. */
function routeOf(
  practice: PracticeId,
  path: string,
  before: string | null,
  mark: Mark | null
): Way | { readonly route: "other" | "unknown" } {
  if (mark !== null && (mark.practice === null || mark.practice === practice))
    return mark.way
  if (before === null) return { route: "unknown" }
  const own = wingOf(path)?.id
  const from = wingOf(before)?.id
  return owns(FOYER, before) || (own !== undefined && own === from)
    ? { route: "direct" }
    : { route: "other" }
}

export function stepEntry(
  state: EntryState,
  input: EntryInput
): { readonly state: EntryState; readonly entered: Entered | null } {
  switch (input.k) {
    case "began": {
      return {
        state: { ...NO_ENTRY, launch: input.launch, mark: input.mark },
        entered: null,
      }
    }
    case "front": {
      // Back at the front, every way in ends: what is practised from here
      // was reached again, never on the strength of a way in made before.
      return {
        state: input.started
          ? state
          : { ...state, launch: "warm", current: {}, fresh: true },
        entered: null,
      }
    }
    case "mark": {
      return { state: { ...state, mark: input.mark }, entered: null }
    }
    case "at": {
      const { path, id } = input
      const practice = practiceAt(path)
      const was = state.path === null ? null : practiceAt(state.path)
      const moved = { ...state, path, mark: null, fresh: false }
      const marked =
        state.mark !== null &&
        (state.mark.practice === null || state.mark.practice === practice)
      if (
        practice === null ||
        (practice === was && state.path !== null && !marked && !state.fresh)
      )
        return { state: moved, entered: null }
      const way = routeOf(practice, path, state.path, state.mark)
      const offer =
        way.route === "clock-offer" && way.offer !== undefined
          ? { offer: way.offer }
          : {}
      const entered: Entered = {
        practice,
        entry: id,
        route: way.route,
        launch: state.launch,
        ...offer,
      }
      return {
        state: { ...moved, current: { ...state.current, [practice]: id } },
        entered,
      }
    }
    default: {
      return assertNever(input)
    }
  }
}
