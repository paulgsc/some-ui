/**
 * A figure (EDGES, #3981, #4159; C2779): a number a screen shows, kept as
 * what it was counted from. The owner, 2026-12-22: "if something is a vector,
 * it should remain a vector."
 *
 * A figure is a view of a collection (`../collection`'s `View`: a filter and
 * what is picked in each group) and a measure of what the view keeps. The
 * number (`measured`), what it is made of (`partsOf`) and the list under it
 * all read `inView`, so they can't disagree. A part is the same view with one
 * more pick, so tapping one opens the same page, narrowed; a view goes in a
 * link as its page (`pageOfView`), which `viewOfPage` reads back.
 *
 * A screen draws a `Figure`, never a bare number: what it opens, or none and
 * why (`NoEdge`). `../../components/ui/figure`'s `FigureCard` is its one look.
 *
 * Pure; a kind's measures, parts and words are its declaration's.
 */
import type { CollectionKind, View } from "../collection"
import { keysOf, shownOf } from "../collection"
import type { NoEdge, OpenEdge } from "../edges"

/** A number as a screen shows it, and its way to what it counts. */
export type Figure<P extends string> = {
  readonly value: string
  readonly label: string
  /** A line under its label: how many, since when. */
  readonly line?: string
  /**
   * What it opens, or why nothing, said under it; null where the value says
   * it (a zero counts nothing to open).
   */
  readonly opens: OpenEdge<P> | NoEdge<string | null>
}

/** What a figure adds up over its records, and how the sum is said. */
export type Measure<R> = {
  readonly by: (record: R) => number
  readonly say: (sum: number) => string
}

/**
 * One way a figure comes apart. Every record has a value in it, so its parts
 * add up to the figure. A value is its own key, so a link can say it.
 */
export type PartGroup<R, T extends string> = {
  /** Its chip: "By week". */
  readonly by: string
  readonly of: (record: R) => T
  /** A value is its own key (`ownKey`). */
  readonly key: (value: T) => string
  readonly label: (value: T) => string
  /** Whether a link's words name one of its values. */
  readonly is: (value: string) => value is T
  /** Its parts' order: the largest first, or the last key first (a date). */
  readonly first: "largest" | "last"
}

/** A part's value as its key: they are the same words. */
export const ownKey = (value: string): string => value

/** Each part group's values, by its key. */
export type PartValues = Readonly<Record<string, string>>

/** A kind whose figures come apart: its collection, its parts and its measures. */
export type FigureKind<
  R,
  P extends string,
  O extends string,
  F extends string,
  A extends string,
  V extends PartValues,
  M extends string,
> = {
  readonly kind: CollectionKind<R, P, O, F, A, V>
  readonly parts: { readonly [K in keyof V]: PartGroup<R, V[K]> }
  readonly measures: Readonly<Record<M, Measure<R>>>
}

/** Declares how `kind`'s figures come apart and what they add up. */
export function declareFigures<
  R,
  P extends string,
  O extends string,
  F extends string,
  A extends string,
  V extends PartValues,
  M extends string,
>(
  kind: Omit<CollectionKind<R, P, O, F, A, V>, "groups">,
  {
    parts,
    measures,
  }: Pick<FigureKind<R, P, O, F, A, V, M>, "parts" | "measures">
): FigureKind<R, P, O, F, A, V, M> {
  return { kind: { ...kind, groups: parts }, parts, measures }
}

/** Any figures of a record, for what reads only their shape. */
type OfRecord<R, F extends string, V extends PartValues> = FigureKind<
  R,
  // oxlint-disable-next-line typescript/no-explicit-any -- its pages, orders, acts and measures aren't read here
  any,
  // oxlint-disable-next-line typescript/no-explicit-any -- as above
  any,
  F,
  // oxlint-disable-next-line typescript/no-explicit-any -- as above
  any,
  V,
  // oxlint-disable-next-line typescript/no-explicit-any -- as above
  any
>

/** A view without its order, which no figure depends on. */
export type Narrowing<F extends string, V extends PartValues> = Omit<
  View<string, F, V>,
  "order"
>

const NONE: ReadonlySet<string> = new Set()

/** The records `view` keeps: what its figure counts, and the list under it. */
export const inView = <R, F extends string, V extends PartValues>(
  { kind }: OfRecord<R, F, V>,
  records: ReadonlyArray<R>,
  view: Narrowing<F, V>
): ReadonlyArray<R> =>
  shownOf(kind, records, { ...view, order: kind.order }, NONE).rows.map(
    (row) => row.record
  )

