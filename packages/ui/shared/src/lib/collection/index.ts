/**
 * A collection (EDGES, #3981): a list of one kind of record, derived from the
 * kind's declaration. The owner, 2026-12-15: "a list of things I can act on
 * is a table: sort, filter, select many and act on them at once."
 *
 * A kind declares itself once, as a `CollectionKind`, whose orders, filters
 * and many-ready acts are keyed by string literals the compiler checks:
 *
 * - **orders**: each order it offers (a chip), the field it reads and its
 *   direction, and the one it opens in;
 * - **filters**: each filter it offers (a chip), and which records it keeps;
 * - **edges**: the pages one record opens (`open`), belongs to (`up`) and is
 *   related to (`across`), as `../edges` declares them;
 * - **acts**: what applies to many at once, `ManyAct`, never a discard
 *   (below).
 *
 * The host gives what only it has at render: each act's run (one per key, so
 * none is left out), a record's preview and its own single-record acts, and
 * how a page opens (`../../components/ui/collection`).
 *
 * **A many-ready act never discards** (CLAUDE.md, "Never lose the record"):
 * what it `does` is one of `MANY_DOES`, which holds no delete. A delete goes
 * through the host's own delete path, which asks and leaves a receipt: the
 * declaration's `deletes`, which only opens that path on the selection.
 *
 * Pure: TanStack Table's core (`@tanstack/table-core`, C2641) sorts, filters
 * and selects the rows from the declaration and the view; `planAct` says
 * what an act would do to a selection; `./runtime` runs it; every word of
 * the collection's own is `./words`'.
 */
import type { Row } from "@tanstack/table-core"
import {
  columnFilteringFeature,
  constructTable,
  createFilteredRowModel,
  createSortedRowModel,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
} from "@tanstack/table-core"
import { storeReactivityBindings } from "@tanstack/table-core/store-reactivity-bindings"

/**
 * What a many-ready act does to each record: none discards it. Each moves the
 * record or changes a mark on it (aside, archived, back, home, a flag
 * cleared), and the record, its words and its history stay: none is a
 * delete.
 */
export const MANY_DOES = [
  "setAside",
  "archive",
  "bringBack",
  "sendHome",
  // Clears a flag on the record and keeps it: Needs your attention's Keep,
  // which marks a take fine as heard. The take, its words and its history
  // all stay.
  "keep",
] as const
export type ManyDoes = (typeof MANY_DOES)[number]

/** One order a kind offers: its chip, the field it reads, and its direction. */
export type Order<R> = {
  readonly label: string
  readonly by: (record: R) => number | string
  /** Largest or latest first. */
  readonly desc: boolean
}

/** One filter a kind offers: its chip, and which records it keeps. */
export type Filter<R> = {
  readonly label: string
  readonly keeps: (record: R) => boolean
}

/** What a kind can do to many of its records at once, never a discard. */
export type ManyAct<R> = {
  readonly does: ManyDoes
  /** Its button: "Send again". */
  readonly label: string
  /** Whether it applies to this record; a selection runs it on those it does. */
  readonly applies: (record: R) => boolean
  /** Said while it runs on `n` records. */
  readonly doing: (n: number) => string
  /** Said once it ran on `n`: how many and what changed. */
  readonly done: (n: number) => string
}

/**
 * The host's own delete path, opened on a selection: it asks once and leaves
 * a receipt for each record (My data's sheet, LA19). The collection only
 * opens it.
 */
export type DeletePath<R> = {
  readonly applies: (record: R) => boolean
  /** Its button for `n` records: "Delete 3…". */
  readonly label: (n: number) => string
}

/** A kind's page edges: what one record opens, belongs to and is related to. */
export type PageEdges<R, P extends string> = {
  readonly open?: (record: R) => P | null
  readonly up?: (record: R) => ReadonlyArray<{ label: string; page: P }>
  readonly across?: (record: R) => ReadonlyArray<{ label: string; page: P }>
}

/** A kind, declared once: everything its collection derives. */
export type CollectionKind<
  R,
  P extends string,
  O extends string,
  F extends string,
  A extends string,
> = {
  /** A record's stable id. */
  readonly id: (record: R) => string
  /** A record named, for its checkbox and a screen reader. */
  readonly name: (record: R) => string
  readonly orders: Readonly<Record<O, Order<R>>>
  /** The order it opens in. */
  readonly order: NoInfer<O>
  readonly filters: Readonly<Record<F, Filter<R>>>
  readonly edges: PageEdges<R, P>
  readonly acts: Readonly<Record<A, ManyAct<R>>>
  readonly deletes?: DeletePath<R>
}

/** Any declared kind, for what reads only a kind's shape. */
// oxlint-disable-next-line typescript/no-explicit-any -- a declared kind of any record; each reader names its own
export type AnyKind<R> = CollectionKind<R, any, any, any, any>

/** Declares a kind of `R`, inferring its pages, orders, filters and acts. */
export const declareKind =
  <R>() =>
  <
    O extends string,
    F extends string,
    A extends string,
    // A kind with no page edges opens none.
    P extends string = never,
  >(
    kind: CollectionKind<R, P, O, F, A>
  ): CollectionKind<R, P, O, F, A> =>
    kind

/** What the person chose to see: an order, and a filter or all. */
export type View<O extends string, F extends string> = {
  readonly order: O
  readonly filter: F | null
}

/** The view a kind opens in. */
export const openingView = <R, O extends string, F extends string>(
  kind: CollectionKind<R, string, O, F, string>
): View<O, F> => ({ order: kind.order, filter: null })

