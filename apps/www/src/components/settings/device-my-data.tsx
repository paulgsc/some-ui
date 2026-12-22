/**
 * My data (MY-DATA MD2, #2476): what you keep, where, how much and how it
 * grows, read only, as the prototype agreed (boards 2, 3 and 8 of
 * https://claude.ai/artifact/5BvL59CmrjzxQ2JbUj15PN). Three figures, three
 * charts (`./device-my-data-charts`), each kind of recording with how many
 * and since when, a kind's list, newest first, and what is kept for good, with how many home keeps of
 * each and since when (MD2b, #2519).
 *
 * What it names leads to it (EDGES, #4159): each kind kept for good (C2776)
 * to the page that reads it, or says why none does yet (`lib/my-data`'s
 * `KEPT_WAYS`); a figure to the list that answers it (C2777); a receipt to its
 * kind's list and to what its recording was said for (C2778).
 *
 * Each row of a kind's list says what it is (MD8): when it was recorded, how
 * long it is and the first words home heard, once home heard it, and
 * plays (`lib/my-data/runtime`). Away from home, home's rows aren't listed
 * (home's line says it couldn't be reached). A Play whose audio didn't come
 * is said in a `Notice` over the list (HS1).
 *
 * Deleting (MD3, #2477) is offered on a kind's list only for a recording
 * home marks deletable (`lib/my-data`'s `offersDelete`): "Delete…" on its
 * row, or Select and "Delete n…", opens the sheet
 * (`./device-my-data-delete`), which asks once. The Deleted page lists the
 * receipts.
 *
 * `MyDataOverview` and `MyDataKind` draw a snapshot; `DeviceMyData` and
 * `DeviceMyDataKind` read it from the runtime (`lib/my-data`), which a drag
 * down reads again (`lib/pull-refresh`'s refreshers, PULL1). Every word is
 * `lib/my-data/words`'s. Phone build only (`device-*`): render each behind
 * an inline `import.meta.env.VITE_DEVICE_BACKEND === "true"`.
 */
import type { JSX, RefObject } from "react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { cn, formatSize } from "@some-ui/core-utils"
import type { ActEdge, PreviewEdge } from "@some-ui/shared"
import {
  Button,
  CardLink,
  CardLinkBody,
  Collection,
  Notice,
} from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { ChevronLeft, Lock } from "lucide-react"

import { hasAudience } from "@/lib/build-profile"
import type {
  DeletableKind,
  KindItem,
  MyDataState,
  Of,
  Overview,
  Receipt,
  ReceiptsState,
} from "@/lib/my-data"
import {
  isKind,
  kindOf,
  offersDelete,
  overviewOf,
  phoneMyData,
  phoneReceipts,
  retryRefused,
} from "@/lib/my-data"
import { recordingsOf, sendsAgain } from "@/lib/my-data/collection"
import { KEPT_WAYS } from "@/lib/my-data/kept-ways"
import type {
  KindLine as KindLineOf,
  KindView,
  PhoneRead,
} from "@/lib/my-data/model"
import { RECEIPT_KIND } from "@/lib/my-data/receipt-kind"
import type { RecordKind, RecordReading } from "@/lib/my-data/record"
import { RECORD_KINDS } from "@/lib/my-data/record"
import {
  CALL_DELETING,
  DELETING,
  heardLine,
  homeLine,
  itemLine,
  itemName,
  itemWent,
  itemWhere,
  KEPT_FOR_GOOD,
  keptLine,
  keptNote,
  KIND_NAMES,
  kindLead,
  kindLine,
  MY_DATA,
  receiptKind,
  receiptParts,
  RECEIPTS,
  receiptsLine,
  refusedBecause,
  unreadLine,
  wentAtClose,
  WORD_SETS,
} from "@/lib/my-data/words"
import { PHONE_ROOM } from "@/lib/phone-room/words"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import type { TakesAbout } from "@/lib/take-about"
import type { AboutSources } from "@/lib/take-about/model"
import { NO_SOURCES, saidFor } from "@/lib/take-about/model"
import type { TakeUses } from "@/lib/take-uses"
import { phoneTakeUses, unreadOf, usesOfTake } from "@/lib/take-uses"
import { ReceiptLink, SaidForLink } from "@/components/said-for-link"
import { UseMark } from "@/components/take-uses"

