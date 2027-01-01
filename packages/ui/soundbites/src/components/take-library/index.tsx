/**
 * Takes on home (ST32): every take home keeps, newest first, each with the
 * words home heard in it, a search over those words, and Play for each, its
 * audio fetched from home. Renders `lib/library/model.ts`'s state and
 * forwards taps; its words are `lib/library/words.ts`'s.
 *
 * In compartments (TAKES3, #3069): with no `compartment`, a tile per kind of
 * take and one for all of them, each with its count; with one, that
 * compartment's takes as a `Collection` of the kind `lib/library/kind.ts`
 * declares (EDGES, C2692), each saying what it was said for (TAKES2,
 * `ports.about`). The runtime reads home; the collection is handed what it
 * read and sends back each tap.
 *
 * Where the build hands in the phone's own takes (`ports.phone`), a take
 * with no scene yet is recorded in Recorded here and All, on the take
 * kit's pattern (`TakeList`), and listed there, with where each is kept,
 * until home holds it (`notYetHome`).
 */
import type { JSX, ReactNode } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import type { RecordPlace } from "@some-ui/core-utils"
import { assertNever, cn, placeSaid, placeWhy } from "@some-ui/core-utils"
import type { ActEdge, HomeMore, PreviewEdge } from "@some-ui/shared"
import {
  Button,
  Collection,
  Dot,
  Notice,
  Reading,
  shownOf,
  TakeList,
} from "@some-ui/shared"
import type { PatternTake } from "@some-ui/voice-capture"
import { placeOfTake } from "@some-ui/voice-capture"
import {
  HearAgainNote,
  HearAgainNotices,
} from "@soundbites/components/hear-again"
import { Unpaired } from "@soundbites/components/unpaired"
import { describeContext } from "@soundbites/lib/format"
import { askable, hearAgainOf } from "@soundbites/lib/hear-again/model"
import { HEAR_AGAIN_WORDS } from "@soundbites/lib/hear-again/words"
import type {
  Compartment,
  TakeAbout,
  TakeKind,
} from "@soundbites/lib/library/compartments"
import {
  aboutBoth,
  aboutOfRef,
  compartmentCounts,
  holdsWords,
  inCompartment,
  kindsAsked,
  STUDIO_KINDS,
  TAKE_KINDS,
  topicOf,
} from "@soundbites/lib/library/compartments"
import type {
  TakePicks,
  TakeRow,
  TakeView,
  TopicGap,
} from "@soundbites/lib/library/kind"
import {
  placeDot,
  rowId,
  statusOf,
  takesKind,
} from "@soundbites/lib/library/kind"
import type {
  TakeNames,
  TakeOf,
  TakeTopic,
} from "@soundbites/lib/library/kinds"
import { NO_NAMES, portAbout } from "@soundbites/lib/library/kinds"
import type {
  LibraryIntent,
  LibraryPage,
  LibraryPhoneSnapshot,
  LibraryQuery,
  LibraryState,
  LibraryTake,
} from "@soundbites/lib/library/model"
import { notYetHome } from "@soundbites/lib/library/model"
import type {
  LibraryAbout,
  LibraryNoted,
  LibraryOnPhone,
  LibraryPhone,
  LibraryPorts,
  LibraryStations,
  PhoneTake,
} from "@soundbites/lib/library/runtime"
import { createTakeLibrary } from "@soundbites/lib/library/runtime"
import {
  ABOUT_WORDS,
  dayAt,
  LIBRARY_WORDS,
} from "@soundbites/lib/library/words"
import type { SoundbiteNoted } from "@soundbites/lib/types"
import type { LucideIcon } from "lucide-react"
import {
  AudioLines,
  BriefcaseBusiness,
  CalendarClock,
  CircleHelp,
  Clapperboard,
  Cog,
  Drama,
  Glasses,
  Keyboard,
  Layers,
  Lightbulb,
  MailX,
  MessagesSquare,
  Mic,
  MicVocal,
  MonitorPlay,
  NotebookPen,
  Shapes,
  ShoppingBasket,
  Trophy,
  Zap,
} from "lucide-react"

const WORDS = LIBRARY_WORDS

type Dispatch = (intent: LibraryIntent) => void

/**
 * What uses each take (INUSE): the build's own mark for a take something
 * uses, which opens what uses it, from the stores the phone keeps, drawn
 * again on each change it tells of. A take it draws nothing for is one it
 * knows no use of, never one it calls unused.
 */
export type LibraryUses = {
  readonly subscribe: (listener: () => void) => () => void
  /** Changes whenever what `mark` draws may have. */
  readonly getSnapshot: () => unknown
  /** Take `id`'s mark; null for none. */
  readonly mark: (id: string) => ReactNode
}

