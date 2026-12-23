/**
 * My data's reads and its one playback, as a state union and a pure `step`
 * (CLAUDE.md, "React is not the coordinator"): `./runtime` dispatches what
 * its ports answered, and this decides which answer is stale.
 *
 * - Each read is numbered (`seq`). An answer to an older read (the page
 *   opened another kind, or was pulled again since) changes nothing.
 * - This phone's side is numbered too (`phoneSeq`): a read of both asks
 *   it again, and so does the pairing becoming known (#3152), which asks
 *   nothing of home, since only where this phone's own recordings are kept
 *   was not known.
 * - Reading again keeps what was shown until the new answer lands, so a
 *   pull doesn't blank the page. Opening another kind keeps home's counts
 *   but not its list, which was of the other kind.
 * - A page of recordings reads home's whole list (`every`) only when home's
 *   first answer doesn't already hold it, and what an earlier page read isn't
 *   all home now keeps (`needsEvery`): a tap deeper asks for it no more.
 * - At most one recording plays; one that ends or fails clears only itself.
 *   Until its audio is in hand (home's copy comes over the link, MD8) it is
 *   `fetching`; one whose audio didn't come is `missed`, which the page says
 *   over the screen until the next Play.
 */
import { assertNever } from "@some-ui/core-utils"

import type { EveryNote, HomeReading, Of, PhoneRead } from "./model"
import { needsEvery, withoutDeleted } from "./model"

/** What a page shows: the overview, or the recordings of one kind or of all. */
export type Page =
  | { readonly at: "overview" }
  | {
      readonly at: "recordings"
      readonly of: Of | null
      /** Whether what it shows is only this phone's, so home's list isn't read. */
      readonly phoneOnly: boolean
    }

export type MyDataState = {
  readonly seq: number
  /** The latest read of this phone's side, by itself or with home's. */
  readonly phoneSeq: number
  /** The page shown. */
  readonly page: Page
  /** Home's whole list, as last read: kept for the pages deeper, and read anew from the overview. */
  readonly every: EveryNote | null
  /**
   * Home's whole list for this page: not asked, being read (what is in hand
   * stays shown), or it didn't all come.
   */
  readonly list: "idle" | "reading" | "missed"
  readonly home: HomeReading
  /** This phone's recordings, or null until read. */
  readonly phone: PhoneRead | null
  /** The recording playing now, or asked to play, by id. */
  readonly playing: string | null
  /** `playing`'s audio isn't in hand yet. */
  readonly fetching: boolean
  /** The recording whose audio didn't come, until the next Play. */
  readonly missed: string | null
}

export const INITIAL_MY_DATA: MyDataState = {
  seq: 0,
  phoneSeq: 0,
  page: { at: "overview" },
  every: null,
  list: "idle",
  home: { kind: "reading" },
  phone: null,
  playing: null,
  fetching: false,
  missed: null,
}

export type MyDataEvent =
  | {
      readonly type: "asked"
      readonly page: Page
    }
  /** Home deleted these for good: they are in nothing it says it keeps. */
  | { readonly type: "deleted"; readonly ids: ReadonlyArray<string> }
  /** The page went: nothing it asked for is wanted. */
  | { readonly type: "left" }
  | {
      readonly type: "everyAnswered"
      readonly seq: number
      /** Null when it didn't come. */
      readonly every: EveryNote | null
    }
  /** This phone's side alone is read again: its places became known. */
  | { readonly type: "phoneAsked" }
  | {
      readonly type: "homeAnswered"
      readonly seq: number
      readonly home: HomeReading
      /** A drag down, which reads home's whole list again though it adds up. */
      readonly again: boolean
    }
  | {
      readonly type: "phoneRead"
      /** The `phoneSeq` it answers. */
      readonly seq: number
      readonly phone: PhoneRead
    }
  | { readonly type: "played"; readonly id: string }
  | { readonly type: "started"; readonly id: string }
  | { readonly type: "missed"; readonly id: string }
  | { readonly type: "stopped"; readonly id: string }

/** Whether the page shown still has home's whole list to read. */
const wantsEvery = (
  { page, home, list, every }: MyDataState,
  again: boolean
): boolean =>
  list === "reading" &&
  page.at === "recordings" &&
  home.kind === "read" &&
  needsEvery(page.of, home.kept, again ? null : every)

export function stepMyData(
  state: MyDataState,
  event: MyDataEvent
): MyDataState {
  switch (event.type) {
    case "asked": {
      const seqs = { seq: state.seq + 1, phoneSeq: state.phoneSeq + 1 }
      const { page } = event
      const list: MyDataState["list"] =
        page.at === "overview" || page.phoneOnly ? "idle" : "reading"
      // A visit from the overview reads what home has heard since.
      const every = page.at === "overview" ? null : state.every
      const same =
        page.at === state.page.at &&
        (page.at === "overview" ||
          (state.page.at === "recordings" && page.of === state.page.of))
      return same
        ? { ...state, ...seqs, page, list, every }
        : {
            ...state,
            ...seqs,
            page,
            list,
            every,
            // A miss is said only on the kind it happened on.
            missed: null,
            home:
              state.home.kind === "read"
                ? { ...state.home, kept: { ...state.home.kept, notes: null } }
                : state.home,
          }
    }
    case "homeAnswered": {
      if (event.seq !== state.seq) return state
      const next = { ...state, home: event.home }
      return wantsEvery(next, event.again) ? next : { ...next, list: "idle" }
    }
    case "everyAnswered": {
      if (event.seq !== state.seq) return state
      return event.every === null
        ? { ...state, list: "missed" }
        : { ...state, every: event.every, list: "idle" }
    }
    case "left": {
      return {
        ...state,
        seq: state.seq + 1,
        list: "idle",
        page: { at: "overview" },
      }
    }
    case "deleted": {
      const gone = new Set(event.ids)
      // This phone's copy goes with it until this phone is read again, which
      // finds it only where it couldn't be let go.
      const phone =
        state.phone === null
          ? null
          : {
              ...state.phone,
              notes: state.phone.notes.filter(({ id }) => !gone.has(id)),
            }
      if (state.home.kind !== "read") return { ...state, phone }
      const { kept, every } = withoutDeleted(
        state.home.kept,
        state.every,
        state.page.at === "recordings" ? state.page.of : null,
        gone
      )
      return { ...state, home: { ...state.home, kept }, every, phone }
    }
    case "phoneAsked": {
      return { ...state, phoneSeq: state.phoneSeq + 1 }
    }
    case "phoneRead": {
      return event.seq === state.phoneSeq
        ? { ...state, phone: event.phone }
        : state
    }
    case "played": {
      return { ...state, playing: event.id, fetching: true, missed: null }
    }
    case "started": {
      return state.playing === event.id ? { ...state, fetching: false } : state
    }
    case "missed": {
      return state.playing === event.id
        ? {
            ...state,
            playing: null,
            fetching: false,
            missed: event.id,
          }
        : state
    }
    case "stopped": {
      return state.playing === event.id
        ? { ...state, playing: null, fetching: false }
        : state
    }
    default: {
      return assertNever(event)
    }
  }
}
