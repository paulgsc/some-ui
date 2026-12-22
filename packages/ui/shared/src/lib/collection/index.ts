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
 * - **groups**: filters picked together, one chip from each group, where a
 *   record has at most one value in a group (where it is, what it's about)
 *   and the chips are the values the records have;
 * - **edges**: the pages one record opens (`open`), belongs to (`up`) and is
 *   related to (`across`), as `../edges` declares them;
 * - **acts**: what applies to many at once, `ManyAct`, never a discard
 *   (below).
 *
 * The host gives what only it has at render: each act's run (one per key, so
 * none is left out), a record's preview and its own single-record acts, how
 * a page opens, and, for a list home pages and searches, its reads
 * (`../../components/ui/collection`).
 *
 * **One list holds records of several shapes** (home's takes beside this
 * phone's) as one union under one kind (C2691), and a member of it that is
 * no record says so: its `role`.
 *
 * **A many-ready act never discards** (CLAUDE.md, "Never lose the record"):
 * what it `does` is one of `MANY_DOES`, which holds no delete. A delete goes
 * through the host's own delete path, which asks and leaves a receipt: the
 * declaration's `deletes`, which only opens that path on the selection.
 *
 * Pure: TanStack Table's core (`@tanstack/table-core`, C2641) sorts, filters,
 * counts and selects the rows from the declaration and the view; `planAct` says
 * what an act would do to a selection; `./runtime` runs it; every word of
 * the collection's own is `./words`'.
 */
import type { ColumnDef, Row } from "@tanstack/table-core"
import {
  columnFacetingFeature,
  columnFilteringFeature,
  constructTable,
  createFacetedRowModel,
  createFacetedUniqueValues,
  createFilteredRowModel,
  createSortedRowModel,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
} from "@tanstack/table-core"
import { storeReactivityBindings } from "@tanstack/table-core/store-reactivity-bindings"

import type { DotMeaning } from "../dot-meaning"

/**
 * What a many-ready act does to each record: none discards it. Each moves the
 * record, changes a mark on it (aside, archived, back, home, a flag cleared)
 * or puts a copy of it here, and the record, its words and its history stay:
 * none is a delete.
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
  // Puts a copy of home's record on this phone; home's stays, as LeetType's
  // session files do.
  "keepHere",
] as const
export type ManyDoes = (typeof MANY_DOES)[number]

/** A field an order reads, and its direction. */
type OrderField<R> = {
  /** A record with no value, or a time that can't be read (`NaN`), comes last. */
  readonly by: (record: R) => number | string | null
  /** Largest or latest first. */
  readonly desc: boolean
}

/** One order a kind offers: its chip, and the field it reads. */
export type Order<R> = OrderField<R> & {
  readonly label: string
  /** What orders the records whose first field is the same. */
  readonly then?: OrderField<R>
}

/** One filter a kind offers: its chip, and which records it keeps. */
export type Filter<R> = {
  readonly label: string
  readonly keeps: (record: R) => boolean
}

/**
 * One group of filters picked together with the others: a record has at most
 * one value in it, each value the records have is a chip, and a tap on the
 * chip picked lets it go. Each chip counts the records it would show under
 * what the other groups pick.
 */
type FilterGroup<R, T> = {
  /** The record's value in this group; null for none. */
  readonly of: (record: R) => T | null
  /** What tells two values apart. */
  readonly key: (value: T) => string
  readonly label: (value: T) => string
  readonly dot?: (value: T) => DotMeaning
  /** The values offered, in order; absent, those the records have, first seen first. */
  readonly inOrder?: ReadonlyArray<T>
  /**
   * With nothing picked in this group, whether records of this value show
   * under the rest, in a section of their own headed by its label.
   */
  readonly folds?: (value: T) => boolean
}

/** Each group's value type, by the group's key. */
export type GroupValues = Readonly<Record<string, unknown>>

/** What is picked in each group; none in one shows all of it. */
export type Picks<V extends GroupValues> = {
  readonly [K in keyof V]?: V[K] | null
}

/**
 * How a row stands in the list:
 *
 * - `record`: a record, listed, counted and selectable;
 * - `between`: no record, placed among them by the order (a game's moment
 *   with no take): never counted, filtered, selected or given an edge;
 * - `elsewhere`: a record the host draws itself outside the list (a take in
 *   its recorder): counted on the chips, never listed or selected.
 */
export type RowRole = "record" | "between" | "elsewhere"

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
  V extends GroupValues = Record<never, never>,
> = {
  /** A record's stable id. */
  readonly id: (record: R) => string
  /** A record named, for its checkbox and a screen reader. */
  readonly name: (record: R) => string
  readonly orders: Readonly<Record<O, Order<R>>>
  /** The order it opens in. */
  readonly order: NoInfer<O>
  readonly filters: Readonly<Record<F, Filter<R>>>
  readonly groups?: { readonly [K in keyof V]: FilterGroup<R, V[K]> }
  /** How each row stands; absent, every one is a record. */
  readonly role?: (row: R) => RowRole
  readonly edges: PageEdges<R, P>
  readonly acts: Readonly<Record<A, ManyAct<R>>>
  readonly deletes?: DeletePath<R>
}

/** Any declared kind, for what reads only a kind's shape. */
// oxlint-disable-next-line typescript/no-explicit-any -- a declared kind of any record; each reader names its own
export type AnyKind<R> = CollectionKind<R, any, any, any, any, any>

/**
 * Declares a kind of `R`, inferring its pages, orders, filters and acts. A
 * kind with groups names its values' types itself, as a `CollectionKind`.
 */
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

/** What the person chose to see: an order, a filter or all, and each group's pick. */
export type View<
  O extends string,
  F extends string,
  V extends GroupValues = Record<never, never>,
> = {
  readonly order: O
  readonly filter: F | null
  readonly picks?: Picks<V>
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
  /** Whether it is a record, or a row placed between records. */
  readonly role: Exclude<RowRole, "elsewhere">
  /** The heading of the section it folds under; null in the list itself. */
  readonly fold: string | null
}

/** One value of a group, as its chip shows it. */
type GroupChip<V extends GroupValues> = {
  /** Its group and value, told apart from every other chip. */
  readonly id: string
  readonly label: string
  readonly dot: DotMeaning | null
  /** How many records it shows under what the other groups pick. */
  readonly count: number
  readonly picked: boolean
  /** What is picked once it is tapped. */
  readonly tapped: Picks<V>
}

export type Shown<
  R,
  F extends string,
  V extends GroupValues = Record<never, never>,
> = {
  readonly rows: ReadonlyArray<ShownRow<R>>
  /** Each group's chips, in the groups' order. */
  readonly chips: ReadonlyArray<GroupChip<V>>
  /** How many records `filter` keeps, under what the groups pick. */
  readonly count: (filter: F) => number
  /** How many records there are under what the groups pick, before any filter. */
  readonly total: number
  /** The records shown that the host draws outside the list (`elsewhere`). */
  readonly elsewhere: ReadonlyArray<R>
  /** How many of the rows shown are selected. */
  readonly selected: number
  /** How many more rows there are past those shown (`atMost`). */
  readonly rest: number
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

/** Whether `record` is one, and any act, or the delete path, applies to it. */
export function selectable<R>(kind: AnyKind<R>, record: R): boolean {
  if (roleOf(kind, record) !== "record") return false
  const acts: ReadonlyArray<ManyAct<R>> = Object.values(kind.acts)
  return (
    acts.some((act) => act.applies(record)) ||
    (kind.deletes?.applies(record) ?? false)
  )
}

/** How `row` stands in the list. */
export const roleOf = <R>(kind: AnyKind<R>, row: R): RowRole =>
  kind.role?.(row) ?? "record"

const FEATURES = tableFeatures({
  coreReactivityFeature: storeReactivityBindings(),
  rowSortingFeature,
  columnFilteringFeature,
  columnFacetingFeature,
  rowSelectionFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  facetedRowModel: createFacetedRowModel(),
  facetedUniqueValues: createFacetedUniqueValues(),
})

type Boxed<R> = { readonly record: R }

const ORDER = "order"
const THEN = "then"
const FILTER = "filter"
const groupColumn = (group: string): string => `group:${group}`

const ascending = (a: number | string, b: number | string): number => {
  if (typeof a === "number" && typeof b === "number") return a - b
  return String(a).localeCompare(String(b))
}

/** A column that sorts by `field`, what has no value last either way. */
const sorting = <R>(
  id: string,
  field: OrderField<R>
): ColumnDef<typeof FEATURES, Boxed<R>> => ({
  id,
  accessorFn: ({ record }: Boxed<R>): number | string | undefined => {
    const value = field.by(record)
    return value === null || Number.isNaN(value) ? undefined : value
  },
  sortFn: (
    a: Row<typeof FEATURES, Boxed<R>>,
    b: Row<typeof FEATURES, Boxed<R>>
  ): number => ascending(a.getValue<number | string>(id), b.getValue(id)),
  sortUndefined: "last",
})

/**
 * One group read over the records: its column's values, the chips it offers
 * and what it folds, with its value's type closed over.
 */
function readGroup<R, V extends GroupValues, K extends keyof V & string>(
  kind: CollectionKind<R, string, string, string, string, V>,
  records: ReadonlyArray<R>,
  picks: Picks<V>,
  name: K,
  group: FilterGroup<R, V[K]>
): {
  readonly name: K
  readonly picked: string | null
  readonly keyOf: (record: R) => string | null
  readonly foldOf: (record: R) => string | null
  readonly chips: (
    count: (key: string) => number
  ) => ReadonlyArray<GroupChip<V>>
} {
  const now = picks[name] ?? null
  const picked = now === null ? null : group.key(now)
  const valueOf = (record: R): V[K] | null =>
    roleOf(kind, record) === "between" ? null : group.of(record)
  return {
    name,
    picked,
    keyOf: (record): string | null => {
      const value = valueOf(record)
      return value === null ? null : group.key(value)
    },
    foldOf: (record): string | null => {
      if (picked !== null || group.folds === undefined) return null
      const value = valueOf(record)
      return value !== null && group.folds(value) ? group.label(value) : null
    },
    chips: (count): ReadonlyArray<GroupChip<V>> => {
      const values = new Map<string, V[K]>()
      // One picked stays, to be let go, though nothing here or offered has it.
      const offered = [...(group.inOrder ?? records.map(valueOf)), now].filter(
        (value) => value !== null
      )
      for (const value of offered) {
        const key = group.key(value)
        if (!values.has(key)) values.set(key, value)
      }
      return [...values].flatMap(([key, value]) => {
        const on = key === picked
        const n = count(key)
        // One that would show nothing isn't offered, unless it is picked.
        if (n === 0 && !on) return []
        return [
          {
            id: `${name}:${key}`,
            label: group.label(value),
            dot: group.dot?.(value) ?? null,
            count: n,
            picked: on,
            tapped: { ...picks, [name]: on ? null : value },
          },
        ]
      })
    },
  }
}

/**
 * The rows `view` shows of `records`, in its order, with what of them is
 * selected: TanStack Table's sorted, filtered, faceted and selected row
 * models over the kind's declared order, filter and groups.
 */
export function shownOf<
  R,
  O extends string,
  F extends string,
  V extends GroupValues = Record<never, never>,
>(
  kind: CollectionKind<R, string, O, F, string, V>,
  records: ReadonlyArray<R>,
  view: View<NoInfer<O>, NoInfer<F>, NoInfer<V>>,
  selected: ReadonlySet<string>,
  /** The most rows shown, the first in the order; the rest aren't selected either. */
  atMost = Infinity
): Shown<R, F, V> {
  const order = kind.orders[view.order]
  const filter = view.filter === null ? null : kind.filters[view.filter]
  const picks: Picks<V> = view.picks ?? {}
  const declared = kind.groups
  const groups =
    declared === undefined
      ? []
      : keysOf<keyof V & string>(declared).map((name) =>
          readGroup(kind, records, picks, name, declared[name])
        )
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
      sorting(ORDER, order),
      ...(order.then === undefined ? [] : [sorting(THEN, order.then)]),
      {
        id: FILTER,
        accessorFn: ({ record }: Boxed<R>): boolean =>
          roleOf(kind, record) === "between" || (filter?.keeps(record) ?? true),
        filterFn: (row): boolean => row.getValue<boolean>(FILTER),
      },
      ...groups.map((group) => ({
        id: groupColumn(group.name),
        accessorFn: ({ record }: Boxed<R>): string | null =>
          group.keyOf(record),
        filterFn: (row: Row<typeof FEATURES, Boxed<R>>): boolean =>
          roleOf(kind, row.original.record) === "between" ||
          row.getValue<string | null>(groupColumn(group.name)) === group.picked,
      })),
    ],
    state: {
      sorting: [
        { id: ORDER, desc: order.desc },
        ...(order.then === undefined
          ? []
          : [{ id: THEN, desc: order.then.desc }]),
      ],
      columnFilters: [
        ...(filter === null ? [] : [{ id: FILTER, value: true }]),
        ...groups.flatMap((group) =>
          group.picked === null
            ? []
            : [{ id: groupColumn(group.name), value: group.picked }]
        ),
      ],
      rowSelection: selection,
    },
  })
  const passing = table.getRowModel().rows
  const every = passing.flatMap((row): ReadonlyArray<ShownRow<R>> => {
    const { record } = row.original
    const role = roleOf(kind, record)
    if (role === "elsewhere") return []
    return [
      {
        id: row.id,
        record,
        role,
        selectable: row.getCanSelect(),
        selected: row.getCanSelect() && row.getIsSelected(),
        fold:
          groups.map((group) => group.foldOf(record)).find((f) => f !== null) ??
          null,
      },
    ]
  })
  const rows = every.slice(0, atMost)
  const choosable = rows.filter((row) => row.selectable)
  const chosen = choosable.filter((row) => row.selected).length
  const counted = (
    table.getColumn(FILTER)?.getFacetedRowModel().rows ?? []
  ).flatMap(({ original: { record } }) =>
    roleOf(kind, record) === "between" ? [] : [record]
  )
  return {
    rows,
    chips: groups.flatMap((group) => {
      const counts = table
        .getColumn(groupColumn(group.name))
        ?.getFacetedUniqueValues()
      return group.chips((key) => counts?.get(key) ?? 0)
    }),
    count: (key) =>
      counted.filter((record) => kind.filters[key].keeps(record)).length,
    total: counted.length,
    elsewhere: passing
      .map((row) => row.original.record)
      .filter((record) => roleOf(kind, record) === "elsewhere"),
    selected: chosen,
    rest: every.length - rows.length,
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