export type TakeLibraryProps = {
  /** What uses each take, as the build marks it (INUSE); absent, none. */
  uses?: LibraryUses | undefined
  /** Home, as the build reaches it, and a player. Read once. */
  ports: LibraryPorts
  /** The app's way to pairing, shown while this phone isn't paired (ST34). */
  pair: ReactNode
  /**
   * The compartment shown (TAKES3): its takes, under chips. Null shows the
   * tiles, one per compartment. All, when absent.
   */
  compartment?: Compartment | null | undefined
  /** The way into a compartment, around its tile; a plain tile without. */
  tile?: ((compartment: Compartment, body: ReactNode) => ReactNode) | undefined
  /**
   * What a page adds under each take of home's (Studio's conveyor page, its
   * station strip and moves, CONVEYOR2; Takes, the way to a note's
   * episode); none on the plain list.
   */
  row?: ((take: LibraryTake) => ReactNode) | undefined
  /**
   * The chips picked when the page opens: a wing's own view is
   * this home filtered, as Game day's way to a game's takes is. Read once.
   */
  initialChips?: TakePicks | undefined
  /**
   * What the topic picked holds that no take is about, each placed among
   * the takes by when it was: a game's big moments with no bite
   * (GWB14 D15), later a week's questions not answered. Asked only while a
   * topic is the one chip picked, nothing is searched and home has no more
   * takes to show (the take of any gap may be among those), with home's
   * takes about it; none without.
   */
  gaps?:
    | ((
        topicKey: string,
        takes: ReadonlyArray<LibraryTake>
      ) => ReadonlyArray<TopicGap>)
    | undefined
}

/**
 * Each kind's mark: its shape alone. A hue on a take means where it is
 * (`Dot`), so a kind takes none.
 */
const MARKS: Readonly<Record<TakeKind, LucideIcon>> = {
  note: MonitorPlay,
  scene: Clapperboard,
  idea: Lightbulb,
  ask: CircleHelp,
  spoken: MicVocal,
  here: Mic,
  bite: Trophy,
  round: Cog,
  interview: MessagesSquare,
  hunch: ShoppingBasket,
  quickfire: Zap,
  day: CalendarClock,
  reflection: NotebookPen,
  jobs: BriefcaseBusiness,
  answer: MailX,
  drama: Drama,
  soundbite: AudioLines,
  lens: Glasses,
  leetype: Keyboard,
  other: Shapes,
}

const Mark = ({
  kind,
  className,
}: {
  kind: TakeKind | "all"
  className?: string
}): JSX.Element => {
  const Icon = kind === "all" ? Layers : MARKS[kind]
  return (
    <span
      aria-hidden="true"
      className={cn(
        "bg-muted text-foreground inline-grid size-7 shrink-0 place-items-center rounded-lg",
        className
      )}
    >
      <Icon className="size-4" />
    </span>
  )
}

type HomeRow = Extract<TakeRow, { shape: "home" }>
/** One of the phone's, that home's list doesn't show. */
type PhoneRow = Extract<TakeRow, { shape: "own" | "here" }>

/** Where one of the phone's own is; one whose sound this phone never had is home's to say. */
const placeOfRow = (row: PhoneRow): RecordPlace =>
  row.shape === "own"
    ? row.take.place
    : (placeOfTake(row.take) ?? { at: "checking" })

const noOwn: ReadonlyArray<PhoneTake> = []
const noOwnSnapshot = (): ReadonlyArray<PhoneTake> => noOwn

const noNoted: ReturnType<LibraryNoted["getSnapshot"]> = new Map()
const noNotes = (): typeof noNoted => noNoted
const noPhone: LibraryPhoneSnapshot = { takes: [], noRoom: null }
const unsubscribed = (): (() => void) => () => undefined
const nothing = (): null => null
const never = (): boolean => false
const noPhoneSnapshot = (): LibraryPhoneSnapshot => noPhone

/** What home heard in `take`, or why there is nothing to show. */
function heardOf(take: LibraryTake): { text: string; said: boolean } {
  if (take.heard === null) return { text: WORDS.notHeard, said: false }
  const text = take.heard.text.trim()
  return text === ""
    ? { text: WORDS.silent, said: false }
    : { text, said: true }
}

/** What went from a take of home's, when its recording is gone. */
function goneOf(take: LibraryTake): "deleted" | "let-go" | null {
  const status = statusOf(take)
  return status === "deleted" || status === "let-go" ? status : null
}