import { KeptLink } from "./device-kept-link"
import {
  GrowthLine,
  MyDataTables,
  SpaceBars,
  WHERE_FILL,
  WhereBar,
} from "./device-my-data-charts"
import { DeleteSheetView, useDeleting } from "./device-my-data-delete"

/**
 * What the page says of how its reading went (home asked, home silent, a
 * store not opened yet).
 */
const Status = ({ line }: { line: string | null }): JSX.Element | null =>
  line === null ? null : (
    <Notice key={line} dismissible>
      {line}
    </Notice>
  )

/**
 * A figure, leading to the list that answers it: the page's own list of
 * recordings, or what fills this phone.
 */
const Tile = ({
  value,
  label,
  opens,
}: {
  value: string
  label: string
  /** Goes down the page to the recordings, or opens this phone's own page. */
  opens: (() => void) | "phone"
}): JSX.Element => {
  const content = (
    <>
      <span className="block text-lg font-semibold break-words">{value}</span>
      <span className="text-muted-foreground block text-xs">{label}</span>
    </>
  )
  if (!hasAudience("apk"))
    return (
      <div className="bg-card min-w-0 rounded-xl border p-3">{content}</div>
    )
  return (
    <CardLink asChild className="min-w-0">
      {opens === "phone" ? (
        <Link to="/settings/data/phone">
          <CardLinkBody className="gap-0">{content}</CardLinkBody>
        </Link>
      ) : (
        <button type="button" onClick={opens}>
          <CardLinkBody className="gap-0">{content}</CardLinkBody>
        </button>
      )}
    </CardLink>
  )
}

const Section = ({
  at,
  title,
  children,
}: {
  /** Where it is, for what goes down the page to it. */
  at?: RefObject<HTMLElement | null>
  title: string
  children: JSX.Element | ReadonlyArray<JSX.Element | null>
}): JSX.Element => (
  <section
    ref={at}
    tabIndex={at === undefined ? undefined : -1}
    aria-label={at === undefined ? undefined : title}
    className="scroll-mt-20 space-y-2 outline-none"
  >
    <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
      {title}
    </h2>
    {children}
  </section>
)

const ROW = "flex min-h-12 items-center gap-3 px-4 py-2"

/** One kind's row, opening its list where the build carries My data's pages (A3). */
const KindRow = ({ kind }: { kind: KindLineOf }): JSX.Element => {
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium break-words">
          {KIND_NAMES[kind.of]}
        </span>
        <span className="text-muted-foreground block text-xs">
          {kindLine(kind.notes, kind.since, kind.phoneOnly)}
        </span>
      </span>
      <span className="text-muted-foreground text-xs tabular-nums">
        {formatSize(kind.bytes)}
      </span>
    </>
  )
  return hasAudience("apk") ? (
    <CardLink asChild className="min-h-12 px-4 py-2">
      <Link to="/settings/data/$kind" params={{ kind: kind.of }}>
        {content}
      </Link>
    </CardLink>
  ) : (
    <div className={ROW}>{content}</div>
  )
}

/**
 * One kind kept for good: its way to the page that reads it, or, plain, why
 * there is none yet (`KEPT_WAYS`).
 */
const KeptRow = ({
  kind,
  record,
}: {
  kind: RecordKind
  record: RecordReading | undefined
}): JSX.Element => {
  const way = KEPT_WAYS[kind]
  const line = way.kind === "open" ? way.line : way.why
  const content = (
    <>
      <span className="text-sm font-medium break-words">
        {KEPT_FOR_GOOD[kind]}
      </span>
      {record?.kind === "read" ? (
        <span className="text-muted-foreground text-xs">
          {keptLine(record.held[kind])}
        </span>
      ) : null}
      <span className="text-muted-foreground text-xs">{line}</span>
    </>
  )
  return way.kind === "open" && hasAudience("apk") ? (
    <CardLink asChild className="min-h-12 px-4 py-2">
      <KeptLink page={way.page}>
        <CardLinkBody className="gap-0">{content}</CardLinkBody>
      </KeptLink>
    </CardLink>
  ) : (
    <div className="flex flex-col items-start px-4 py-2">{content}</div>
  )
}

/** What is kept for good, with home's count of each once home gave it. */
const KeptForGood = ({
  record,
}: {
  record: RecordReading | undefined
}): JSX.Element => (
  <Section title={MY_DATA.keptTitle}>
    <p className="bg-muted flex items-start gap-2 rounded-xl p-3 text-sm">
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{MY_DATA.kept}</span>
    </p>
    <ul className="flex flex-col gap-2">
      {RECORD_KINDS.map((kind) => (
        <li key={kind}>
          <KeptRow kind={kind} record={record} />
        </li>
      ))}
    </ul>
    <Status line={keptNote(record)} />
  </Section>
)

