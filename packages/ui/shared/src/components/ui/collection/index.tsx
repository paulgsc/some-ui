/**
 * A collection (EDGES, #3981): one list of one kind of record, derived from
 * the kind's declaration (`lib/collection`'s `CollectionKind`). Its orders
 * and filters are chips; Select turns each selectable row into a checkbox
 * you tap; each many-ready act and the delete path run on the selection.
 * Every record keeps its edges: its preview, its own acts, the page it opens
 * (a `CardLink`), and what it belongs to and is related to.
 *
 * - **No gestures of its own.** Everything is a tap on a button or a link;
 *   nothing here listens for touch or pointer.
 * - **What was just done is a `Notice`** over the screen: one per act, how
 *   many and what changed (the act's `done`), never a line in the list.
 * - **A wait says so.** While an act runs its controls go gray and
 *   `WaitingNotice` says the wait, with its way out (`lib/collection/runtime`).
 * - **Home is read by the host, on a tap.** A list home pages and searches
 *   hands in `home`: what it was asked for, what its answer came to, and the
 *   taps. Nothing here reads, and nothing is asked by scrolling or a timer.
 *   Show more is the list's end, so a tap on it moves nothing over it but
 *   what the order or a fold places there.
 * - **The words are `COLLECTION_WORDS`** and the kind's own.
 */
import type { ComponentType, JSX, ReactNode } from "react"
import { useEffect, useId, useState, useSyncExternalStore } from "react"
import { BookOpen, Check, LoaderCircle, Pause, Play, X } from "lucide-react"

import type {
  CollectionKind,
  GroupValues,
  ShownRow,
  View,
} from "../../../lib/collection"
import {
  allOrNone,
  deletable,
  keysOf,
  openingView,
  planAct,
  roleOf,
  shownOf,
  toggled,
} from "../../../lib/collection"
import type { ManyRun } from "../../../lib/collection/runtime"
import { createCollectionActs } from "../../../lib/collection/runtime"
import { COLLECTION_WORDS } from "../../../lib/collection/words"
import type { ActEdge, PreviewEdge } from "../../../lib/edges"
import { cn } from "../../../lib/utils"
import { Button } from "../button"
import { CardLink, CardLinkBody } from "../card-link"
import { Chip, CHIP_BAR } from "../chip"
import { Input } from "../input"
import { Notice } from "../notice"
import { WaitingNotice } from "../waiting-notice"

const WORDS = COLLECTION_WORDS

/** The host's link to one of its pages. */
export type PageLink<P extends string> = ComponentType<{
  page: P
  className?: string
  children: ReactNode
}>

/** A kind with pages needs the host's link to them; one without, none. */
type LinkProp<P extends string> = [P] extends [never]
  ? { Link?: undefined }
  : { Link: PageLink<P> }

/** A search of home, as the host's runtime holds it. */
export type HomeSearch = {
  /** The box's name for a reader that can't see it, and its hint. */
  label: string
  hint: string
  /** The words typed so far. */
  draft: string
  /** Whether the list shows a search's answer, so the newest are a tap away. */
  searched: boolean
  /** Why what is typed wasn't asked (too long); null when it can be. */
  refused: string | null
  onType: (text: string) => void
  onSearch: () => void
  onNewest: () => void
}

/**
 * The rest of what home keeps, past the rows here:
 *
 * - `ready`: Show more asks for it;
 * - `reading`: home is being asked, for this or for the list anew, so a tap
 *   does nothing until it answers;
 * - `away`: home didn't answer just then, so asking again may help;
 * - `changed`: the list changed on home since, so only reading it again does.
 */
export type HomeMore = {
  state: "ready" | "reading" | "away" | "changed"
  onMore: () => void
  onReadAgain: () => void
}

/**
 * What a list read from home needs of its host, which owns the reads: the
 * view, since home is asked for the order and some of what is picked, and
 * what the last read came to. The rows here are those read so far.
 */
export type FromHome<
  O extends string,
  F extends string,
  V extends GroupValues,
> = {
  view: View<O, F, V>
  onView: (next: View<O, F, V>) => void
  /** The search box; null while there is nothing to search. */
  search: HomeSearch | null
  /**
   * Over the rows: which of home's records they are and which search ran, or
   * why home's aren't here.
   */
  said: ReactNode
  /** Null once home has nothing more to show. */
  more: HomeMore | null
}

export type CollectionProps<
  R,
  P extends string,
  O extends string,
  F extends string,
  A extends string,
  V extends GroupValues = Record<never, never>,