/** A pill on a card: where a take is (with its dot), or its station. */
const Pill = ({
  dot,
  children,
}: {
  dot?: ReturnType<typeof placeDot> | undefined
  children: ReactNode
}): JSX.Element => (
  <span className="border-border bg-background inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs">
    {dot !== undefined && <Dot meaning={dot} />}
    {children}
  </span>
)

/**
 * What a take was said for, as its card says it: its kind's mark and name,
 * what it was for, and when it was said, with a note's picks.
 */
const AboutTake = ({
  about,
  recordedAt,
}: {
  about: TakeAbout
  recordedAt: string
}): JSX.Element => {
  const subject = WORDS.subject(about)
  const detail = WORDS.detail(about)
  return (
    <>
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-bold tracking-wide uppercase">
        <Mark kind={about.kind} className="size-5 rounded-md" />
        {WORDS.kinds[about.kind].one}
      </span>
      {subject !== null && (
        <span className="text-sm font-bold break-words">{subject}</span>
      )}
      <span className="text-muted-foreground text-xs">
        {[detail, WORDS.said(recordedAt)]
          .filter((part) => part !== null)
          .join(" · ")}
      </span>
      {about.kind === "note" && about.picks.length > 0 && (
        <span role="list" className="flex flex-wrap gap-1">
          {about.picks.map((pick) => (
            <span
              role="listitem"
              key={pick}
              className="bg-muted rounded-full px-2 py-0.5 text-xs"
            >
              {pick}
            </span>
          ))}
        </span>
      )}
    </>
  )
}

/**
 * A take's words on its row: what it was said for, what home heard in it or
 * where it waits, and where it stands. Spans throughout, since the list
 * draws it inside one.
 */
const TakeBody = ({
  row,
  state,
  covers,
  placeOnHome,
  stations,
}: {
  row: HomeRow | PhoneRow
  state: LibraryState
  /** What home's list covers, for what a take home holds says. */
  covers: LibraryPage["covers"]
  placeOnHome: (take: LibraryTake) => RecordPlace
  stations: LibraryStations | undefined
}): JSX.Element => (
  <span className="flex min-w-0 flex-col gap-1">
    <AboutTake about={row.about} recordedAt={row.take.recordedAt} />
    {row.shape === "home" ? (
      <HomeWords
        take={row.take}
        state={state}
        place={placeOnHome(row.take)}
        stations={stations}
      />
    ) : (
      <PhoneWords row={row} covers={covers} />
    )}
  </span>
)

const QUIET_WORDS = "text-muted-foreground text-sm italic"
const PILLS = "mt-1 flex flex-wrap gap-1.5"

/** What home heard in a take of its, and where it stands there. */
const HomeWords = ({
  take,
  state,
  place,
  stations,
}: {
  take: LibraryTake
  state: LibraryState
  place: RecordPlace
  stations: LibraryStations | undefined
}): JSX.Element => {
  const heard = heardOf(take)
  const standing = stations?.standing(take) ?? null
  const gone = goneOf(take)
  return (
    <>
      {gone !== null && (
        <span className="text-muted-foreground text-sm">
          {WORDS.letGone(gone)}
        </span>
      )}
      {gone !== "deleted" && (
        <span
          className={heard.said ? "text-sm break-words italic" : QUIET_WORDS}
        >
          {heard.said ? `“${heard.text}”` : heard.text}
        </span>
      )}
      {/* Where it stands. TAKES4's "Filed as #n" joins these pills. */}
      <span className={PILLS}>
        {gone !== "deleted" && (
          <Pill dot={placeDot(place.at)}>{placeSaid(place)}</Pill>
        )}
        {standing !== null && <Pill>{standing}</Pill>}
        {/* A take on the conveyor says Canned there; set aside is said
            only of one on none (C423). */}
        {standing === null && take.setAsideAt !== null && (
          <Pill>{WORDS.setAside(take.setAsideAt)}</Pill>
        )}
      </span>
      {gone === null && <PlaceWhy place={place} />}
      {gone === null && <HearAgainNote take={take} state={state} />}
    </>
  )
}

/** Why a take is where it is, and since when home has it. */
const PlaceWhy = ({ place }: { place: RecordPlace }): JSX.Element | null => {
  const why = placeWhy(place, dayAt)
  return why === null ? null : <span className={QUIET_WORDS}>{why}</span>
}

