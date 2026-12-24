/**
 * The takes Takes lists, as one kind (EDGES, #3981; C2692): the declaration
 * `components/take-library`'s `Collection` derives its chips, orders and
 * sections from (`@some-ui/shared`). Pure; the words are `./words`'.
 *
 * One list holds every shape a take has here, as one union (`TakeRow`):
 *
 * - `home`: a take home keeps;
 * - `own`: one of the phone's, of any kind, that home doesn't list yet;
 * - `here`: one recorded on Takes itself that home doesn't have yet. Where
 *   the recorder shows, it lists these itself, so the list only counts them;
 * - `gap`: no take, but what the topic picked holds with none (a game's
 *   moment, GWB14 D15), placed by when it was. One at a take's own moment
 *   comes after it, where the rows are given takes first.
 *
 * Nothing here is many-ready, since the takes' runtime has no many-record
 * act yet (set aside, send home); a delete never is one.
 */

import type { ReactNode } from "react"
import type { PlaceName } from "@some-ui/core-utils"
import { PLACE_WORDS } from "@some-ui/core-utils"
import type { CollectionKind, Picks, RowRole, View } from "@some-ui/shared"
import type { PatternTake } from "@some-ui/voice-capture"

import type {
  Compartment,
  Sorted,
  TakeAbout,
  TakeKind,
  TakeStatus,
} from "./compartments"
import { TAKE_KINDS, TAKE_PLACES, TAKE_STATUSES } from "./compartments"
import type { TakeTopic } from "./kinds"
import type { LibraryTake } from "./model"
import type { PhoneTake } from "./runtime"
import { LIBRARY_WORDS } from "./words"

const WORDS = LIBRARY_WORDS

/** One thing a topic holds with no take: its key, when it was, its row. */
export type TopicGap = {
  readonly key: string
  /** ISO-8601, as a take's `recordedAt` is. */
  readonly at: string
  readonly body: ReactNode
}

export type TakeRow =
  | (Sorted & {
      readonly shape: "home"
      readonly take: LibraryTake
      readonly about: TakeAbout
    })
  | (Sorted & {
      readonly shape: "own"
      readonly take: PhoneTake
      readonly about: TakeAbout
    })
  | (Sorted & {
      readonly shape: "here"
      readonly take: PatternTake
      readonly about: TakeAbout
    })
  | {
      readonly shape: "gap"
      readonly gap: TopicGap
      /** The topic picked, which it is of. */
      readonly topic: TakeTopic
    }

/** What a chip of each group stands for. */
export type TakeValues = {
  readonly place: PlaceName
  readonly kind: TakeKind
  readonly topic: TakeTopic
  readonly status: TakeStatus
  /** A station on the conveyor, by its name. */
  readonly station: string
}

/** The chips picked: none in a group shows all of it. */
export type TakePicks = Picks<TakeValues>

/** How a list of takes is ordered. */
export type TakeOrder = "newest" | "oldest" | "topic"

export type TakeView = View<TakeOrder, never, TakeValues>

export type TakesKind = CollectionKind<
  TakeRow,
  never,
  TakeOrder,
  never,
  never,
  TakeValues
>

/** A place's dot: whose it is to give back now. */
const PLACE_DOT = {
  phone: "phone",
  both: "home",
  home: "home",
  sent: "home",
  gone: "attention",
  checking: "phone",
} as const satisfies Record<PlaceName, string>

export const placeDot = (place: PlaceName): "home" | "phone" | "attention" =>
  PLACE_DOT[place]

/** How a take of home's stands. */
export function statusOf(take: LibraryTake): TakeStatus {
  if (take.status === "deleted") return "deleted"
  if (take.status === "recording-let-go") return "let-go"
  if (take.status === "set-aside" || take.setAsideAt !== null) return "aside"
  if (take.heard === null) return "waiting"
  return take.heard.text.trim() === "" ? "silent" : "heard"
}

/** A row's id: its take's. */
export const rowId = (row: TakeRow): string =>
  row.shape === "gap" ? `gap:${row.gap.key}` : row.take.id

/** When it was, as an instant: home's and the phone's times are written apart. */
const whenOf = (row: TakeRow): number =>
  Date.parse(row.shape === "gap" ? row.gap.at : row.take.recordedAt)

/**
 * The kind of `compartment`'s takes: what they are about, in the order the
 * chips say it, its stations' names in the order a take
 * moves along them, which of them is the shelf (Canned), whose takes fold
 * under the rest until a station is picked (C424), and whether the recorder
 * shows, which then lists the takes recorded here.
 */
export const takesKind = ({
  compartment,
  topics,
  stations,
  shelf,
  recorder,
}: {
  readonly compartment: Compartment
  readonly topics: ReadonlyArray<TakeTopic>
  readonly stations: ReadonlyArray<string>
  readonly shelf: string | null
  readonly recorder: boolean
}): TakesKind => ({
  id: rowId,
  name: (row) =>
    row.shape === "gap" ? row.gap.key : WORDS.said(row.take.recordedAt),
  orders: {
    newest: { label: WORDS.order.newest, by: whenOf, desc: true },
    oldest: { label: WORDS.order.oldest, by: whenOf, desc: false },
    topic: {
      label: WORDS.order.topic,
      by: (row) => row.topic?.label ?? null,
      desc: false,
      then: { by: whenOf, desc: true },
    },
  },
  order: "newest",
  filters: {},
  groups: {
    place: {
      of: (row) => (row.shape === "gap" ? null : row.place),
      key: (place) => place,
      label: (place) => PLACE_WORDS[place],
      dot: placeDot,
      inOrder: TAKE_PLACES,
    },
    kind: {
      // A compartment holds one kind; only All tells them apart.
      of: (row) =>
        row.shape === "gap" || compartment !== "all" ? null : row.kind,
      key: (kind) => kind,
      label: (kind) => WORDS.kinds[kind].many,
      inOrder: TAKE_KINDS,
    },
    topic: {
      of: (row) => row.topic ?? null,
      key: ({ key }) => key,
      label: ({ label }) => label,
      inOrder: topics,
    },
    status: {
      of: (row) => (row.shape === "gap" ? null : (row.status ?? null)),
      key: (status) => status,
      label: (status) => WORDS.status[status],
      inOrder: TAKE_STATUSES,
    },
    station: {
      of: (row) => (row.shape === "gap" ? null : row.station),
      key: (station) => station,
      label: (station) => station,
      inOrder: stations,
      folds: (station) => station === shelf,
    },
  },
  role: (row): RowRole =>
    row.shape === "gap"
      ? "between"
      : row.shape === "here" && recorder
        ? "elsewhere"
        : "record",
  edges: {},
  acts: {},
})