/** What `records` add up to by `measure`. */
export const measured = <R>(
  measure: Measure<R>,
  records: ReadonlyArray<R>
): number => records.reduce((sum, record) => sum + measure.by(record), 0)

/** One part of a figure: its records, and the view that keeps just them. */
export type Part<R, F extends string, V extends PartValues> = {
  readonly key: string
  readonly label: string
  readonly records: ReadonlyArray<R>
  readonly amount: number
  /** Of the largest part, from 0 to 1: its bar's length. */
  readonly share: number
  readonly view: Narrowing<F, V>
}

/** `records`, those `view` keeps, taken apart by `group`. */
export function partsOf<R, F extends string, V extends PartValues>(
  figures: OfRecord<R, F, V>,
  records: ReadonlyArray<R>,
  view: Narrowing<F, V>,
  group: keyof V & string,
  measure: Measure<R>
): ReadonlyArray<Part<R, F, V>> {
  const { of, label, first } = figures.parts[group]
  const held = new Map<V[keyof V & string], Array<R>>()
  for (const record of records) {
    const value = of(record)
    const same = held.get(value)
    if (same === undefined) held.set(value, [record])
    else same.push(record)
  }
  const parts = [...held].map(([value, its]) => {
    const picks: { [name in keyof V]?: V[name] | null } = Object.assign(
      {},
      view.picks
    )
    picks[group] = value
    return {
      key: value,
      label: label(value),
      records: its,
      amount: measured(measure, its),
      view: { ...view, picks },
    }
  })
  const most = Math.max(...parts.map((part) => part.amount), 1)
  return parts
    .sort((a, b) =>
      first === "last"
        ? b.key.localeCompare(a.key)
        : b.amount - a.amount || a.label.localeCompare(b.label)
    )
    .map((part) => ({ ...part, share: part.amount / most }))
}

/** The groups `records` still come apart by: not picked, and of more than one value. */
export const apartBy = <R, F extends string, V extends PartValues>(
  figures: OfRecord<R, F, V>,
  records: ReadonlyArray<R>,
  view: Narrowing<F, V>
): ReadonlyArray<keyof V & string> =>
  keysOf<keyof V & string>(figures.parts).filter((name) => {
    if (view.picks?.[name] != null) return false
    const { of } = figures.parts[name]
    const [head] = records
    return head !== undefined && records.some((r) => of(r) !== of(head))
  })

const SHOW = "show"

/** `view` as a link's words: `show` its filter, and each group's pick by its key. */
export function searchOfView<F extends string, V extends PartValues>({
  filter,
  picks = {},
}: Narrowing<F, V>): Readonly<Record<string, string>> {
  const said: Record<string, string> = {}
  if (filter !== null) said[SHOW] = filter
  for (const [name, value] of Object.entries(picks))
    if (typeof value === "string") said[name] = value
  return said
}

/** The view a link's words name; what they don't name well is left out. */
export function viewOfSearch<R, F extends string, V extends PartValues>(
  { kind, parts }: OfRecord<R, F, V>,
  search: Readonly<Record<string, unknown>>
): Narrowing<F, V> {
  const filter = keysOf<F>(kind.filters).find((name) => name === search[SHOW])
  const picks: { [K in keyof V]?: V[K] } = {}
  for (const name of keysOf<keyof V & string>(parts)) {
    const value = search[name]
    const part = parts[name]
    if (typeof value === "string" && part.is(value)) picks[name] = value
  }
  return { filter: filter ?? null, picks }
}

/** `view` as the page an edge opens. */
export const pageOfView = <F extends string, V extends PartValues>(
  view: Narrowing<F, V>
): string => new URLSearchParams(searchOfView(view)).toString()

/** The view a page names. */
export const viewOfPage = <R, F extends string, V extends PartValues>(
  figures: OfRecord<R, F, V>,
  page: string
): Narrowing<F, V> =>
  viewOfSearch(figures, Object.fromEntries(new URLSearchParams(page)))

/**
 * The kind as the list under a figure draws it: what the page narrowed by,
 * its filters and groups, is the page's to say, so the list offers neither.
 */
export const listOfFigure = <
  R,
  P extends string,
  O extends string,
  A extends string,
>({
  kind,
}: {
  // oxlint-disable-next-line typescript/no-explicit-any -- the filters and groups are what is taken off
  readonly kind: CollectionKind<R, P, O, any, A, any>
}): CollectionKind<R, P, O, never, A> => {
  const { groups: _groups, ...rest } = kind
  return { ...rest, filters: {} }
}