/** Where one of the phone's takes is, that home's list doesn't show. */
const PhoneWords = ({
  row,
  covers,
}: {
  row: PhoneRow
  covers: LibraryPage["covers"]
}): JSX.Element => {
  const place = placeOfRow(row)
  const home = place.at === "both" || place.at === "home"
  return (
    <>
      {home && (
        <span className={QUIET_WORDS}>
          {covers === "every" ? WORDS.homeHasIt : WORDS.homeLater}
        </span>
      )}
      <span className={PILLS}>
        <Pill dot={placeDot(place.at)}>{placeSaid(place)}</Pill>
      </span>
      <PlaceWhy place={place} />
    </>
  )
}

/** What a read of home came to, when it didn't list takes. */
const Unread = ({
  state,
  dispatch,
  pair,
}: {
  state: LibraryState
  dispatch: Dispatch
  pair: ReactNode
}): JSX.Element | null => {
  const { read } = state
  switch (read.kind) {
    case "reading": {
      return <Reading>{WORDS.reading}</Reading>
    }
    case "read": {
      return null
    }
    case "unpaired": {
      return <Unpaired line={WORDS.unpaired} pair={pair} />
    }
    case "away":
    case "busy":
    case "older":
    case "unreadable": {
      return (
        <div className="flex flex-col gap-2">
          <p className="text-sm">{WORDS[read.kind]}</p>
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={() => dispatch({ type: "readAgain" })}
          >
            {WORDS.readAgain}
          </Button>
        </div>
      )
    }
    default: {
      return assertNever(read)
    }
  }
}

/** Takes of this phone's own that couldn't be read: said, and read again. */
const NotAllRead = ({
  onPhone,
}: {
  onPhone: LibraryOnPhone | undefined
}): JSX.Element | null => {
  const isMissing = useSyncExternalStore(
    onPhone?.subscribe ?? unsubscribed,
    onPhone?.couldNotRead ?? never
  )
  if (onPhone === undefined || !isMissing) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">{WORDS.phoneNotRead}</p>
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={onPhone.readAgain}
      >
        {WORDS.phoneReadAgain}
      </Button>
    </div>
  )
}

/**
 * The phone's own takes with no scene: record one, and those home lacks
 * that `shows` keeps.
 */
const PhoneTakes = ({
  phone,
  shows,
}: {
  phone: LibraryPhone
  shows: (take: PatternTake) => boolean
}): JSX.Element => {
  const { takes, noRoom } = useSyncExternalStore(
    phone.subscribe,
    phone.getSnapshot
  )
  const { playback } = useSyncExternalStore(
    phone.pattern.subscribe,
    phone.pattern.getSnapshot
  )
  const playingId = playback.kind === "quiet" ? null : playback.id
  // The take playing stays, with its Stop, until it stops (`notYetHome`).
  const here = notYetHome(takes, playingId, phone.line).filter(
    (take) => take.id === playingId || shows(take)
  )
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">{WORDS.record}</h2>
      <p className="text-muted-foreground text-sm">{WORDS.recordLine}</p>
      <TakeList
        fullPage="sendHome"
        pattern={phone.pattern}
        answers={phone.line}
        takes={here}
        label={WORDS.recordLabel}
        full={noRoom === null ? undefined : WORDS.noRoom[noRoom](here.length)}
      />
    </section>
  )
}

/** One compartment's tile: its mark, count, name and what goes there. */
const TileBody = ({
  compartment,
  count,
}: {
  compartment: Compartment
  count: number
}): JSX.Element => (
  <span className="flex w-full flex-col gap-1.5">
    <span className="flex items-center justify-between gap-2">
      <Mark kind={compartment} />
      <span
        className={cn(
          "text-2xl leading-none font-bold tabular-nums",
          count === 0 && "text-muted-foreground"
        )}
      >
        {count}
      </span>
    </span>
    <span className="text-sm font-bold">
      {WORDS.compartmentHeading(compartment)}
    </span>
    <span className="text-muted-foreground text-xs">
      {compartment === "all" ? WORDS.allLine : WORDS.kinds[compartment].line}
    </span>
  </span>
)

const TILE = "bg-card border-border/50 flex rounded-2xl border p-3 text-left"