> = {
  kind: CollectionKind<R, P, O, F, A, V>
  records: ReadonlyArray<R>
  /**
   * A record's words, drawn the host's way, and whether the list is
   * selecting (a line about playing it can go while it is a checkbox).
   * Never interactive: while selecting, the row it sits in is one button. A
   * row between records is this alone, and may be.
   */
  body: (record: R, selecting: boolean) => ReactNode
  /** Its preview here, when it has one now. */
  preview?: (record: R) => PreviewEdge | null
  /** What can be done to this one record, right there. */
  actsOf?: (record: R) => ReadonlyArray<ActEdge>
  /**
   * A part the host draws beside the record outside selection, when it draws
   * an edge its own way (My data's mark of what uses a take, INUSE).
   */
  aside?: (record: R) => ReactNode
  /**
   * A part the host draws under the record, outside its card and outside
   * selection: where a take stands on the conveyor, with its moves.
   */
  under?: (record: R) => ReactNode
  /** What the host draws between the chips and the list: a recorder. */
  lead?: ReactNode
  /** For a list home pages and searches: its reads, which the host owns. */
  home?: FromHome<O, F, V>
  /**
   * The filter it opens under, for a link that names some of a list; read
   * once, as it mounts. Not for a list with `home`, whose host owns the view.
   */
  initialFilter?: F
  /**
   * How many rows it draws at first, and adds on each Show more, for a long
   * list all in hand; every one when absent. Not for a list with `home`.
   */
  atOnce?: number
  /** Each many-ready act's run, by its key, so none is left out. */
  runs: Readonly<Record<A, ManyRun>>
  /** Opens the host's delete path on `ids`, for a kind that declares `deletes`. */
  onDelete?: (ids: ReadonlyArray<string>) => void
  /**
   * Said in place of the list when there is nothing in it; null while that
   * can't be said yet (home hasn't answered), or `home.said` says it.
   */
  empty: string | null
} & LinkProp<P>

const ICON = "size-4"

const PreviewButton = ({ edge }: { edge: PreviewEdge }): JSX.Element => {
  const still = edge.how === "play" ? Play : BookOpen
  const shown = edge.how === "play" ? Pause : X
  const Icon = edge.busy ? LoaderCircle : edge.showing ? shown : still
  return (
    <Button
      variant="outline"
      size="icon"
      // At a tall record's top, beside its first words.
      className="size-11 shrink-0 self-start rounded-full"
      aria-label={edge.label}
      aria-pressed={edge.showing}
      aria-busy={edge.busy}
      onClick={edge.toggle}
    >
      <Icon className={cn(ICON, edge.busy && "animate-spin")} aria-hidden />
    </Button>
  )
}

const ActButton = ({ edge }: { edge: ActEdge }): JSX.Element => (
  <Button
    variant={edge.danger === true ? "ghost" : "outline"}
    size="sm"
    className={cn(
      "min-h-11 shrink-0",
      edge.danger === true && "text-destructive"
    )}
    aria-label={edge.named}
    onClick={edge.run}
  >
    {edge.label}
  </Button>
)

/** The row's checkbox while selecting: the whole row, tapped. */
const SelectRow = ({
  name,
  selected,
  onToggle,
  children,
}: {
  name: string
  selected: boolean
  onToggle: () => void
  children: ReactNode
}): JSX.Element => {
  const said = useId()
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      aria-label={WORDS.selectName(name)}
      aria-describedby={said}
      onClick={onToggle}
      className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left"
    >
      <span
        className={cn(
          "flex size-11 shrink-0 items-center justify-center self-start rounded-full border",
          selected && "bg-foreground text-background"
        )}
        aria-hidden
      >
        {selected ? <Check className={ICON} /> : null}
      </span>
      <span id={said} className="min-w-0 flex-1">
        {children}
      </span>
    </button>
  )
}

/** Shown over the rows: the search of home. */
const SearchBox = ({ search }: { search: HomeSearch }): JSX.Element => (
  <form
    role="search"
    className="flex flex-col gap-2"
    onSubmit={(event) => {
      event.preventDefault()
      search.onSearch()
    }}
  >
    <div className="flex gap-2">
      <Input
        type="search"
        aria-label={search.label}
        placeholder={search.hint}
        value={search.draft}
        onChange={(event) => search.onType(event.target.value)}
      />
      <Button type="submit" variant="outline">
        {WORDS.search}
      </Button>
    </div>
    {search.refused === null ? null : (
      <Notice role="alert" tone="warning">
        {search.refused}
      </Notice>
    )}
    {search.searched ? (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={search.onNewest}
      >
        {WORDS.newest}
      </Button>
    ) : null}
  </form>
)

