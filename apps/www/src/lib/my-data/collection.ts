import { formatSize } from "@some-ui/core-utils"
/**
 * My data's recordings as a collection (EDGES, #3981; C2642) and what its
 * figures count (#4159; C2779): declared once for `@some-ui/shared`, of every
 * kind or of one.
 *
 * - **The list** orders by when each was recorded, how big and how long it
 *   is, sends many home again at once (GWB23's Try again, on a selection),
 *   and opens My data's one delete path (`./deleting`, MD3) on a selection of
 *   what it offers to delete. A recording's up edges are the video, the
 *   episode or the spoken card it was said for (C2701) and, among several
 *   kinds, its own kind's page.
 * - **The figures** are how much room and how many, and come apart by kind,
 *   by the week each was recorded, by the week it reached home, as the growth
 *   chart counts them (C2780), by where it is kept, and by whether a copy is
 *   on this phone, which What fills this phone counts (C2790).
 *
 * Each recording's preview (Play) and its own acts are the page's, which
 * holds the runtime. Every word is `./words`'.
 */
import type { FigureKind, Measure, Narrowing } from "@some-ui/shared"
import { declareFigures, inView, ownKey, viewOfSearch } from "@some-ui/shared"

import { offersDelete } from "./deleting"
import type { KindItem, KindView, Of, Where } from "./model"
import { isKind, isOnHome, mondayHereOf, mondayOf, WHERE_ORDER } from "./model"
import type { ReceiptPage } from "./receipt-kind"
import { kindPage } from "./receipt-kind"
import {
  DELETING,
  itemName,
  KIND_NAMES,
  MY_DATA,
  recordingsCount,
  weekOf,
  WHERE_WORDS,
} from "./words"

const WORDS = MY_DATA.collection
const PARTS = MY_DATA.figure.by

/** Whether home took it but this phone can send it again (GWB23). */
export const sendsAgain = (item: KindItem): boolean =>
  item.refused?.retry === true

/** When it was recorded, as an instant: ISO times may carry any offset. */
const recordedAt = (item: KindItem): number => Date.parse(item.at)

/** What each group's parts are. */
export type RecordingParts = {
  readonly kind: Of
  /** The Monday of the week it was recorded where this phone is, `YYYY-MM-DD`. */
  readonly week: string
  /** The Monday (UTC, as home counts) of the week it reached home, or `NOT_ARRIVED`. */
  readonly arrived: string
  readonly place: Where
  /** Whether a copy is on this phone, wherever else it is kept (C2790). */
  readonly copy: "here" | "away"
}

/** The part of the recordings home doesn't hold, by when each reached it. */
export const NOT_ARRIVED = "none"

/** Whether `value` is a Monday's date: a link may say anything. */
function isMonday(value: string): boolean {
  const at = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(at) && mondayOf(new Date(at)) === value
}

const arrivedLabel = (week: string): string =>
  week === NOT_ARRIVED
    ? MY_DATA.figure.notHome
    : MY_DATA.figure.arrived(weekOf(week))

export type Side = "onHome" | "notHome"

export type RecordingFigures = FigureKind<
  KindItem,
  ReceiptPage,
  "newest" | "oldest" | "largest" | "longest",
  Side,
  "again",
  RecordingParts,
  "room" | "here" | "count"
>

/** Which recordings a figure counts. */
export type RecordingsView = Narrowing<Side, RecordingParts>

/**
 * The recordings, offering the delete path on what `offersDelete` passes with
 * `unread`, the stores not handed in (null while this phone's read isn't in),
 * where the page `deletes`, and Send again where it `sends`. `ofOne`: the
 * page is of one kind, so no recording leads to its kind's.
 */