export const MyDataOverview = ({
  overview,
  record,
  unread = [],
}: {
  overview: Overview
  /** Home's count of the record kept for good, once home answered. */
  record?: RecordReading
  /**
   * The stores whose recordings on this phone aren't counted yet, or null
   * while this phone's recordings are read.
   */
  unread?: PhoneRead["unread"] | null
}): JSX.Element => {
  const [tables, setTables] = useState(false)
  const recordings = useRef<HTMLElement>(null)
  const toRecordings = (): void => {
    recordings.current?.scrollIntoView()
    // A screen reader goes there too.
    recordings.current?.focus({ preventScroll: true })
  }
  return (
    <div className="space-y-5">
      <Status line={homeLine(overview.home)} />
      <Status
        line={unread === null ? MY_DATA.phoneReading : unreadLine(unread)}
      />
      <div className="grid grid-cols-3 gap-2">
        <Tile
          value={
            overview.homeBytes === null
              ? MY_DATA.unknown
              : formatSize(overview.homeBytes)
          }
          label={MY_DATA.tiles.home}
          opens={toRecordings}
        />
        <Tile
          value={formatSize(overview.phoneBytes)}
          label={MY_DATA.tiles.phone}
          opens="phone"
        />
        <Tile
          value={String(overview.recordings)}
          label={MY_DATA.tiles.recordings}
          opens={toRecordings}
        />
      </div>
      {overview.kinds.length === 0 ? null : (
        <SpaceBars kinds={overview.kinds} />
      )}
      {overview.home === "read" ? (
        <GrowthLine growth={overview.growth} />
      ) : null}
      {overview.recordings === 0 ? null : <WhereBar where={overview.where} />}
      {overview.recordings === 0 ? null : (
        <>
          <Button
            variant="link"
            size="sm"
            className="h-auto px-0"
            onClick={() => setTables((shown) => !shown)}
            aria-expanded={tables}
          >
            {tables ? MY_DATA.table.hide : MY_DATA.table.show}
          </Button>
          {tables ? <MyDataTables overview={overview} /> : null}
        </>
      )}
      <Section at={recordings} title={MY_DATA.recordings}>
        {overview.kinds.length === 0 ? (
          <p className="text-muted-foreground text-sm">{MY_DATA.none}</p>
        ) : (
          <ul
            className={
              // Each kind opens its list: a stack of card links (C647).
              hasAudience("apk")
                ? "flex flex-col gap-2"
                : "bg-card divide-y rounded-xl border"
            }
          >
            {overview.kinds.map((kind) => (
              <li key={kind.of}>
                <KindRow kind={kind} />
              </li>
            ))}
          </ul>
        )}
      </Section>
      <KeptForGood record={record} />
      <PageRow
        to="/settings/data/phone"
        title={PHONE_ROOM.row}
        line={PHONE_ROOM.rowLine}
      />
      <PageRow
        to="/settings/data/calls"
        title={CALL_DELETING.row}
        line={CALL_DELETING.rowLine}
      />
      <PageRow
        to="/settings/data/word-sets"
        title={WORD_SETS.row}
        line={WORD_SETS.rowLine}
      />
      <PageRow
        to="/settings/data/deleted"
        title={RECEIPTS.row}
        line={RECEIPTS.rowLine}
      />
    </div>
  )
}

/** A recording's words: what home heard, when, how long, and where it is. */
const RecordingBody = ({
  item,
  selecting,
}: {
  item: KindItem
  /** While it is a checkbox, which says nothing of playing it. */
  selecting: boolean
}): JSX.Element => {
  const heard = heardLine(item.heard, item.where)
  return (
    <>
      {heard === null ? null : (
        <span
          className={cn(
            "line-clamp-2 text-sm break-words",
            item.heard.kind !== "words" && "text-muted-foreground italic"
          )}
        >
          {heard}
        </span>
      )}
      <span
        className={cn(
          "block tabular-nums",
          heard === null ? "text-sm" : "text-muted-foreground text-xs"
        )}
      >
        {itemLine(item.at, item.durationMs)}
      </span>
      {item.wentAt === null ? (
        <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <span
            className={`${WHERE_FILL[item.where]} size-2 shrink-0 rounded-full`}
            aria-hidden
          />
          {itemWhere(item.where, item.bytes)}
        </span>
      ) : (
        <span className="text-muted-foreground block text-xs">
          {itemWent(item.wentAt, item.plays === "here", item.where === "aside")}
        </span>
      )}
      {item.refused?.why == null ? null : (
        <span className="text-muted-foreground block text-xs">
          {refusedBecause(item.refused)}
        </span>
      )}
      {item.plays === "none" && item.wentAt === null && !selecting ? (
        <span className="text-muted-foreground block text-xs">
          {MY_DATA.kind.noPlay}
        </span>
      ) : null}
    </>
  )
}