/** One row as shown: its record, and whether it can be or is selected. */
export type ShownRow<R> = {
  readonly id: string
  readonly record: R
  readonly selectable: boolean
  readonly selected: boolean
}

export type Shown<R, F extends string> = {
  readonly rows: ReadonlyArray<ShownRow<R>>
  /** How many of all the records `filter` keeps. */
  readonly count: (filter: F) => number
  /** How many records there are, before any filter. */
  readonly total: number
  /** How many of the rows shown are selected. */
  readonly selected: number
  /** Whether every selectable row shown is selected, and there is one. */
  readonly allSelected: boolean
}

/** A declared record's keys, as the keys they are. */
export function keysOf<K extends string>(
  record: Readonly<Record<K, unknown>>
): ReadonlyArray<K> {
  const isKey = (key: string): key is K => Object.hasOwn(record, key)
  return Object.keys(record).filter(isKey)
}

/** Whether any act, or the delete path, applies to `record`. */
export function selectable<R>(kind: AnyKind<R>, record: R): boolean {
  const acts: ReadonlyArray<ManyAct<R>> = Object.values(kind.acts)
  return (
    acts.some((act) => act.applies(record)) ||
    (kind.deletes?.applies(record) ?? false)
  )
}

const FEATURES = tableFeatures({
  coreReactivityFeature: storeReactivityBindings(),
  rowSortingFeature,
  columnFilteringFeature,
  rowSelectionFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
})

type Boxed<R> = { readonly record: R }

const ORDER = "order"
const FILTER = "filter"

const ascending = (a: number | string, b: number | string): number => {
  if (typeof a === "number" && typeof b === "number") return a - b
  return String(a).localeCompare(String(b))
}

/**
 * The rows `view` shows of `records`, in its order, with what of them is
 * selected: TanStack Table's sorted, filtered and selected row models over
 * the kind's declared order and filter.
 */
export function shownOf<R, O extends string, F extends string>(
  kind: CollectionKind<R, string, O, F, string>,
  records: ReadonlyArray<R>,
  view: View<NoInfer<O>, NoInfer<F>>,
  selected: ReadonlySet<string>
): Shown<R, F> {
  const order = kind.orders[view.order]
  const filter = view.filter === null ? null : kind.filters[view.filter]
  const selection: Record<string, true> = {}
  for (const id of selected) selection[id] = true
  // Each record boxed, since TanStack's rows hold objects of any shape.
  const table = constructTable({
    features: FEATURES,
    data: records.map((record) => ({ record })),
    getRowId: ({ record }: Boxed<R>): string => kind.id(record),
    enableRowSelection: (row: Row<typeof FEATURES, Boxed<R>>): boolean =>
      selectable(kind, row.original.record),
    columns: [
      {
        id: ORDER,
        accessorFn: ({ record }: Boxed<R>): number | string => order.by(record),
        sortFn: (a, b): number =>
          ascending(a.getValue<number | string>(ORDER), b.getValue(ORDER)),
      },
      {
        id: FILTER,
        accessorFn: ({ record }: Boxed<R>): boolean =>
          filter?.keeps(record) ?? true,
        filterFn: (row): boolean => row.getValue<boolean>(FILTER),
      },
    ],
    state: {
      sorting: [{ id: ORDER, desc: order.desc }],
      columnFilters: filter === null ? [] : [{ id: FILTER, value: true }],
      rowSelection: selection,
    },
  })
  const rows = table.getRowModel().rows.map((row) => ({
    id: row.id,
    record: row.original.record,
    selectable: row.getCanSelect(),
    selected: row.getCanSelect() && row.getIsSelected(),
  }))
  const choosable = rows.filter((row) => row.selectable)
  const chosen = choosable.filter((row) => row.selected).length
  return {
    rows,
    count: (key) =>
      records.filter((record) => kind.filters[key].keeps(record)).length,
    total: records.length,
    selected: chosen,
    allSelected: choosable.length > 0 && chosen === choosable.length,
  }
}

/** `selected` with `id` turned over. */
export function toggled(
  selected: ReadonlySet<string>,
  id: string
): ReadonlySet<string> {
  const next = new Set(selected)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/** Every selectable row shown, or none once all of them are selected. */
export function allOrNone<R, F extends string>(
  shown: Shown<R, F>
): ReadonlySet<string> {
  if (shown.allSelected) return new Set()
  return new Set(
    shown.rows.filter((row) => row.selectable).map((row) => row.id)
  )
}

/**
 * What running `act` on the selection would do: nothing when it applies to
 * none of the rows shown and selected, else the ids it applies to.
 */
export type Plan<A extends string> =
  | { readonly kind: "none" }
  | {
      readonly kind: "run"
      readonly act: A
      readonly ids: ReadonlyArray<string>
    }

export function planAct<R, F extends string, A extends string>(
  kind: CollectionKind<R, string, string, F, A>,
  act: A,
  shown: Shown<R, F>
): Plan<A> {
  const ids = shown.rows
    .filter((row) => row.selected && kind.acts[act].applies(row.record))
    .map((row) => row.id)
  return ids.length === 0 ? { kind: "none" } : { kind: "run", act, ids }
}

/** The selected rows shown that the delete path applies to. */
export function deletable<R, F extends string>(
  kind: AnyKind<R>,
  shown: Shown<R, F>
): ReadonlyArray<string> {
  const { deletes } = kind
  if (deletes === undefined) return []
  return shown.rows
    .filter((row) => row.selected && deletes.applies(row.record))
    .map((row) => row.id)
}
