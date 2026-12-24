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
 *   chart counts them (C2780), and by where it is kept. What fills this phone
 *   also opens just those with a copy here (C2790).
 *
 * Each recording's preview (Play) and its own acts are the page's, which
 * holds the runtime. Every word is `./words`'.
 */

import type { PlaceName } from "@some-ui/core-utils"
import { formatSize, PLACE_WORDS, PLACES } from "@some-ui/core-utils"
import type { FigureKind, Measure, Narrowing } from "@some-ui/shared"
import { declareFigures, inView, ownKey, viewOfSearch } from "@some-ui/shared"

import { offersDelete } from "./deleting"
import type { KindItem, KindView, Of } from "./model"
import { isKind, isOnHome, mondayHereOf, mondayOf } from "./model"
import type { ReceiptPage } from "./receipt-kind"
import { kindPage } from "./receipt-kind"
import {
  DELETING,
  itemName,
  KIND_NAMES,
  MY_DATA,
  recordingsCount,
  weekOf,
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
  readonly place: PlaceName
  /**
   * Whether this phone's read lists a copy, wherever else it is kept (C2790):
   * picked by What fills this phone alone. A figure comes apart by `place`,
   * which says it with home's side.
   */
  readonly copy: "here" | "away"
}

/** The ways a figure comes apart on the page. */
export type PartName = Exclude<keyof RecordingParts, "copy">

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

export type Side = "onHome" | "notHome" | "refused" | "aside"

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
          keeps: isOnHome,
        },
        notHome: {
          label: MY_DATA.figure.notHome,
          keeps: (item) => !isOnHome(item),
        },
        refused: {
          label: MY_DATA.figure.refused,
          keeps: (item) =>
            item.place.at === "phone" && item.place.why.says === "refused",
        },
        aside: {
          label: MY_DATA.figure.aside,
          keeps: (item) => item.aside,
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
          of: (item) => item.place.at,
          key: ownKey,
          label: (place) => PLACE_WORDS[place],
          is: (value): value is PlaceName =>
            PLACES.some((place) => place === value),
          first: "largest",
        },
        copy: {
          by: MY_DATA.figure.copy,
          of: (item) => (item.plays === "here" ? "here" : "away"),
          key: ownKey,
          label: () => MY_DATA.figure.copy,
          // No link names the ones without: they can't be told for sure.
          is: (value): value is "here" => value === "here",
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
 * alone: not one that also picks when each reached home, or whether it was
 * set aside there, which only home's list says.
 */
export const ofCopies = ({ filter, picks }: RecordingsView): boolean =>
  (picks?.copy === "here" || picks?.place === "both") &&
  filter !== "aside" &&
  picks.place !== "home" &&
  picks.arrived == null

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
    ...(place == null ? [] : [PLACE_WORDS[place]]),
    ...(kind == null ? [] : [KIND_NAMES[kind]]),
    ...(week == null ? [] : [MY_DATA.figure.week(weekOf(week))]),
    ...(arrived == null ? [] : [arrivedLabel(arrived)]),
    // Said by the place already.
    ...(copy == null || place === "both" ? [] : [MY_DATA.figure.copy]),
  ]
  return said.length === 0 ? MY_DATA.figure.every : said.join(", ")
}

/**
 * The page over `view`'s: its last-named pick but `copy` let go, taken apart by it, so
 * it lists the part this one was; null where My data itself is next up. Over
 * all of a kind's copies on this phone is the kind's whole page.
 */
export function widerView({ filter, picks = {} }: RecordingsView): {
  readonly view: RecordingsView
  readonly by?: PartName
} | null {
  const copies = picks.copy != null
  const by = (
    copies
      ? (["arrived", "week", "place"] as const)
      : (["arrived", "week", "kind", "place"] as const)
  ).find((name) => picks[name] != null)
  const gone = by ?? (copies ? "copy" : undefined)
  if (gone === undefined) return null
  const { [gone]: _last, ...rest } = picks
  const kept = gone === "copy" ? null : filter
  const none = Object.values(rest).every((pick) => pick == null)
  return kept === null && none
    ? null
    : {
        view: { filter: kept, picks: rest },
        ...(by === undefined ? {} : { by }),
      }
}
