/**
 * My data (MY-DATA MD2, #2476): what you keep, where, how much and how it
 * grows, read only. The overview's figures, each kind by the room it takes,
 * the growth chart (`./device-my-data-charts`), where the recordings are, and
 * what is kept for good, with how many home keeps of each and since when
 * (MD2b, #2519).
 *
 * What it shows opens what it counts (EDGES, #4159; the owner, 2026-12-22:
 * "if something is a vector, it should remain a vector"; C2779): a figure
 * opens the recordings' page narrowed to it, which gives the number again,
 * what it's made of, and the recordings under that; each part opens the same
 * page, narrowed once more. Each kind kept for good (C2776) opens the page
 * that reads it, or says why none does yet (`lib/my-data`'s `KEPT_WAYS`); a
 * receipt opens its kind's page and what its recording was said for (C2778).
 *
 * Each recording says what it is (MD8): when it was recorded, how long it is
 * and the first words home heard, once home heard it, and plays
 * (`lib/my-data/runtime`). Away from home, home's rows aren't listed (home's
 * line says it couldn't be reached), but for the copies on this phone, on a
 * page of those (C2790). A Play whose audio didn't come is said
 * in a `Notice` over the list (HS1).
 *
 * Deleting (MD3, #2477) is offered on a kind's page only for a recording home
 * marks deletable (`lib/my-data`'s `offersDelete`): "Delete…" on its row, or
 * Select and "Delete n…", opens the sheet (`./device-my-data-delete`), which
 * asks once. The Deleted page lists the receipts.
 *
 * `MyDataOverview` and `MyDataRecordings` draw a snapshot; `DeviceMyData` and
 * `DeviceRecordings` read it from the runtime (`lib/my-data`), which a drag
 * down reads again (`lib/pull-refresh`'s refreshers, PULL1). Every word is
 * `lib/my-data/words`'s. Phone build only (`device-*`): render each behind
 * an inline `import.meta.env.VITE_DEVICE_BACKEND === "true"`.
 */
import type { JSX } from "react"
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react"
import { cn, formatSize } from "@some-ui/core-utils"
import type { ActEdge, Figure, PreviewEdge } from "@some-ui/shared"
import {
  apartBy,
  CardLink,
  CardLinkBody,
  Chip,
  CHIP_BAR,
  Collection,
  FigureCard,
  listOfFigure,
  measured,
  Notice,
  pageOfView,
  partsOf,
  Reading,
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
  Page,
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
  WHERE_ORDER,
} from "@/lib/my-data"
import type { RecordingParts, RecordingsView } from "@/lib/my-data/collection"
import {
  NOT_ARRIVED,
  ofCopies,
  recordingsOf,
  recordingsView,
  partRoomOf,
  recordsOf,
  roomOf,
  sendsAgain,
  viewName,
  widerView,
} from "@/lib/my-data/collection"
import { KEPT_WAYS } from "@/lib/my-data/kept-ways"
import type { KindView, PhoneRead } from "@/lib/my-data/model"
import { growthOf, isOnHome } from "@/lib/my-data/model"
import { RECEIPT_KIND } from "@/lib/my-data/receipt-kind"
import type { RecordKind, RecordReading } from "@/lib/my-data/record"
import { RECORD_KINDS } from "@/lib/my-data/record"
import {
  CALL_DELETING,
  DELETING,
  figureLine,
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
  kindLine,
  MY_DATA,
  receiptKind,
  receiptParts,
  RECEIPTS,
  receiptsLine,
  refusedBecause,
  recordingsCount,
  unreadLine,
  wentAtClose,
  weekOf,
  WHERE_WORDS,
  WORD_SETS,
} from "@/lib/my-data/words"
import { PHONE_ROOM } from "@/lib/phone-room/words"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import type { TakesAbout } from "@/lib/take-about"
import type { AboutSources } from "@/lib/take-about/model"
import { NO_SOURCES, saidFor } from "@/lib/take-about/model"
import type { TakeUses } from "@/lib/take-uses"
import { phoneTakeUses, unreadOf, usesOfTake } from "@/lib/take-uses"
import { ReceiptLink } from "@/components/said-for-link"
import { UseMark } from "@/components/take-uses"

import { KeptLink } from "./device-kept-link"
import { GrowthLine, WHERE_FILL } from "./device-my-data-charts"
import { DeleteSheetView, useDeleting } from "./device-my-data-delete"
import {
  EVERY_KIND,
  RecordingsLink,
  RecordingsRoute,
} from "./device-recordings-link"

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