/** Takes' first page (TAKES3): a tile per kind, then all of them. */
const Tiles = ({
  counts,
  tile,
}: {
  counts: Readonly<Record<Compartment, number>>
  tile: TakeLibraryProps["tile"]
}): JSX.Element => {
  const one = (compartment: Compartment): JSX.Element => {
    const body = (
      <TileBody compartment={compartment} count={counts[compartment]} />
    )
    return tile === undefined ? (
      <div className={cn(TILE, "w-full")}>{body}</div>
    ) : (
      <>{tile(compartment, body)}</>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-2 gap-3">
        {/* A kind this phone doesn't know shows only while it holds any. */}
        {TAKE_KINDS.filter((kind) => kind !== "other" || counts.other > 0).map(
          (kind) => (
            <li key={kind} className="flex">
              {one(kind)}
            </li>
          )
        )}
      </ul>
      {/* All, the width of the row below the kinds. */}
      {one("all")}
    </div>
  )
}

/**
 * What a take was said for: Studio's by the build's word over its ref's;
 * every other kind through its port, a soundbite's with what its phone noted
 * beside it in place of what its ref says of its start.
 */
const aboutWith =
  (
    about: LibraryAbout | undefined,
    names: TakeNames,
    noted: ReturnType<LibraryNoted["getSnapshot"]>
  ) =>
  (
    id: string,
    told: {
      readonly of?: TakeOf | "unknown" | undefined
      readonly ref: string | null
      readonly fields?: Readonly<Record<string, string>> | undefined
      /** What this phone kept beside it, before home has it. */
      readonly noted?: SoundbiteNoted | undefined
    }
  ): TakeAbout => {
    const { ref } = told
    const ported =
      ref === null
        ? null
        : portAbout(
            told.of ?? "studio",
            { ref, fields: told.fields },
            names,
            ABOUT_WORDS
          )
    if (ported !== null) {
      const note =
        told.of === "soundbite" ? (told.noted ?? noted.get(id)) : undefined
      return note === undefined
        ? ported
        : { ...ported, parts: [describeContext(note.context, note.recordedAt)] }
    }
    return aboutBoth(
      ref === null ? { kind: "here" } : aboutOfRef(ref),
      about?.about(id, ref) ?? null
    )
  }

/** What a take's card says it is about, for a search. */
function aboutWords(about: TakeAbout): ReadonlyArray<string> {
  return [
    WORDS.kinds[about.kind].one,
    WORDS.subject(about),
    WORDS.detail(about),
  ].filter((part) => part !== null)
}

/**
 * What home is asked for: the compartment's kinds, or the kind
 * picked in All; the topic picked, when home keys it; the order, but by
 * what it's about, which is the phone's over what home answers.
 */
function queryOf(
  compartment: Compartment | null,
  { order, picks = {} }: TakeView
): LibraryQuery {
  const topic = picks.topic ?? null
  return {
    kinds:
      compartment === null ? null : kindsAsked(compartment, picks.kind ?? null),
    about: topic?.asks === true ? topic.key : null,
    sort: order === "oldest" ? "oldest" : "newest",
  }
}

/** Whether the phone's recorder belongs in `compartment`. */
const recordsIn = (compartment: Compartment): boolean =>
  compartment === "here" || compartment === "all"

/**
 * Each row's words, over the screen's state. Named, not an inline arrow, for
 * `react/no-unstable-nested-components`.
 */
function bodyOf(
  state: LibraryState,
  covers: LibraryPage["covers"],
  placeOnHome: (take: LibraryTake) => RecordPlace,
  stations: LibraryStations | undefined
): (row: TakeRow) => ReactNode {
  return (row) =>
    row.shape === "gap" ? (
      row.gap.body
    ) : (
      <TakeBody
        row={row}
        state={state}
        covers={covers}
        placeOnHome={placeOnHome}
        stations={stations}
      />
    )
}

/** A take's Play, here; none while the phone records, or once its audio is gone. */
function previewOf(
  state: LibraryState,
  dispatch: Dispatch
): (row: TakeRow) => PreviewEdge | null {
  return (row) => {
    if (state.phone === "recording") return null
    // One recorded here plays from its recorder, in All.
    if (row.shape === "gap" || row.shape === "here") return null
    if (row.shape === "home" && goneOf(row.take) !== null) return null
    // Home answered it has no sound for it, and neither has this phone (OHS1).
    if (row.place === "gone") return null
    const { playback } = state
    const { id } = row.take
    const here = playback.kind !== "quiet" && playback.id === id
    return {
      kind: "preview",
      how: "play",
      label: here ? WORDS.stop : WORDS.play,
      showing: here,
      busy: here && playback.kind === "loading",
      toggle: () => dispatch({ type: "play", id }),
    }
  }
}

/** Under a take of home's words: the mark of what uses it, then the page's part. */
function underOf(
  uses: LibraryUses | undefined,
  part: TakeLibraryProps["row"]
): (row: TakeRow) => ReactNode {
  return (row) =>
    row.shape === "home" ? (
      <>
        {row.status !== "deleted" && (
          // Past Play's column; drawn as nothing for no mark.
          <div className="pl-14 empty:hidden">{uses?.mark(row.take.id)}</div>
        )}
        {part?.(row.take)}
      </>
    ) : null
}

/** Ask home to hear it again, where home will and nothing is being asked. */
function actsOf(
  state: LibraryState,
  dispatch: Dispatch
): (row: TakeRow) => ReadonlyArray<ActEdge> {
  return (row) => {
    if (row.shape !== "home" || goneOf(row.take) !== null) return []
    // Nothing for home to hear.
    if (row.place === "gone") return []
    const { take } = row
    const hearAgain = hearAgainOf(state, take)
    if (hearAgain === null || !askable(hearAgain)) return []
    return [
      {
        kind: "act",
        label: HEAR_AGAIN_WORDS.ask,
        // While one ask is out the runtime takes no other, and says so.
        run: () => dispatch({ type: "hearAgain", id: take.id }),
      },
    ]
  }
}

/** Show more, as the last read of home left it; none where home has no more. */
function moreOf(
  state: LibraryState,
  page: LibraryPage | null,
  dispatch: Dispatch
): HomeMore | null {
  if ((page?.next ?? null) === null) return null
  return {
    state: state.refreshing ? "reading" : (state.older ?? "ready"),
    onMore: () => dispatch({ type: "older" }),
    onReadAgain: () => dispatch({ type: "readAgain" }),
  }
}

/** Which of home's takes the list holds, and how home picked them. */
const PageSaid = ({
  page,
  asked,
  view,
  studio,
}: {
  page: LibraryPage
  asked: string | null
  view: TakeView
  /** One of Studio's compartments, whose count is all of Studio's takes. */
  studio: boolean
}): JSX.Element => (
  <>
    <p className="text-muted-foreground text-sm" aria-live="polite">
      {WORDS.shown(
        page.by,
        asked,
        page.takes.length,
        page.total,
        page.matched,
        view.order,
        studio
      )}
    </p>
    {page.covers === "studio" && (
      <p className="text-muted-foreground text-sm">{WORDS.studioOnly}</p>
    )}
    {(page.next ?? null) !== null && (
      <p className="text-muted-foreground text-sm">
        {WORDS.countedSoFar(page.takes.length, page.total)}
      </p>
    )}
  </>
)

/** What the last tap on a take came to, or is waiting on, over the list. */
const Said = ({
  state,
  fetching,
  dispatch,
}: {
  state: LibraryState
  /** The take asked to play is on its way from home. */
  fetching: boolean
  dispatch: Dispatch
}): JSX.Element => (
  <>
    <HearAgainNotices
      state={state}
      onDismiss={() => dispatch({ type: "hearAgainDismissed" })}
    />
    {fetching && <Notice>{WORDS.loading}</Notice>}
    {state.unplayable !== null && (
      <Notice
        tone="danger"
        onDismiss={() => dispatch({ type: "noticeDismissed" })}
      >
        {WORDS.unplayable}
      </Notice>
    )}
  </>
)

const NONE: ReadonlySet<string> = new Set()

/**
 * What `rows` are about, as their chips are offered: the one the page
 * `opened` on first, by the takes' name for it where one has it, then each
 * as the rows first name it.
 */
function topicsOf(
  rows: ReadonlyArray<TakeRow>,
  opened: TakeTopic | null
): ReadonlyArray<TakeTopic> {
  const topics = rows.flatMap(({ topic }) => topic ?? [])
  if (opened === null) return topics
  return [topics.find(({ key }) => key === opened.key) ?? opened, ...topics]
}

/**
 * `rows` with one name for each topic, whoever told of it: the one the page
 * was opened on or picked, else home's, else this phone's, which may know a
 * game only by its day.
 */
function named(
  rows: ReadonlyArray<HomeRow | PhoneRow>,
  picked: TakeTopic | null
): ReadonlyArray<HomeRow | PhoneRow> {
  const topics = new Map<string, TakeTopic>()
  const told = [
    picked,
    ...rows.filter(({ shape }) => shape === "home").map(({ topic }) => topic),
    ...rows.map(({ topic }) => topic),
  ]
  for (const topic of told) {
    if (topic != null && !topics.has(topic.key)) topics.set(topic.key, topic)
  }
  return rows.map((row) =>
    row.topic == null
      ? row
      : { ...row, topic: topics.get(row.topic.key) ?? row.topic }
  )
}

/** The view the page opens on: newest first, under the chips it opens with. */
const openingOf = (picks: TakePicks = {}): TakeView => ({
  order: "newest",
  filter: null,
  picks,
})

/** Nothing runs on many takes yet (`takesKind`). */
const NO_RUNS = {}

/** Whether any chip is picked. */
const anyPicked = (picks: TakePicks): boolean =>
  Object.values(picks).some((pick) => pick !== null)

export const TakeLibrary = ({
  ports,
  pair,
  compartment = "all",
  tile,
  row,
  initialChips,
  gaps,
  uses,
}: TakeLibraryProps): JSX.Element => {
  /* oxlint-disable owner-guard/no-mount-snapshot -- the runtime is made once per mount, as Studio's screens' are; the first read asks for what the page opens on */
  const [library] = useState(() =>
    createTakeLibrary(ports, queryOf(compartment, openingOf(initialChips)))
  )
  /* oxlint-enable owner-guard/no-mount-snapshot */
  useEffect(() => library.attach(), [library])
  const state = useSyncExternalStore(library.subscribe, library.getSnapshot)
  const [view, setView] = useState<TakeView>(() => openingOf(initialChips))
  const { stations, phone, about, onPhone } = ports
  // Renders again whenever what a row's station or kind says may have changed.
  useSyncExternalStore(
    stations?.subscribe ?? unsubscribed,
    stations?.getSnapshot ?? nothing
  )
  useSyncExternalStore(
    uses?.subscribe ?? unsubscribed,
    uses?.getSnapshot ?? nothing
  )
  useSyncExternalStore(
    about?.subscribe ?? unsubscribed,
    about?.getSnapshot ?? nothing
  )
  const phoneTakes = useSyncExternalStore(
    phone?.subscribe ?? unsubscribed,
    phone?.getSnapshot ?? noPhoneSnapshot
  ).takes
  const ownTakes = useSyncExternalStore(
    onPhone?.subscribe ?? unsubscribed,
    onPhone?.getSnapshot ?? noOwnSnapshot
  )
  // Read only where soundbites are listed.
  const notes =
    compartment === "soundbite" || compartment === "all"
      ? ports.noted
      : undefined
  const noted = useSyncExternalStore(
    notes?.subscribe ?? unsubscribed,
    notes?.getSnapshot ?? noNotes
  )
  const { dispatch } = library
  const aboutOf = aboutWith(about, ports.names ?? NO_NAMES, noted)
  const page = state.read.kind === "read" ? state.read.page : null
  const placeOnHome = (take: LibraryTake): RecordPlace =>
    onPhone?.placeOf(take) ?? { at: "home", since: take.storedAt }
  const homeRows = (page?.takes ?? []).map((take): HomeRow => {
    const said = aboutOf(take.id, take)
    return {
      shape: "home",
      take,
      about: said,
      kind: said.kind,
      // Deleted for good, it is in no place, as its row says.
      place: goneOf(take) === "deleted" ? null : placeOnHome(take).at,
      station: stations?.station(take)?.name ?? null,
      topic: topicOf(said),
      status: statusOf(take),
    }
  })
  const onHome = new Set(homeRows.map(({ take }) => take.id))
  const hereRows = notYetHome(phoneTakes, null, phone?.line ?? "")
    .filter((take) => !onHome.has(take.id))
    .map((take): PhoneRow => {
      const said = aboutOf(take.id, { ref: null })
      return {
        shape: "here",
        take,
        about: said,
        kind: said.kind,
        place: (placeOfTake(take) ?? { at: "checking" }).at,
        station: null,
        topic: topicOf(said),
        status: "waiting",
      }
    })
  // Recorded on Takes itself, they are listed by the recorder (`phone`).
  const recordedHere = new Set(phoneTakes.map(({ id }) => id))
  // One home holds stays, saying so, until a read of home lists it.
  const ownRows = ownTakes
    .filter(({ id }) => !onHome.has(id) && !recordedHere.has(id))
    .map((own): PhoneRow => {
      const said = aboutOf(own.id, own)
      return {
        shape: "own",
        take: own,
        about: said,
        kind: said.kind,
        place: own.place.at,
        station: null,
        topic: topicOf(said),
        status: own.home === true ? undefined : "waiting",
      }
    })

  if (compartment === null) {
    const listed = page?.takes.length ?? 0
    return (
      <div className="flex flex-col gap-4">
        <Unread state={state} dispatch={dispatch} pair={pair} />
        <NotAllRead onPhone={onPhone} />
        {page !== null && listed < page.total && (
          <p className="text-muted-foreground text-sm">
            {WORDS.counted(listed, page.total)}
          </p>
        )}
        {page?.covers === "studio" && (
          <p className="text-muted-foreground text-sm">{WORDS.studioOnly}</p>
        )}
        <Tiles
          counts={compartmentCounts([...hereRows, ...ownRows, ...homeRows])}
          tile={tile}
        />
      </div>
    )
  }

  const records = phone !== undefined && recordsIn(compartment)
  const picks = view.picks ?? {}
  // Home searched what it heard; the phone's own are searched by what
  // they are about, here. The recorder keeps its own whatever is searched.
  const found = (row: PhoneRow): boolean =>
    state.asked === null ||
    (row.shape === "here" && records) ||
    holdsWords(aboutWords(row.about), state.asked)
  const takes: ReadonlyArray<TakeRow> = named(
    [...[...hereRows, ...ownRows].filter(found), ...homeRows].filter((row) =>
      inCompartment(row, compartment)
    ),
    picks.topic ?? null
  )
  const kind = takesKind({
    compartment,
    stations: stations?.names ?? [],
    topics: topicsOf(takes, initialChips?.topic ?? null),
    shelf:
      page?.takes
        .map((take) => stations?.station(take) ?? null)
        .find((station) => station?.canned === true)?.name ?? null,
    recorder: records,
  })
  const shown = shownOf(kind, takes, view, NONE)
  // On this phone alone, home's list says nothing.
  const listed = picks.place === "phone" ? null : page
  // Only the topic picked, nothing searched and every take there is to
  // list: then a take missing from the list is one there isn't.
  const topic = picks.topic ?? null
  const gapRows =
    gaps !== undefined &&
    topic !== null &&
    !anyPicked({ ...picks, topic: null }) &&
    state.asked === null &&
    listed !== null &&
    (listed.next ?? null) === null &&
    (listed.total > 0 || shown.rows.length > 0)
      ? gaps(
          topic.key,
          shown.rows.flatMap(({ record }) =>
            record.shape === "home" ? [record.take] : []
          )
        ).map((gap): TakeRow => ({
          shape: "gap",
          gap,
          topic,
        }))
      : []
  const { playback } = state
  const playing = playback.kind === "quiet" ? null : playback.id
  // The phone's takes have no station, and none is on home.
  const listsPhone = picks.place !== "home" && (picks.station ?? null) === null
  const recorded = new Set(shown.elsewhere.map(rowId))
  return (
    <div className="flex flex-col gap-4">
      <Said
        state={state}
        fetching={playback.kind === "loading" && onHome.has(playback.id)}
        dispatch={dispatch}
      />
      <Collection
        kind={kind}
        records={[...takes, ...gapRows]}
        body={bodyOf(state, page?.covers, placeOnHome, stations)}
        preview={previewOf(state, dispatch)}
        actsOf={actsOf(state, dispatch)}
        under={underOf(uses, row)}
        runs={NO_RUNS}
        lead={
          // While the phone records or plays, its controls stay whatever is
          // picked, with the take playing and none other the chips leave out.
          records && (listsPhone || state.phone !== "quiet") ? (
            <PhoneTakes phone={phone} shows={({ id }) => recorded.has(id)} />
          ) : null
        }
        home={{
          view,
          onView: (next): void => {
            // A take playing stops if its row leaves with its Stop.
            const stays = shownOf(kind, takes, next, NONE).rows
            if (
              shown.rows.some(({ id }) => id === playing) &&
              !stays.some(({ id }) => id === playing)
            ) {
              dispatch({ type: "stop" })
            }
            setView(next)
            dispatch({ type: "query", query: queryOf(compartment, next) })
          },
          search:
            state.read.kind === "unpaired" || picks.place === "phone"
              ? null
              : {
                  label: WORDS.searchLabel,
                  hint: WORDS.searchHint,
                  draft: state.draft,
                  searched: state.asked !== null,
                  refused: state.tooLong ? WORDS.tooLong : null,
                  onType: (text) => dispatch({ type: "typed", text }),
                  onSearch: () => dispatch({ type: "search" }),
                  onNewest: () => dispatch({ type: "newest" }),
                },
          said: (
            <>
              <Unread state={state} dispatch={dispatch} pair={pair} />
              <NotAllRead onPhone={onPhone} />
              {listed === null ? null : listed.total === 0 &&
                shown.rows.length === 0 ? (
                <p className="text-muted-foreground text-sm">{WORDS.none}</p>
              ) : (
                <PageSaid
                  page={listed}
                  asked={state.asked}
                  view={view}
                  studio={STUDIO_KINDS.some((studio) => studio === compartment)}
                />
              )}
            </>
          ),
          more: moreOf(state, listed, dispatch),
        }}
        // Home's own answer says it listed none; the list says none is here.
        empty={
          (listed === null ? picks.place === "phone" : listed.takes.length > 0)
            ? WORDS.empty(compartment)
            : null
        }
      />
    </div>
  )
}