/** Named, not an inline arrow, for `react/no-unstable-nested-components`. */
function recordingBody(item: KindItem, selecting: boolean): JSX.Element {
  return <RecordingBody item={item} selecting={selecting} />
}

/**
 * The mark of what uses each recording still kept (INUSE), its across edge as
 * Takes draws it. Named, not an inline arrow, for
 * `react/no-unstable-nested-components`.
 */
function usesAside(
  uses: TakeUses | null
): (item: KindItem) => JSX.Element | null {
  return (item: KindItem): JSX.Element | null =>
    item.wentAt === null ? (
      <UseMark
        uses={uses === null ? [] : usesOfTake(uses, item.id)}
        unread={uses === null ? [] : unreadOf(uses, [item.id])}
        what={DELETING.markOf(itemName(item.at))}
      />
    ) : null
}

/**
 * A kind's list (C2642): a collection of its recordings (`lib/my-data`'s
 * `recordingsOf`), each with Play, what uses it, the way to what it was said
 * for where this phone knows it, Try again where home may take it now, and
 * Delete… where home marks it deletable; Select runs Send again or the
 * delete sheet on many.
 */
export const MyDataKind = ({
  view,
  playing,
  fetching = false,
  missed = null,
  onPlay,
  onStop,
  unread,
  onDelete,
  onRetry,
  uses = null,
}: {
  view: KindView
  /** What uses each take, as last read; null before a read lands (INUSE). */
  uses?: TakeUses | null
  playing: string | null
  /** `playing`'s audio is being read, here or from home. */
  fetching?: boolean
  /** The recording whose Play didn't get its audio, until the next Play. */
  missed?: MyDataState["missed"]
  onPlay: (id: string) => void
  onStop: () => void
  /**
   * This kind's store, when its recordings on this phone aren't counted yet;
   * null while this phone's read isn't in, which offers no Studio or
   * soundbite row for deleting.
   */
  unread: PhoneRead["unread"] | null
  /** Opens the delete sheet on `ids`; without it, nothing offers Delete…. */
  onDelete?: (of: DeletableKind, ids: ReadonlyArray<string>) => void
  /** Tries again a recording home didn't take (GWB23). */
  onRetry?: ((ids: ReadonlyArray<string>) => void) | undefined
}): JSX.Element => {
  const { of } = view
  const kind = recordingsOf(of, unread, {
    sends: onRetry !== undefined,
    deletes: onDelete !== undefined,
  })
  const waitsOn =
    onDelete !== undefined && view.items.some((item) => item.deletable)
      ? (unread?.find((store) => store === of) ?? null)
      : null
  const offers = (item: KindItem): boolean =>
    onDelete !== undefined && offersDelete(of, item, unread)
  const preview = (item: KindItem): PreviewEdge | null => {
    if (item.plays === "none") return null
    const name = itemName(item.at)
    const shows = playing === item.id
    return {
      kind: "preview",
      how: "play",
      label: !shows
        ? MY_DATA.kind.play(name)
        : fetching
          ? MY_DATA.kind.fetching(name)
          : MY_DATA.kind.stop(name),
      showing: shows,
      busy: shows && fetching,
      toggle: () => (shows ? onStop() : onPlay(item.id)),
    }
  }
  const actsOf = (item: KindItem): ReadonlyArray<ActEdge> => {
    const name = itemName(item.at)
    return [
      ...(sendsAgain(item) && onRetry !== undefined
        ? [
            {
              kind: "act" as const,
              label: MY_DATA.kind.tryAgain,
              named: MY_DATA.kind.tryAgainName(name),
              run: () => onRetry([item.id]),
            },
          ]
        : []),
      ...(offers(item)
        ? [
            {
              kind: "act" as const,
              label: DELETING.row,
              named: DELETING.rowName(name),
              danger: true,
              run: () => onDelete?.(of, [item.id]),
            },
          ]
        : []),
    ]
  }
  return (
    <div className="space-y-4">
      <Status line={homeLine(view.home)} />
      <Status
        line={
          unread === null
            ? MY_DATA.phoneReading
            : waitsOn === null
              ? unreadLine(unread)
              : DELETING.waitsOn(waitsOn)
        }
      />
      {missed === null ? null : (
        <Notice key={missed} tone="warning" role="alert" dismissible>
          {MY_DATA.kind.missed}
        </Notice>
      )}
      <p className="text-muted-foreground text-sm">
        {kindLead(view.notes, view.bytes, view.since)}
      </p>
      <Collection
        kind={kind}
        Link={SaidForLink}
        records={view.items}
        body={recordingBody}
        preview={preview}
        actsOf={actsOf}
        aside={usesAside(uses)}
        runs={{
          again: (ids): number => {
            onRetry?.(ids)
            return ids.length
          },
        }}
        onDelete={
          onDelete === undefined ? undefined : (ids): void => onDelete(of, ids)
        }
        empty={MY_DATA.kind.empty}
      />
      {view.items.length < view.notes ? (
        <p className="text-muted-foreground text-xs">
          {MY_DATA.kind.newest(view.items.length, view.notes)}
        </p>
      ) : null}
    </div>
  )
}

