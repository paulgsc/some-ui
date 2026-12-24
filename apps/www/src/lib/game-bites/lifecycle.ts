/**
 * Where a game bite is on this phone (GWB19, #3718): one closed union over
 * the stores `./runtime` keeps it in, so every bite the record, the keeping
 * notes or memory names reads as exactly one place, and every move the
 * store makes is one this table allows. Pure. Audio on the shelf with
 * nothing naming it is no bite's place; the shelf only says where a bite
 * home holds has its audio.
 *
 * The stores are `BiteStores`'.
 *
 * A bite's places, in the order it moves through them:
 * - `queued`: handed to the store, its keep waiting its turn behind another
 *   call, in memory only;
 * - `unkept`: recorded, refused by storage and by the shelf, held in memory
 *   only to try again, so closing the app loses it;
 * - `parked`: refused by storage, saved with its audio on the shelf to try
 *   again, so a relaunch finds it (GWB20, #3719);
 * - `keeping`: noted, its audio being written;
 * - `held-back`: kept, its Undo still open: not yet noted on its way
 *   (`wentAt`), though its hold may have run out a moment ago;
 * - `on-its-way`: kept, for the voice lane to copy for home;
 * - `home-holds`: home holds it; its audio is still `here`, or `gone` (let
 *   go, the record of it staying: owner, 2026-10-29, #2080), or `unread`
 *   until this page load has read the shelf.
 *
 * A bite the record names is where the record says, whatever else names it:
 * the record is written last, so it is the furthest a bite has got.
 */
import type { KeptBite, StoredBite } from "@some-ui/game-week"

import { isReady } from "./model"

export type BitePlace =
  | { readonly kind: "queued"; readonly bite: KeptBite }
  | { readonly kind: "unkept"; readonly bite: KeptBite }
  | { readonly kind: "parked"; readonly bite: KeptBite }
  | { readonly kind: "keeping"; readonly bite: KeptBite }
  | { readonly kind: "held-back"; readonly bite: StoredBite }
  | { readonly kind: "on-its-way"; readonly bite: StoredBite }
  | {
      readonly kind: "home-holds"
      readonly bite: StoredBite
      readonly since: number
      readonly audio: HomeAudio
    }

/** Where a bite home holds has its audio: on this phone, let go, or not yet read. */
type HomeAudio = "here" | "gone" | "unread"

/** The stores a bite can be in, as `./runtime` holds them now. */
export type BiteStores = {
  /** In this device's storage: each bite once kept, and since when home holds it (`homeSince`). */
  readonly record: ReadonlyArray<StoredBite>
  /** Noted before a bite's audio is written, so a launch after a stop between the two finds it. */
  readonly keeping: ReadonlyArray<KeptBite>
  /** Refused by storage and the shelf, held in memory only to try again. */
  readonly unkept: ReadonlyArray<KeptBite>
  /** Refused by storage, saved on the shelf with its audio to try again. */
  readonly parked: ReadonlyArray<KeptBite>
  /** Handed to the store, waiting for their keep's turn, in memory. */
  readonly queued: ReadonlyArray<KeptBite>
  /**
   * The bites whose audio is on the shelf, as far as this page load knows:
   * null until it has read the shelf.
   */
  readonly shelved: ReadonlySet<string> | null
}

/** Where a bite the record names is: by what the record says, never the clock. */
function recorded(
  bite: StoredBite,
  shelved: ReadonlySet<string> | null
): BitePlace {
  const since = bite.homeSince
  if (since !== undefined) {
    const audio: HomeAudio =
      shelved === null ? "unread" : shelved.has(bite.id) ? "here" : "gone"
    return { kind: "home-holds", bite, since, audio }
  }
  return isReady(bite)
    ? { kind: "on-its-way", bite }
    : { kind: "held-back", bite }
}

/**
 * Every bite any store names, each once, at its place: the
 * record's in its order, then those only noted as being kept, then those
 * saved on the shelf to try again, then those held in memory to try again,
 * then those waiting for their keep.
 */
export function placesOf(stores: BiteStores): ReadonlyArray<BitePlace> {
  const named = new Set<string>()
  const once = (bite: { readonly id: string }): boolean => {
    if (named.has(bite.id)) return false
    named.add(bite.id)
    return true
  }
  return [
    ...stores.record.filter(once).map((bite) => recorded(bite, stores.shelved)),
    ...stores.keeping
      .filter(once)
      .map((bite): BitePlace => ({ kind: "keeping", bite })),
    ...stores.parked
      .filter(once)
      .map((bite): BitePlace => ({ kind: "parked", bite })),
    ...stores.unkept
      .filter(once)
      .map((bite): BitePlace => ({ kind: "unkept", bite })),
    ...stores.queued
      .filter(once)
      .map((bite): BitePlace => ({ kind: "queued", bite })),
  ]
}