/** A figure of the recordings `view` counts, opening them. */
const figureOf = (
  view: RecordingsView,
  said: Omit<Figure<string>, "opens">,
  /** It counts none, so there is nothing to open. */
  none = false
): Figure<string> => ({
  ...said,
  opens: none
    ? { kind: "none", why: null }
    : { kind: "open", page: pageOfView(view) },
})

/** The link to the recordings, in the build that carries their page (A3). */
const recordingsLink = (): typeof RecordingsLink | undefined =>
  hasAudience("apk") ? RecordingsLink : undefined

const Section = ({
  title,
  children,
}: {
  title: string
  children: JSX.Element | ReadonlyArray<JSX.Element | null>
}): JSX.Element => (
  <section className="space-y-2">
    <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
      {title}
    </h2>
    {children}
  </section>
)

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
  const Link = recordingsLink()
  // Until both sides are in, none counted isn't none.
  const phoneCounting = unread === null || unread.length > 0
  const counting =
    phoneCounting || (overview.home !== "read" && overview.home !== "unpaired")
  const most = Math.max(...overview.kinds.map((kind) => kind.bytes), 1)
  return (
    <div className="space-y-5">
      <Status line={homeLine(overview.home)} />
      <Status
        line={unread === null ? MY_DATA.phoneReading : unreadLine(unread)}
      />
      <div className="grid grid-cols-3 gap-2">
        <FigureCard
          look="tile"
          Link={Link}
          figure={figureOf(
            { filter: "onHome" },
            {
              value:
                overview.homeBytes === null
                  ? MY_DATA.unknown
                  : formatSize(overview.homeBytes),
              label: MY_DATA.tiles.home,
            },
            overview.where.home + overview.where.aside === 0
          )}
        />
        <FigureCard
          look="tile"
          Link={Link}
          figure={figureOf(
            { filter: "notHome" },
            {
              value:
                phoneCounting && overview.phoneBytes === 0
                  ? MY_DATA.unknown
                  : formatSize(overview.phoneBytes),
              label: MY_DATA.tiles.phone,
            },
            overview.phoneBytes === 0
          )}
        />
        <FigureCard
          look="tile"
          Link={Link}
          figure={figureOf(
            { filter: null },
            {
              value:
                counting && overview.recordings === 0
                  ? MY_DATA.unknown
                  : String(overview.recordings),
              label: MY_DATA.tiles.recordings,
            },
            overview.recordings === 0
          )}
        />
      </div>
      <Section title={MY_DATA.recordings}>
        {overview.kinds.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {counting ? null : MY_DATA.none}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {overview.kinds.map((kind) => (
              <li key={kind.of}>
                <FigureCard
                  Link={Link}
                  share={kind.bytes / most}
                  figure={figureOf(
                    { filter: null, picks: { kind: kind.of } },
                    {
                      value: formatSize(kind.bytes),
                      label: KIND_NAMES[kind.of],
                      line: kindLine(kind.notes, kind.since, kind.phoneOnly),
                    }
                  )}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>
      {overview.home === "read" ? (
        <GrowthLine growth={overview.growth} />
      ) : null}
      {overview.recordings === 0 ? null : (
        <Section title={MY_DATA.where.title}>
          <ul className="flex flex-col gap-2">
            {WHERE_ORDER.map((place) => (
              <li key={place}>
                <FigureCard
                  Link={Link}
                  dotClass={WHERE_FILL[place]}
                  figure={figureOf(
                    { filter: null, picks: { place } },
                    {
                      value: (
                        isOnHome(place)
                          ? overview.homeBytes === null
                          : phoneCounting && overview.where[place] === 0
                      )
                        ? MY_DATA.unknown
                        : String(overview.where[place]),
                      label: WHERE_WORDS[place],
                    },
                    overview.where[place] === 0
                  )}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}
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

/** What the growth chart draws, a week a row: a running total, whose recordings the page lists. */
const WeekTotals = ({
  growth,
}: {
  growth: Overview["growth"]
}): JSX.Element | null =>
  growth.length === 0 ? null : (
    <details className="bg-card rounded-2xl border px-4 text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center">
        {MY_DATA.figure.totals}
      </summary>
      <ul className="text-muted-foreground space-y-1 pb-3 text-xs tabular-nums">
        {[...growth].reverse().map(({ week, bytes }) => (
          <li key={week} className="flex justify-between gap-3">
            <span>{MY_DATA.figure.weekOf(weekOf(week))}</span>
            <span>{formatSize(bytes)}</span>
          </li>
        ))}
      </ul>
    </details>
  )

/** What the growth chart counts. */
const ALL_ON_HOME: RecordingsView = { filter: "onHome" }

/** A figure's parts, each opening the same page narrowed to it. */
const MadeOf = ({
  figures,
  records,
  view,
  by,
  onBy,
  phoneRead,
  homeRead,
}: {
  figures: ReturnType<typeof recordingsOf>
  records: ReadonlyArray<KindItem>
  view: RecordingsView
  by: keyof RecordingParts | undefined
  onBy: (by: keyof RecordingParts) => void
  /** Every store on this phone has said what it holds. */
  phoneRead: boolean
  /** Home has said when each of them reached it, and which it set aside. */
  homeRead: boolean
}): JSX.Element | null => {
  // With a store not read yet, one of its copies would read as not here;
  // and a copy home hasn't listed doesn't say when it reached home, or
  // whether it was set aside there.
  const groups = apartBy(figures, records, view).filter(
    (name) =>
      (phoneRead || name !== "copy") &&
      (homeRead || (name !== "arrived" && name !== "place"))
  )
  const group = groups.find((name) => name === by) ?? groups.at(0)
  if (group === undefined) return null
  const room = partRoomOf(figures, view, group)
  return (
    <Section title={MY_DATA.figure.madeOf}>
      {groups.length < 2 ? null : (
        <div
          className={cn(CHIP_BAR, "static")}
          role="group"
          aria-label={MY_DATA.figure.madeOf}
        >
          {groups.map((name) => (
            <Chip
              key={name}
              picked={name === group}
              className="h-11 px-4"
              onTap={() => onBy(name)}
            >
              {figures.parts[name].by}
            </Chip>
          ))}
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {partsOf(figures, records, view, group, room).map((part) => (
          <li key={part.key}>
            <FigureCard
              Link={recordingsLink()}
              share={part.share}
              figure={figureOf(part.view, {
                value: room.say(part.amount),
                label: part.label,
                line: recordingsCount(part.records.length),
              })}
            />
          </li>
        ))}
      </ul>
    </Section>
  )
}

/** How many recordings a page draws at first, and on each Show more. */
const AT_ONCE = 30

/** The views this phone counts alone, so home's list adds none. */
const phoneAlone = (view: RecordingsView): boolean =>
  ofCopies(view) ||
  view.filter === "notHome" ||
  (view.picks?.place != null && !isOnHome(view.picks.place))

/** The views whose recordings are all home's, which this phone can't count alone. */
const homesAlone = (view: RecordingsView): boolean => {
  const { filter, picks } = view
  return (
    !ofCopies(view) &&
    (filter === "onHome" ||
      picks?.copy === "away" ||
      (picks?.place != null && isOnHome(picks.place)) ||
      (picks?.arrived != null && picks.arrived !== NOT_ARRIVED))
  )
}

/**
 * The recordings a figure counts (C2779): the number, what it's made of, and
 * the recordings under that, a collection (`lib/my-data`'s `recordingsOf`,
 * C2642), each with Play, what uses it, the way to what it was said for where
 * this phone knows it, Try again where home may take it now, and, on a kind's
 * page, Delete… where home marks it deletable; Select runs Send again or the
 * delete sheet on many.
 */
export const MyDataRecordings = ({
  view,
  shows = { filter: null },
  by,
  onBy,
  reading = false,
  growth = [],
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
  /** Which of the recordings the page's figure counts. */
  shows?: RecordingsView
  /** What it is taken apart by; the first it can be when absent. */
  by?: keyof RecordingParts | undefined
  onBy: (by: keyof RecordingParts) => void
  /** Home's room by the end of each week, as the growth chart draws it. */
  growth?: Overview["growth"]
  /** Home's whole list is being read. */
  reading?: boolean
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
   * The stores whose recordings on this phone aren't counted yet; null while
   * this phone's read isn't in, which offers no Studio or soundbite row for
   * deleting.
   */
  unread: PhoneRead["unread"] | null
  /** Opens the delete sheet on `ids`; without it, nothing offers Delete…. */
  onDelete?: (of: DeletableKind, ids: ReadonlyArray<string>) => void
  /** Tries again a recording home didn't take (GWB23). */
  onRetry?: ((ids: ReadonlyArray<string>) => void) | undefined
}): JSX.Element => {
  const { of } = view
  const figures = recordingsOf(unread, {
    sends: onRetry !== undefined,
    deletes: onDelete !== undefined,
    ofOne: of !== null,
  })
  const records = recordsOf(figures, view, shows)
  const room = roomOf(figures, shows)
  // What is counted is in hand: this phone's, and home's where any is its.
  // With home's side not known, this phone's are still counted, and said to
  // be only that, but where the page is of what home holds.
  const away = view.home !== "read" && view.home !== "reading"
  const alone = away && !phoneAlone(shows) && !homesAlone(shows)
  const inHand = unread !== null && (view.whole || phoneAlone(shows) || alone)
  // None counted isn't none while a store here, which may hold some of what
  // is counted, waits to be read.
  const waits =
    unread !== null &&
    unread.length > 0 &&
    records.length === 0 &&
    !homesAlone(shows)
  const whole = inHand && !waits
  // Home's newest show at once; with none in hand, the list waits.
  const hidden = !whole && reading && records.length === 0
  // What plays has its Stop on its row: once this page's list hasn't it, it
  // stops. One the list has but doesn't draw is the collection's to close.
  const lost =
    playing !== null && !records.some((record) => record.id === playing)
  useEffect(() => {
    if (lost) onStop()
  }, [lost, onStop])
  /** Why nothing is added up, once nothing more is being read. */
  const partly =
    unread === null || inHand
      ? null
      : view.home === "read"
        ? MY_DATA.figure.partly(view.items.length, view.notes)
        : MY_DATA.figure.notCounted
  const since = records.at(-1)?.at ?? null
  const waitsOn =
    onDelete !== undefined && view.items.some((item) => item.deletable)
      ? (unread?.find((store) => store === of) ?? null)
      : null
  const offers = (item: KindItem): boolean =>
    onDelete !== undefined && offersDelete(item.of, item, unread)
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
      close: onStop,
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
              run: () => onDelete?.(item.of, [item.id]),
            },
          ]
        : []),
    ]
  }
  return (
    <div className="space-y-4">
      <Status
        line={homeLine(
          view.home,
          ofCopies(shows) ? "what's on this phone" : undefined
        )}
      />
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
      {whole ? (
        <>
          <div>
            <p className="text-4xl font-semibold tabular-nums">
              {room.say(measured(room, records))}
            </p>
            <p className="text-muted-foreground text-sm">
              {figureLine(records.length, since)}
            </p>
            {alone ? (
              <p className="text-muted-foreground text-sm">
                {MY_DATA.figure.phoneOnly}
              </p>
            ) : null}
          </div>
          <MadeOf
            figures={figures}
            records={records}
            view={shows}
            by={by}
            onBy={onBy}
            phoneRead={unread.length === 0}
            homeRead={!ofCopies(shows) || view.copies.length === 0}
          />
        </>
      ) : reading ? (
        <Reading>{MY_DATA.figure.reading}</Reading>
      ) : (
        partly !== null && (
          <p className="text-muted-foreground text-sm">{partly}</p>
        )
      )}
      {/* Home's own counts, in hand whatever of its list is. */}
      {pageOfView(shows) === pageOfView(ALL_ON_HOME) ? (
        <WeekTotals growth={growth} />
      ) : null}
      {hidden ? null : (
        <Section title={MY_DATA.figure.list}>
          <Collection
            // Another view's list starts again at its first rows.
            key={pageOfView(shows)}
            kind={listOfFigure(figures)}
            Link={ReceiptLink}
            records={records}
            body={recordingBody}
            preview={preview}
            actsOf={actsOf}
            aside={usesAside(uses)}
            atOnce={AT_ONCE}
            runs={{
              again: (ids): number => {
                onRetry?.(ids)
                return ids.length
              },
            }}
            onDelete={
              onDelete === undefined || of === null
                ? undefined
                : (ids): void => onDelete(of, ids)
            }
            // Of part of a list, it can't be said that there are none.
            empty={whole && !alone ? MY_DATA.kind.empty : null}
          />
        </Section>
      )}
    </div>
  )
}

const OVERVIEW: Page = { at: "overview" }

/** The runtime's snapshot for `page`, the same one each render, read again on mount and on a drag down. */
function useMyData(page: Page, note?: string): MyDataState {
  const data = phoneMyData()
  const state = useSyncExternalStore(data.subscribe, data.getSnapshot)
  useEffect(() => {
    data.open(page, note ?? null)
    const drop = screenRefreshers.register({
      what: MY_DATA.pullWhat,
      checkAgain: data.checkAgain,
    })
    return (): void => {
      drop()
      data.leave()
    }
  }, [data, page, note])
  return state
}

export const DeviceMyData = (): JSX.Element => {
  const state = useMyData(OVERVIEW)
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

/** A My data page's heading: its title, and the way back, to My data itself unless the page names a nearer one. */
export const MyDataHeading = ({
  title,
  up = null,
}: {
  title: string
  up?: ReturnType<typeof widerView>
}): JSX.Element => {
  const back = (
    <>
      <ChevronLeft className="size-4" aria-hidden />
      {up === null ? MY_DATA.kind.back : viewName(up.view)}
    </>
  )
  const look =
    "text-muted-foreground hover:text-foreground -ml-1 inline-flex min-h-11 items-center gap-1 text-sm"
  return (
    <div className="space-y-1">
      {!hasAudience("apk") ? null : up === null ? (
        <Link to="/settings/data" className={look}>
          {back}
        </Link>
      ) : (
        <RecordingsRoute view={up.view} by={up.by} className={look}>
          {back}
        </RecordingsRoute>
      )}
      <h1 className="text-2xl font-semibold tracking-tight break-words">
        {title}
      </h1>
    </div>
  )
}

/** What the recordings' page is asked for, read off its address. */
type RecordingsAddress = {
  /** The recordings listed: a kind's, or every kind's (null). */
  of: Of | null
  view: RecordingsView
  by?: keyof RecordingParts | undefined
  onBy: (by: keyof RecordingParts) => void
  note?: string | undefined
}

const RecordingsList = ({
  of,
  view: shows,
  by,
  onBy,
  note,
  about,
}: RecordingsAddress & { about: TakesAbout }): JSX.Element => {
  const phoneOnly = phoneAlone(shows)
  const page = useMemo(
    (): Page => ({ at: "recordings", of, phoneOnly }),
    [of, phoneOnly]
  )
  const state = useMyData(page, note)
  const data = phoneMyData()
  const { sheet, deleting } = useDeleting()
  const takeUses = phoneTakeUses()
  const uses = useSyncExternalStore(takeUses.subscribe, takeUses.getSnapshot)
  const sources = useSyncExternalStore(about.subscribe, about.getSnapshot)
  // Until the runtime has this page, what it holds is the last one's.
  const mine =
    state.page.at === "recordings" &&
    state.page.of === of &&
    state.page.phoneOnly === phoneOnly
  const view = kindOf(
    of,
    state.page.at === "recordings" ? state.page.of : null,
    state.home,
    state.phone?.notes ?? [],
    // oxlint-disable-next-line react/purity -- the clock read at render on purpose; Oxlint's port counts `new Date()`, which eslint-plugin-react-hooks did not (C2193)
    new Date(),
    sources,
    state.every
  )
  const unread =
    state.phone === null
      ? null
      : state.phone.unread.filter((store) => of === null || store === of)
  // `?note=` opens the sheet on that recording once, when it offers Delete….
  const opened = useRef<string | null>(null)
  const named = view.items.find((item) => item.id === note)
  const asks =
    of !== null && named !== undefined && offersDelete(of, named, unread)
      ? of
      : null
  useEffect(() => {
    if (note === undefined || asks === null) return
    if (opened.current === note) return
    opened.current = note
    deleting.ask(asks, [note])
  }, [deleting, note, asks])
  return (
    <>
      <MyDataRecordings
        view={view}
        shows={shows}
        by={by}
        onBy={onBy}
        growth={
          state.home.kind === "read"
            ? // oxlint-disable-next-line react/purity -- as for `kindOf` above
              growthOf(state.home.kept.weeks, new Date())
            : []
        }
        reading={
          !mine || state.list === "reading" || state.home.kind === "reading"
        }
        unread={unread}
        playing={state.playing}
        fetching={state.fetching}
        missed={state.missed}
        onPlay={data.play}
        onStop={data.stop}
        // Home says what may be deleted only on a kind's own page.
        onDelete={of === null ? undefined : deleting.ask}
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
 * The recordings' page the address names, or says there's no such kind;
 * `note`, from `?note=`, opens the delete sheet on that recording.
 */
export const DeviceRecordings = ({
  kind,
  search,
  by,
  onBy,
  note,
  about,
}: {
  /** The kind's name in the address, or `EVERY_KIND`. */
  kind: string
  /** The rest of the view, as the link's words say it. */
  search: Readonly<Record<string, unknown>>
  by?: keyof RecordingParts | undefined
  onBy: (by: keyof RecordingParts) => void
  note?: string | undefined
  /** What each take was said for, as this phone knows it. */
  about: TakesAbout
}): JSX.Element => {
  const of = isKind(kind) ? kind : null
  if (of === null && kind !== EVERY_KIND)
    return <MyDataHeading title={MY_DATA.kind.unknown} />
  const view = recordingsView(of, search)
  return (
    <>
      <MyDataHeading title={viewName(view)} up={widerView(view)} />
      <RecordingsList
        of={of}
        view={view}
        by={by}
        onBy={onBy}
        note={note}
        about={about}
      />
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