/** The runtime's snapshot for the page at `of`, read again on mount and on a drag down. */
function useMyData(of: Of | null, note?: string): MyDataState {
  const data = phoneMyData()
  const state = useSyncExternalStore(data.subscribe, data.getSnapshot)
  useEffect(() => {
    data.open(of, note ?? null)
    const drop = screenRefreshers.register({
      what: MY_DATA.pullWhat,
      checkAgain: data.checkAgain,
    })
    return (): void => {
      drop()
      data.stop()
    }
  }, [data, of, note])
  return state
}

export const DeviceMyData = (): JSX.Element => {
  const state = useMyData(null)
  return (
    <MyDataOverview
      // oxlint-disable-next-line react/purity -- the clock read at render on purpose; Oxlint's port counts `new Date()`, which eslint-plugin-react-hooks did not (C2193)
      overview={overviewOf(state.home, state.phone?.notes ?? [], new Date())}
      record={state.home.kind === "read" ? state.home.record : undefined}
      unread={state.phone?.unread ?? null}
    />
  )
}

/** The overview's way into one of My data's own pages. */
const PageRow = ({
  to,
  title,
  line,
}: {
  to:
    | "/settings/data/phone"
    | "/settings/data/calls"
    | "/settings/data/deleted"
    | "/settings/data/word-sets"
  title: string
  line: string
}): JSX.Element | null =>
  hasAudience("apk") ? (
    <CardLink asChild className="min-h-12 px-4 py-2">
      <Link to={to}>
        <CardLinkBody className="gap-0">
          <span className="text-sm font-medium">{title}</span>
          <span className="text-muted-foreground text-xs">{line}</span>
        </CardLinkBody>
      </Link>
    </CardLink>
  ) : null

/** A My data page's heading: its title, and the way back to My data. */
export const MyDataHeading = ({ title }: { title: string }): JSX.Element => (
  <div className="space-y-1">
    {hasAudience("apk") ? (
      <Link
        to="/settings/data"
        className="text-muted-foreground hover:text-foreground -ml-1 inline-flex items-center gap-1 text-sm"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {MY_DATA.kind.back}
      </Link>
    ) : null}
    <h1 className="text-2xl font-semibold tracking-tight break-words">
      {title}
    </h1>
  </div>
)