/** The list's end: Show more, and why it didn't when home didn't answer. */
const ShowMore = ({ more }: { more: HomeMore }): JSX.Element => (
  <>
    {/* Never gray on home's wait: it says it asks, and a tap then does nothing. */}
    <Button
      type="button"
      variant="outline"
      aria-busy={more.state === "reading"}
      onClick={() => {
        if (more.state === "changed") more.onReadAgain()
        else if (more.state !== "reading") more.onMore()
      }}
    >
      {more.state === "reading"
        ? WORDS.moreReading
        : more.state === "changed"
          ? WORDS.readAgain
          : WORDS.more}
    </Button>
    {more.state === "away" ? (
      <Notice tone="warning">{WORDS.moreAway}</Notice>
    ) : null}
    {more.state === "changed" ? (
      <Notice tone="warning">{WORDS.changed}</Notice>
    ) : null}
  </>
)

export const Collection = <
  R,
  P extends string,
  O extends string,
  F extends string,
  A extends string,
  V extends GroupValues = Record<never, never>,
>(
  props: CollectionProps<R, P, O, F, A, V>
): JSX.Element => {
  const { kind, records, body, preview, actsOf, aside, under } = props
  const { home, runs, onDelete, Link, initialFilter, atOnce } = props
  const [ownView, setOwnView] = useState<View<O, F, V>>(() => ({
    ...openingView(kind),
    filter: initialFilter ?? null,
  }))
  const view = home?.view ?? ownView
  const [turns, setTurns] = useState(1)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  // One act runtime per mount.
  const [acts] = useState(createCollectionActs)
  const ran = useSyncExternalStore(acts.subscribe, acts.getSnapshot)
  const running = ran.kind === "running"

  // One that left the list leaves the selection, so it isn't selected again
  // should it come back.
  const ids = new Set(records.map((record) => kind.id(record)))
  if ([...selected].some((id) => !ids.has(id))) {
    setSelected(new Set([...selected].filter((id) => ids.has(id))))
  }

  const shown = shownOf(
    kind,
    records,
    view,
    selecting ? selected : new Set(),
    atOnce === undefined ? undefined : atOnce * turns
  )
  const orders = keysOf(kind.orders)
  // A filter that keeps nothing isn't offered, unless it is picked.
  const filters = keysOf(kind.filters).filter(
    (filter) => view.filter === filter || shown.count(filter) > 0
  )
  const choosable = shown.rows.filter((row) => row.selectable).length
  const toDelete = onDelete === undefined ? [] : deletable(kind, shown)

  // A preview's control is on its row. Whatever took a row of these off the
  // screen (an order, Show more's end, rows read since, the row now a
  // checkbox), one still showing closes where its host gave a way to
  // (`close`). A record no longer in `records` is the host's to end.
  const drawn = new Set(
    shown.rows
      .filter((row) => !(selecting && row.selectable))
      .map((row) => row.id)
  )
  const unseen =
    preview === undefined
      ? null
      : (records
          .filter(
            (record) =>
              !drawn.has(kind.id(record)) && roleOf(kind, record) === "record"
          )
          .map(preview)
          .find((edge) => edge?.showing === true) ?? null)
  useEffect(() => {
    // oxlint-disable-next-line react-you-might-not-need-an-effect/no-pass-live-state-to-parent -- no state goes up: the host's own preview, still showing with its control off the screen, is closed; rows read since take it off with no tap to do it in
    unseen?.close?.()
  }, [unseen])

  const stopSelecting = (): void => {
    setSelecting(false)
    setSelected(new Set())
  }
  const runAct = (act: A): void => {
    const plan = planAct(kind, act, shown)
    if (plan.kind === "none") return
    if (acts.run(kind.acts[act], plan.ids, runs[act])) stopSelecting()
  }
  const pick = (next: View<O, F, V>): void => {
    // A new filter starts the selection again; a new order keeps it.
    if (next.filter !== view.filter || next.picks !== view.picks) {
      setSelected(new Set())
    }
    if (home === undefined) setOwnView(next)
    else home.onView(next)
  }

  const opens = (record: R): P | null =>
    roleOf(kind, record) === "between"
      ? null
      : (kind.edges.open?.(record) ?? null)
  const openable = Link !== undefined && records.some((r) => opens(r) !== null)

  const rowOf = (row: ShownRow<R>): JSX.Element => {
    const { record } = row
    if (row.role === "between") {
      return (
        <li key={row.id} className="px-3 py-2">
          {body(record, false)}
        </li>
      )
    }
    const page = opens(record)
    const ups = [
      ...(kind.edges.up?.(record) ?? []),
      ...(kind.edges.across?.(record) ?? []),
    ]
    // While selecting, a row that can be selected is its checkbox;
    // every other row keeps its edges, as it was.
    if (selecting && row.selectable) {
      return (
        <li key={row.id} className="flex items-center gap-3 px-3 py-2">
          <SelectRow
            name={kind.name(record)}
            selected={row.selected}
            onToggle={() => setSelected((now) => toggled(now, row.id))}
          >
            {body(record, true)}
          </SelectRow>
          {/* Beside the checkbox, never in it: the aside may be a control. */}
          {aside?.(record)}
        </li>
      )
    }
    const look = preview?.(record) ?? null
    const owned = actsOf?.(record) ?? []
    // The words start past a preview, or the room one keeps.
    const beside = look !== null || (!openable && preview !== undefined)
    return (
      <li key={row.id} className="space-y-1 px-3 py-2">
        {/* The acts wrap under the words when they don't fit beside them. */}
        <div className="flex min-h-12 flex-wrap items-center gap-3">
          {look !== null ? (
            <PreviewButton edge={look} />
          ) : beside ? (
            <span className="size-11 shrink-0" aria-hidden />
          ) : null}
          {page !== null && Link !== undefined ? (
            <CardLink
              asChild
              className="min-h-12 min-w-0 flex-1 basis-52 px-4 py-2"
            >
              <Link page={page}>
                <CardLinkBody className="gap-0">
                  {body(record, false)}
                </CardLinkBody>
              </Link>
            </CardLink>
          ) : (
            <span className="min-w-0 flex-1 basis-40">
              {body(record, false)}
            </span>
          )}
          {aside?.(record)}
          {owned.length === 0 ? null : (
            <div className="ml-auto flex max-w-full flex-wrap justify-end gap-2">
              {owned.map((edge, i) => (
                <ActButton key={`${String(i)}:${edge.label}`} edge={edge} />
              ))}
            </div>
          )}
        </div>
        {ups.length === 0 || Link === undefined ? null : (
          <div
            className={cn("flex flex-wrap gap-x-3 text-xs", beside && "pl-14")}
          >
            {ups.map((up) => (
              <Link
                key={`${up.page}:${up.label}`}
                page={up.page}
                className="text-muted-foreground inline-flex min-h-11 min-w-11 items-center underline"
              >
                {up.label}
              </Link>
            ))}
          </div>
        )}
        {under?.(record)}
      </li>
    )
  }
  const listOf = (rows: ReadonlyArray<ShownRow<R>>): JSX.Element => (
    <ul
      className={
        openable ? "flex flex-col gap-2" : "bg-card divide-y rounded-xl border"
      }
    >
      {rows.map(rowOf)}
    </ul>
  )
  const live = shown.rows.filter((row) => row.fold === null)
  const folds = [...new Set(shown.rows.flatMap((row) => row.fold ?? []))]
  /** Why no record is listed, and what shows the rest; null when one is. */
  const none =
    shown.elsewhere.length > 0 || shown.rows.some((r) => r.role === "record")
      ? null
      : view.filter !== null && shown.total > 0
        ? WORDS.noneMatch
        : shown.chips.some((chip) => chip.picked)
          ? WORDS.noneUnder
          : props.empty
  // A lone chip that every record shown has would filter nothing.
  const showing =
    shown.elsewhere.length +
    shown.rows.filter((row) => row.role === "record").length
  const grouped =
    shown.chips.length > 1 ||
    shown.chips.some((chip) => chip.picked || chip.count < showing)
  // Home's next answer may bring chips, or a search take them: in a list read
  // from home their row keeps its place, so what is under it holds still (HS1).
  const chipRow = grouped || (home !== undefined && kind.groups !== undefined)

  return (
    <div className="space-y-3">
      <WaitingNotice
        waiting={ran.kind === "running" ? ran.waiting : null}
        letGoLabel={
          ran.kind === "running" && !ran.stopping ? WORDS.stop : WORDS.letGo
        }
      />
      {ran.kind === "ended" ? (
        <Notice
          key={ran.seq}
          tone={ran.went === "failed" ? "warning" : "neutral"}
          role={ran.went === "failed" ? "alert" : "status"}
          onDismiss={acts.dismiss}
        >
          {ran.said}
        </Notice>
      ) : null}
      {/* With nothing to order, no order bar, unless home is asked in it. */}
      {orders.length > 1 && (records.length > 0 || home !== undefined) ? (
        <div
          // One bar sticks to the top: the chips' under it, where there is one.
          className={cn(CHIP_BAR, (filters.length > 0 || chipRow) && "static")}
          role="group"
          aria-label={WORDS.orders}
        >
          {orders.map((order) => (
            <Chip
              key={order}
              picked={view.order === order}
              onTap={() => pick({ ...view, order })}
            >
              {kind.orders[order].label}
            </Chip>
          ))}
        </div>
      ) : null}
      {filters.length > 0 ? (
        <div className={CHIP_BAR} role="group" aria-label={WORDS.filters}>
          <Chip
            picked={view.filter === null}
            count={shown.total}
            onTap={() => pick({ ...view, filter: null })}
          >
            {WORDS.all}
          </Chip>
          {filters.map((filter) => (
            <Chip
              key={filter}
              picked={view.filter === filter}
              count={shown.count(filter)}
              onTap={() => pick({ ...view, filter })}
            >
              {kind.filters[filter].label}
            </Chip>
          ))}
        </div>
      ) : null}
      {grouped ? (
        <div className={CHIP_BAR} role="group" aria-label={WORDS.groups}>
          {shown.chips.map((chip) => (
            <Chip
              key={chip.id}
              picked={chip.picked}
              count={chip.count}
              dot={chip.dot}
              onTap={() => pick({ ...view, picks: chip.tapped })}
            >
              {chip.label}
            </Chip>
          ))}
        </div>
      ) : chipRow ? (
        <div className="h-11" aria-hidden />
      ) : null}
      {props.lead}
      {home?.search == null ? null : <SearchBox search={home.search} />}
      {home?.said}
      {selecting ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" onClick={stopSelecting}>
            {WORDS.done}
          </Button>
          <Button
            variant="outline"
            disabled={choosable === 0}
            onClick={() => setSelected(allOrNone(shown))}
          >
            {shown.allSelected
              ? WORDS.selectNone
              : home?.more == null && shown.rest === 0
                ? WORDS.selectAll
                : WORDS.selectAllShown}
          </Button>
          <span className="text-muted-foreground text-sm" aria-live="polite">
            {WORDS.selected(shown.selected)}
          </span>
          {keysOf(kind.acts).map((act) => {
            // An act that applies to nothing here isn't offered.
            if (
              !shown.rows.some(
                (row) => row.selectable && kind.acts[act].applies(row.record)
              )
            )
              return null
            const plan = planAct(kind, act, shown)
            const n = plan.kind === "run" ? plan.ids.length : 0
            return (
              <Button
                key={act}
                variant="outline"
                className="gap-1.5"
                disabled={n === 0 || running}
                onClick={() => runAct(act)}
              >
                {kind.acts[act].label}
                {n === 0 ? null : (
                  <span className="tabular-nums opacity-75">{n}</span>
                )}
              </Button>
            )
          })}
          {kind.deletes === undefined || onDelete === undefined ? null : (
            <Button
              variant="outline"
              className="text-destructive"
              disabled={toDelete.length === 0 || running}
              onClick={() => onDelete(toDelete)}
            >
              {kind.deletes.label(toDelete.length)}
            </Button>
          )}
        </div>
      ) : choosable > 1 ? (
        <div className="flex gap-2.5">
          <Button variant="outline" onClick={() => setSelecting(true)}>
            {WORDS.select}
          </Button>
        </div>
      ) : null}
      {/* Over what stands between records, which may be all there is. */}
      {props.empty === null || none === null ? null : (
        <p className="text-muted-foreground text-sm">{none}</p>
      )}
      {shown.rows.length > 0 ? (
        <>
          {live.length === 0 ? null : listOf(live)}
          {folds.map((fold) => {
            const folded = shown.rows.filter((row) => row.fold === fold)
            return (
              <section key={fold} className="flex flex-col gap-2">
                <h2 className="text-muted-foreground flex justify-between text-xs font-bold tracking-wide uppercase">
                  <span>{fold}</span>
                  <span>{folded.length}</span>
                </h2>
                {listOf(folded)}
              </section>
            )
          })}
        </>
      ) : null}
      {home?.more == null ? null : <ShowMore more={home.more} />}
      {shown.rest === 0 ? null : (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full"
          onClick={() => setTurns((now) => now + 1)}
        >
          {WORDS.more}
        </Button>
      )}
    </div>
  )
}