export const recordingsOf = (
  unread: ReadonlyArray<string> | null,
  offers: {
    readonly sends: boolean
    readonly deletes: boolean
    readonly ofOne: boolean
  } = { sends: true, deletes: true, ofOne: true }
): RecordingFigures =>
  declareFigures<
    KindItem,
    ReceiptPage,
    "newest" | "oldest" | "largest" | "longest",
    Side,
    "again",
    RecordingParts,
    "room" | "here" | "count"
  >(
    {
      id: (item) => item.id,
      name: (item) => WORDS.name(itemName(item.at)),
      orders: {
        newest: { label: WORDS.newest, by: recordedAt, desc: true },
        oldest: { label: WORDS.oldest, by: recordedAt, desc: false },
        largest: { label: WORDS.largest, by: (item) => item.bytes, desc: true },
        longest: {
          label: WORDS.longest,
          by: (item) => item.durationMs ?? -1,
          desc: true,
        },
      },
      order: "newest",
      filters: {
        onHome: {
          label: MY_DATA.figure.onHome,
          keeps: (item) => isOnHome(item.where),
        },
        notHome: {
          label: MY_DATA.figure.notHome,
          keeps: (item) => !isOnHome(item.where),
        },
      },
      edges: {
        up: ({ of, saidFor }) => [
          ...(saidFor === null ? [] : [saidFor]),
          ...(offers.ofOne
            ? []
            : [{ label: KIND_NAMES[of], page: kindPage(of) }]),
        ],
      },
      acts: {
        again: {
          does: "sendHome",
          label: WORDS.again,
          applies: (item) => offers.sends && sendsAgain(item),
          doing: WORDS.sending,
          done: WORDS.sent,
        },
      },
      ...(offers.deletes
        ? {
            deletes: {
              applies: (item) => offersDelete(item.of, item, unread),
              label: DELETING.deleteSelected,
            },
          }
        : {}),
    },
    {
      parts: {
        kind: {
          by: PARTS.kind,
          of: (item) => item.of,
          key: ownKey,
          label: (of) => KIND_NAMES[of],
          is: isKind,
          first: "largest",
        },
        week: {
          by: PARTS.week,
          of: (item) => mondayHereOf(new Date(item.at)),
          key: ownKey,
          label: (week) => MY_DATA.figure.week(weekOf(week)),
          is: (value): value is string => isMonday(value),
          first: "last",
        },
        arrived: {
          by: PARTS.arrived,
          of: (item) =>
            item.arrivedAt === null
              ? NOT_ARRIVED
              : mondayOf(new Date(item.arrivedAt)),
          key: ownKey,
          label: arrivedLabel,
          is: (value): value is string =>
            value === NOT_ARRIVED || isMonday(value),
          first: "last",
        },
        place: {
          by: PARTS.place,
          of: (item) => item.where,
          key: ownKey,
          label: (where) => WHERE_WORDS[where],
          is: (value): value is Where =>
            WHERE_ORDER.some((where) => where === value),
          first: "largest",
        },
        copy: {
          by: PARTS.copy,
          of: (item) => (item.plays === "here" ? "here" : "away"),
          key: ownKey,
          label: (copy) => MY_DATA.figure.copy[copy],
          is: (value): value is "here" | "away" =>
            value === "here" || value === "away",
          first: "largest",
        },
      },
      measures: {
        // A recording home let go takes no room; its words stay (IW14).
        room: {
          by: (item) => (item.wentAt === null ? item.bytes : 0),
          say: formatSize,
        },
        // The copy here takes its room, whatever home did with its own.
        here: { by: (item) => item.bytes, say: formatSize },
        count: { by: () => 1, say: recordingsCount },
      },
    }
  )

/** The recordings' figures, for what only reads a view and its parts. */
export const RECORDINGS: RecordingFigures = recordingsOf(null)

/**
 * Whether `view` counts this phone's copies, which this phone can count
 * alone: not one that also picks when each reached home, or whether home set
 * it aside, which only home's list says.
 */
export const ofCopies = ({ picks }: RecordingsView): boolean =>
  picks?.copy === "here" &&
  picks.arrived == null &&
  (picks.place == null || !isOnHome(picks.place))

/** The recordings `shows` counts of those the page has in hand. */
export const recordsOf = (
  figures: RecordingFigures,
  { items, copies }: Pick<KindView, "items" | "copies">,
  shows: RecordingsView
): ReadonlyArray<KindItem> =>
  inView(figures, ofCopies(shows) ? [...items, ...copies] : items, shows)

/** The room `shows` adds up: this phone's copies', or what is kept. */
export const roomOf = (
  { measures }: RecordingFigures,
  shows: RecordingsView
): Measure<KindItem> =>
  shows.picks?.copy === "here" ? measures.here : measures.room

/**
 * The room each of `shows`' parts adds up, as the page it opens will: with a
 * copy here, this phone's, though home let its own recording go.
 */
export const partRoomOf = (
  figures: RecordingFigures,
  shows: RecordingsView,
  group: keyof RecordingParts
): Measure<KindItem> => {
  const { here } = figures.measures
  const room = roomOf(figures, shows)
  return group === "copy"
    ? { ...room, by: (item) => (item.plays === "here" ? here : room).by(item) }
    : room
}

/** The view a link names: `kind` from the page's address, the rest its words. */
export const recordingsView = (
  kind: Of | null,
  search: Readonly<Record<string, unknown>>
): RecordingsView => {
  const view = viewOfSearch(RECORDINGS, { ...search, kind: undefined })
  return kind === null ? view : { ...view, picks: { ...view.picks, kind } }
}

/** What `view` counts, named: its picks, widest first, or every recording. */
export function viewName({ filter, picks = {} }: RecordingsView): string {
  const { kind, week, arrived, place, copy } = picks
  const said = [
    // Where it is says which side it is on.
    ...(filter === null || place != null ? [] : [MY_DATA.figure[filter]]),
    ...(place == null ? [] : [WHERE_WORDS[place]]),
    ...(kind == null ? [] : [KIND_NAMES[kind]]),
    ...(week == null ? [] : [MY_DATA.figure.week(weekOf(week))]),
    ...(arrived == null ? [] : [arrivedLabel(arrived)]),
    ...(copy == null ? [] : [MY_DATA.figure.copy[copy]]),
  ]
  return said.length === 0 ? MY_DATA.figure.every : said.join(", ")
}

/**
 * The page over `view`'s: its last-named pick let go, taken apart by it, so
 * it lists the part this one was; null where My data itself is next up.
 */
export function widerView({ filter, picks = {} }: RecordingsView): {
  readonly view: RecordingsView
  readonly by: keyof RecordingParts
} | null {
  const by = (["copy", "arrived", "week", "kind", "place"] as const).find(
    (name) => picks[name] != null
  )
  if (by === undefined) return null
  const { [by]: _last, ...rest } = picks
  const none = Object.values(rest).every((pick) => pick == null)
  return filter === null && none ? null : { view: { filter, picks: rest }, by }
}