const KindList = ({
  of,
  note,
  about,
}: {
  of: Of
  note: string | undefined
  about: TakesAbout
}): JSX.Element => {
  const state = useMyData(of, note)
  const data = phoneMyData()
  const { sheet, deleting } = useDeleting()
  const takeUses = phoneTakeUses()
  const uses = useSyncExternalStore(takeUses.subscribe, takeUses.getSnapshot)
  const sources = useSyncExternalStore(about.subscribe, about.getSnapshot)
  const view = kindOf(
    of,
    state.of,
    state.home,
    state.phone?.notes ?? [],
    // oxlint-disable-next-line react/purity -- the clock read at render on purpose; Oxlint's port counts `new Date()`, which eslint-plugin-react-hooks did not (C2193)
    new Date(),
    sources
  )
  const unread =
    state.phone === null
      ? null
      : state.phone.unread.filter((store) => store === of)
  // `?note=` opens the sheet on that recording once, when it offers Delete….
  const opened = useRef<string | null>(null)
  const named = view.items.find((item) => item.id === note)
  const offersNamed = named !== undefined && offersDelete(of, named, unread)
  useEffect(() => {
    if (note === undefined || !offersNamed) return
    if (opened.current === note) return
    opened.current = note
    deleting.ask(of, [note])
  }, [deleting, note, of, offersNamed])
  return (
    <>
      <MyDataKind
        view={view}
        unread={unread}
        playing={state.playing}
        fetching={state.fetching}
        missed={state.missed}
        onPlay={data.play}
        onStop={data.stop}
        onDelete={deleting.ask}
        onRetry={retryRefused}
        uses={uses}
      />
      <DeleteSheetView
        sheet={sheet}
        onConfirm={deleting.confirm}
        onClose={deleting.close}
      />
    </>
  )
}

/**
 * The page of the kind the address names, or says there's no such kind;
 * `note`, from `?note=`, opens the delete sheet on that recording.
 */
export const DeviceMyDataKind = ({
  kind,
  note,
  about,
}: {
  kind: string
  note?: string
  /** What each take was said for, as this phone knows it. */
  about: TakesAbout
}): JSX.Element => {
  const of = isKind(kind) ? kind : null
  return (
    <>
      <MyDataHeading
        title={of === null ? MY_DATA.kind.unknown : KIND_NAMES[of]}
      />
      {of === null ? null : <KindList of={of} note={note} about={about} />}
    </>
  )
}

/** A receipt's words: what it was, when it went, and what went or stayed. */
function receiptBody(receipt: Receipt): JSX.Element {
  const closed = wentAtClose(receipt)
  return (
    <span className="flex flex-col gap-0.5 text-sm">
      <span className="font-medium">
        {RECEIPTS.line(receiptKind(receipt.of), itemName(receipt.recordedAt))}
      </span>
      <span className="text-muted-foreground text-xs">
        {closed
          ? RECEIPTS.closedLine(itemName(receipt.deletedAt))
          : RECEIPTS.deletedLine(itemName(receipt.deletedAt))}
      </span>
      <span className="text-muted-foreground text-xs">
        {RECEIPTS.wentLine(receiptParts(receipt.went))}
      </span>
      {closed ? (
        <span className="text-muted-foreground text-xs">
          {RECEIPTS.stayedLine(receiptParts(receipt.stayed))}
        </span>
      ) : null}
    </span>
  )
}

/**
 * The Deleted page's list: each receipt, newest first, leading to its kind's
 * list and to what its recording was said for, where this phone knows it.
 */
export const MyDataReceipts = ({
  state,
  about = NO_SOURCES,
}: {
  state: ReceiptsState
  /** What each take was said for, as this phone knows it. */
  about?: AboutSources
}): JSX.Element => {
  const { reading } = state
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{RECEIPTS.lead}</p>
      <Status line={receiptsLine(reading.kind)} />
      {reading.kind === "read" ? (
        <Collection
          kind={RECEIPT_KIND}
          Link={ReceiptLink}
          records={reading.receipts.map((receipt) => ({
            ...receipt,
            saidFor: saidFor(receipt.id, about),
          }))}
          body={receiptBody}
          runs={{}}
          empty={RECEIPTS.empty}
        />
      ) : null}
      {reading.kind === "read" && reading.receipts.length < reading.total ? (
        <p className="text-muted-foreground text-xs">
          {MY_DATA.kind.newest(reading.receipts.length, reading.total)}
        </p>
      ) : null}
    </div>
  )
}

/** The Deleted page, read on mount and on a drag down. */
export const DeviceMyDataReceipts = ({
  about,
}: {
  about: TakesAbout
}): JSX.Element => {
  const receipts = phoneReceipts()
  const sources = useSyncExternalStore(about.subscribe, about.getSnapshot)
  const state = useSyncExternalStore(receipts.subscribe, receipts.getSnapshot)
  useEffect(() => {
    receipts.open()
    return screenRefreshers.register({
      what: RECEIPTS.pullWhat,
      checkAgain: receipts.checkAgain,
    })
  }, [receipts])
  return (
    <>
      <MyDataHeading title={RECEIPTS.title} />
      <MyDataReceipts state={state} about={sources} />
    </>
  )
}