export type PlaceKind = BitePlace["kind"]

/** How a bite leaves the phone's stores for good. */
export type Gone = "undone" | "lost"

/**
 * The moves a bite may make, from each place: to another place, or out of
 * every store (`undone`, by Undo while it is held back; `lost`, see below).
 * Staying put is always allowed.
 *
 * `keeping` → `unkept` is a keep whose audio or record write failed;
 * `queued` → `unkept` one refused before it noted the bite. Either goes on
 * to `parked` once the shelf takes it; `keeping` → `parked` is a parked
 * bite's try that failed again.
 * An unkept or parked bite whose Undo is over goes home from where it is
 * (GWB30), and is then home's.
 * A parked bite is never lost: only Undo, its keep or home holding it takes
 * it off the shelf.
 *
 * The table says what the code does, defects included:
 * - `lost` happens only when the page goes (`mayMove`'s `relaunch`): a
 *   queued bite, or an unkept one the shelf refused too, both in memory
 *   only, and a keeping note whose audio never reached the shelf, which
 *   names nothing to keep (GB2's Tolerance);
 * - `on-its-way` → `held-back` happens only when the page goes too: a
 *   bite noted on its way while storage refused the note, its page closed
 *   before a write kept it, is read off the clock again at the next launch
 *   (GB2's Tolerance, GWB25);
 * - `home-holds` → `parked`, `keeping` or `lost`, likewise: a held bite home
 *   took while storage refused to note it. Its saved copy or its note, if
 *   it has one, is found again and offered again; home has it either way
 *   (GWB30).
 */
export const MOVES: Readonly<
  Record<PlaceKind, ReadonlyArray<PlaceKind | Gone>>
> = {
  // A keep notes the bite before anything else, so it passes through keeping.
  queued: ["keeping", "unkept", "lost"],
  unkept: ["keeping", "parked", "home-holds", "undone", "lost"],
  parked: ["keeping", "home-holds", "undone"],
  keeping: [
    "unkept",
    "parked",
    "held-back",
    "on-its-way",
    "home-holds",
    "lost",
  ],
  "held-back": ["on-its-way", "undone"],
  "on-its-way": ["home-holds", "held-back"],
  "home-holds": ["parked", "keeping", "lost"],
}

/** The moves only a page that went makes (`MOVES`' own words on each). */
const AT_RELAUNCH: ReadonlySet<string> = new Set([
  "on-its-way → held-back",
  "home-holds → parked",
  "home-holds → keeping",
])

/** Whether a bite may move from `from` to `to`; `lost` only when the page went (`relaunch`). */
export const mayMove = (
  from: PlaceKind,
  to: PlaceKind | Gone,
  relaunch = false
): boolean =>
  from === to ||
  (MOVES[from].includes(to) &&
    ((to !== "lost" && !AT_RELAUNCH.has(`${from} → ${to}`)) || relaunch))

/** Audio home holds never comes back once gone; an unread shelf is read, never forgotten mid-page. */
const AUDIO_MOVES: Readonly<Record<HomeAudio, ReadonlyArray<HomeAudio>>> = {
  unread: ["here", "gone"],
  here: ["gone"],
  gone: [],
}

/** Each bite that moved between `before` and `after`, where the table forbids it. A new page load (`relaunch`) may read a shelf again. */
export function forbiddenMoves(
  before: ReadonlyArray<BitePlace>,
  after: ReadonlyArray<BitePlace>,
  gone: (id: string) => Gone,
  relaunch = false
): ReadonlyArray<string> {
  const now = new Map(after.map((place) => [place.bite.id, place]))
  const was = new Map(before.map((place) => [place.bite.id, place.kind]))
  const audioOf = (place: BitePlace | undefined): HomeAudio | null =>
    place?.kind === "home-holds" ? place.audio : null
  return [
    ...before.flatMap((place) => {
      const { bite, kind } = place
      const next = now.get(bite.id)
      const to = next?.kind ?? gone(bite.id)
      if (!mayMove(kind, to, relaunch)) return [`${bite.id}: ${kind} → ${to}`]
      const [from, into] = [audioOf(place), audioOf(next)]
      if (from === null || into === null || from === into) return []
      if (AUDIO_MOVES[from].includes(into)) return []
      // A new page load reads its shelf again; audio let go stays gone.
      if (relaunch && into === "unread" && from !== "unread") return []
      return [`${bite.id}: audio ${from} → ${into}`]
    }),
    // A bite appears only as said: queued, unkept, parked, keeping, or kept.
    ...after.flatMap(({ bite, kind }) =>
      was.has(bite.id) || kind !== "home-holds"
        ? []
        : [`${bite.id}: appeared ${kind}`]
    ),
  ]
}
