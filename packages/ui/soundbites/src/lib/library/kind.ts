/**
 * A take of home's as a kind (EDGES, #3981; C2653): Takes' compartment
 * pages and the conveyor list home's takes, and this is the one declaration
 * of them a `Collection` derives from (`@some-ui/shared`): ordered by when
 * each was said, filtered by how each stands (`statusOf`, which the list
 * already sorts its chips by). Pure; the words are `./words`'.
 *
 * Declared, not yet drawn: `components/take-library` still lists by hand,
 * since a collection can't yet page or search home, place rows between rows
 * (a game's moments with no bite), or hold the phone's own takes beside
 * home's. Nothing here is many-ready, since the takes' runtime has no
 * many-record act yet (set aside, send home); a delete never is one.
 */
import type { CollectionKind, Filter } from "@some-ui/shared"
import { declareKind } from "@some-ui/shared"

import type { TakeStatus } from "./compartments"
import type { LibraryTake } from "./model"
import { LIBRARY_WORDS } from "./words"

const WORDS = LIBRARY_WORDS

/** How a take of home's stands. */
export function statusOf(take: LibraryTake): TakeStatus {
  if (take.status === "deleted") return "deleted"
  if (take.status === "recording-let-go") return "let-go"
  if (take.status === "set-aside" || take.setAsideAt !== null) return "aside"
  if (take.heard === null) return "waiting"
  return take.heard.text.trim() === "" ? "silent" : "heard"
}

const standing = (status: TakeStatus): Filter<LibraryTake> => ({
  label: WORDS.status[status],
  keeps: (take) => statusOf(take) === status,
})

export type TakeKindOfHome = CollectionKind<
  LibraryTake,
  never,
  "newest" | "oldest",
  TakeStatus,
  never
>

export const HOME_TAKE_KIND: TakeKindOfHome = declareKind<LibraryTake>()({
  id: (take) => take.id,
  name: (take) => WORDS.said(take.recordedAt),
  orders: {
    newest: {
      label: WORDS.order.newest,
      by: (take) => take.recordedAt,
      desc: true,
    },
    oldest: {
      label: WORDS.order.oldest,
      by: (take) => take.recordedAt,
      desc: false,
    },
  },
  order: "newest",
  filters: {
    heard: standing("heard"),
    waiting: standing("waiting"),
    silent: standing("silent"),
    aside: standing("aside"),
    "let-go": standing("let-go"),
    deleted: standing("deleted"),
  },
  edges: {},
  acts: {},
})
