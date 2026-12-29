import type { JSX } from "react"
import { useId, useMemo, useState } from "react"
import { CONTENT_CACHES, cn } from "@some-ui/core-utils"
import type { Visit } from "@some-ui/engagement"
import { waiting } from "@some-ui/intent-kit"
import { useShelf } from "@some-ui/react-hooks"
import type { Refusal } from "@some-ui/shared"
import {
  Button,
  CardLink,
  CardLinkBody,
  Input,
  Notice,
  RefusalNotice,
  WaitingNotice,
} from "@some-ui/shared"
import { FeedThumb, FeedTile } from "@topik/components/topik/handheld/feed-tile"
import { PortionMark } from "@topik/components/topik/handheld/portion-menu"
import type { TopikMetadata } from "@topik/lib/topik"
import { useSceneFile } from "@topik/lib/topik/adapter/hooks/use-scene-file"
import type { DramaLesson } from "@topik/lib/topik/core/drama"
import { titleOf } from "@topik/lib/topik/core/drama"
import type { FeedCard, Seed } from "@topik/lib/topik/core/feed-card"
import { cardOf, koreanGenre, seedOf } from "@topik/lib/topik/core/feed-card"
import {
  readySetOffer,
  routineOffers,
} from "@topik/lib/topik/core/lesson-engagement"
import type { LessonItem } from "@topik/lib/topik/core/lesson-feed"
import {
  FEED_FIRST,
  HOME_NAMES_NEWEST,
  LESSON_FEED_WORDS,
  levelsHeld,
  searchLessons,
  setSize,
} from "@topik/lib/topik/core/lesson-feed"
import { PORTION_WORDS } from "@topik/lib/topik/core/portion"
import type { ReadAloudDeck } from "@topik/lib/topik/read-aloud/content"
import {
  readAloudLevelFor,
  setGenreKo,
} from "@topik/lib/topik/read-aloud/content"
import { SET_WORDS } from "@topik/lib/topik/read-aloud/set-words"
import {
  BookOpenText,
  FolderOpen,
  Loader2,
  Play,
  ScanSearch,
  Search,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react"

type MaterialListProps = {
  /** The level the learner holds: read-aloud's, and the prompt's default. */
  level: number
  /** Picking a level to show also holds it. */
  onLevel: (level: number) => void
  /** The scene tree pasted this session, with how to play and forget it. */
  pastedTree?: {
    lesson: DramaLesson
    onPlay: () => void
    onForget: () => void
  } | null
  /** The operator's served scene trees (`adapter/tree-feed`), as cards. */
  dramas: Array<TopikMetadata>
  onPlay: (key: string) => void
  /** A card's premise and genres, for the learner's own drama. */
  onSeed: (seed: Seed) => void
  /** A scene file's text, picked from storage; absent, not offered. */
  onSceneText?: (text: string) => void
  /** Shown under the picker; absent, nothing. */
  sceneFileHint?: string
  /** The feed is loading, or failed to load (`error`). */
  loading: boolean
  error: string | null
  onReload: () => void
  /** Opens the opt-in loop; absent where it isn't offered. */
  onCreate?: () => void
  /** Voice notes in the open scene draft: writing one's own continues it. */
  draftNotes?: number
  /**
   * "Keep on this account" for the pasted tree, where the host has a learner
   * shelf; shown under it. Absent, it lasts the session.
   */
  keep?: JSX.Element
  /** Opens the read-aloud drill; absent where it isn't offered. */
  onReadAloud?: () => void
  /** How many word sets the phone holds: read-aloud's every word. */
  addedSets?: number
  /**
   * Word sets added and not opened yet, newest first: "Ready for you",
   * under the routine's. Offered with read-aloud only.
   */
  readySets?: Array<ReadyCard>
  onOpenSet?: (id: string) => void
  /**
   * The word sets home's Korean record holds that are not on this phone,
   * newest first: "Kept on home" (KH4). Offered with read-aloud only, and
   * absent where the host reaches no home.
   */
  keptOnHome?: Array<ReadyCard>
  /** Brings a set back from home onto the phone, and opens it. */
  onOpenFromHome?: (id: string) => void
  /** What came of the last set brought back from home. */
  homeNote?: StorageNote | null
  /**
   * Away from home (KH5): said over the list, which stays as it is (HS1,
   * C2507); every set on it opens from what this phone holds.
   */
  away?: boolean
  /** How many word sets this phone keeps, as the cap counts them (KH5). */
  onPhoneSets?: number
  /** A word set file's text, picked from storage; absent, not offered. */
  onSetText?: (text: string) => void
  /** Shown under the word set picker; absent, nothing. */
  setFileHint?: string
  /** What came of the last word set picked, until the next. */
  setNote?: StorageNote | null
  /**
   * What the reflections routine left on home (`core/lesson-feed`): "From
   * the routine", at the top. Absent where the host reaches no home.
   */
  fromRoutine?: ReadonlyArray<LessonItem>
  /** How many home named, those this phone couldn't read among them. */
  routineNamed?: number
  /** What came of the last one opened. */
  routineNote?: StorageNote | null
  /** A scene opens on the set `setId`; a drama plays. */
  onOpenRoutine?: (key: string, setId?: string) => void
  /**
   * The lesson's visit (ENG3): the list shows on it what it shows, the cards
   * "From the routine" and the sets "Ready for you", so what is offered is
   * what is on screen, a level or a search included.
   */
  visit?: Visit
  /** The routine's mark (`RoutineStatus`), shown with or without its files. */
  routineStatus?: JSX.Element
  /** Opens "What are you hungry for?"; absent where it isn't offered. */
  onOrder?: () => void
}

/** An added word set, as its card shows it. */
export type ReadyCard = Pick<ReadAloudDeck, "from" | "practice" | "context"> & {
  id: string
  title: string
  words: number
  lines: number
  level: number
}

/** TOPIK 2 · Grammar lens · 로맨스 · its title. */
const setLineOf = (card: ReadyCard): string =>
  [
    `TOPIK ${card.level}`,
    card.practice && LESSON_FEED_WORDS.practice[card.practice],
    card.context && setGenreKo(card.context.genre),
    card.title,
  ]
    .filter(Boolean)
    .join(" · ")

/**
 * A pick's outcome, shown on its card in place of what the card offers: done,
 * a problem, or a refusal because the phone is full, with its key (KEY1).
 */
export type StorageNote =
  | { tone: "done" | "problem"; text: string }
  | { tone: "full"; refusal: Refusal }

/** A note over the screen: a refusal for room says its key (KEY1). */
const NoteNotice = ({
  note,
  slot,
}: {
  note: StorageNote
  slot?: string
}): JSX.Element =>
  note.tone === "full" ? (
    <RefusalNotice
      tone="danger"
      refusal={note.refusal}
      saidProps={{ "data-slot": slot }}
    />
  ) : (
    <Notice
      key={note.text}
      tone={note.tone === "problem" ? "danger" : "neutral"}
      dismissible
    >
      <span data-slot={slot}>{note.text}</span>
    </Notice>
  )

const Heading = ({ children }: { children: string }): JSX.Element => (
  <h2 className="text-muted-foreground px-1 pt-2 text-xs font-medium tracking-wider uppercase">
    {children}
  </h2>
)

/**
 * A served drama as a card: its title, genres and premise. Mainly a seed for
 * the learner's own drama; it can also be played as it is.
 */
const Card = ({
  card,
  onSeed,
  onPlay,
}: {
  card: FeedCard
  onSeed: (card: FeedCard) => void
  onPlay: (key: string) => void
}): JSX.Element => (
  <FeedTile
    title={card.title}
    thumb={
      <FeedThumb
        kind="drama"
        genreKo={card.genres.map(koreanGenre).find(Boolean)}
      />
    }
    tags={[
      ...(card.level ? [{ label: `TOPIK ${card.level}` }] : []),
      ...card.genres.map((genre) => {
        const ko = koreanGenre(genre)
        return ko ? { label: ko, lang: "ko" } : { label: genre }
      }),
    ]}
    {...(card.premise ? { premise: card.premise } : {})}
  >
    <Button
      className="h-11 min-w-0 flex-1 gap-2 rounded-xl"
      aria-label={`Make my own from ${card.title}`}
      onClick={() => onSeed(card)}
    >
      <Sparkles className="size-4" /> Make my own
    </Button>
    <Button
      variant="outline"
      className="h-11 gap-2 rounded-xl"
      aria-label={`Play it: ${card.title}`}
      onClick={() => onPlay(card.key)}
    >
      <Play className="size-4" /> Play it
    </Button>
  </FeedTile>
)

/**
 * "Open … from storage": the system picker, then the file's text. Its read
 * is this card's, so leaving the list lets it go. What the text holds is the
 * caller's to judge, and `note` says what came of it. The card says what it
 * offers; the notices say what came of a pick ("Opening…" with Not now, a refusal,
 * what was added).
 */
const OpenFromStorage = ({
  title,
  offer,
  onText,
  hint,
  note = null,
}: {
  title: string
  /** What the card offers. */
  offer: string
  onText: (text: string) => void
  hint?: string
  note?: StorageNote | null
}): JSX.Element => {
  const { state, open, letGo } = useSceneFile()
  // The note standing when a read was let go: an earlier pick's, which the
  // let-go one must not read as, so it stays put away until a new one comes.
  const [letGoOf, setLetGoOf] = useState<StorageNote | null>(null)
  const name = useId()
  const about = useId()
  const where = useId()
  const told: StorageNote | null =
    state.kind === "failed"
      ? { tone: "problem", text: state.summary }
      : state.kind === "idle" && note !== letGoOf
        ? note
        : null
  return (
    <CardLink
      asChild
      className="focus-within:ring-ring relative min-h-16 shrink-0 cursor-pointer p-4 focus-within:ring-2"
    >
      <label>
        <FolderOpen className="text-primary size-6 shrink-0" />
        <CardLinkBody className="gap-0">
          <span id={name} className="block font-semibold">
            {title}
          </span>
          <span id={about} className="text-muted-foreground block text-sm">
            {offer}
          </span>
          {hint && (
            <span id={where} className="text-muted-foreground block text-xs">
              {hint}
            </span>
          )}
        </CardLinkBody>
        <WaitingNotice
          waiting={
            state.kind === "reading"
              ? waiting(OPENING, () => {
                  setLetGoOf(note)
                  letGo()
                })
              : null
          }
        >
          <span className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" /> {OPENING}
          </span>
        </WaitingNotice>
        {told !== null && <NoteNotice note={told} />}
        <input
          type="file"
          // Named by the title alone; the hint describes where to look.
          aria-labelledby={name}
          aria-describedby={hint ? `${about} ${where}` : about}
          className="sr-only"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            // The same file again is a new pick.
            event.currentTarget.value = ""
            if (file) open(file, onText)
          }}
        />
      </label>
    </CardLink>
  )
}

/** What a storage card says while the picked file is read (WT1). */
const OPENING = "Opening…"

const HANGUL = /[\uAC00-\uD7A3]/

/**
 * A scene or a drama the routine left, as a feed card: a scene offers each
 * of its sets as a session of its own, a drama plays.
 */
const RoutineTile = ({
  item,
  onOpen,
}: {
  item: LessonItem
  onOpen: (key: string, setId?: string) => void
}): JSX.Element => {
  const sizeId = useId()
  const genreKo = item.genre === undefined ? undefined : setGenreKo(item.genre)
  return (
    <FeedTile
      title={item.name}
      {...(HANGUL.test(item.name) ? { lang: "ko" } : {})}
      fresh={!item.opened}
      thumb={
        <FeedThumb
          kind={item.kind === "scene" ? "words" : "drama"}
          genreKo={genreKo}
        />
      }
      tags={[
        ...(item.level === undefined ? [] : [{ label: `TOPIK ${item.level}` }]),
        ...(item.kind === "drama" ? [{ label: "Drama" }] : []),
        ...(genreKo === undefined ? [] : [{ label: genreKo, lang: "ko" }]),
        ...(item.opened ? [{ label: LESSON_FEED_WORDS.opened }] : []),
        ...(item.onPhone ? [{ label: SET_WORDS.onThisPhone }] : []),
      ]}
      {...(item.premise ? { premise: item.premise } : {})}
    >
      {item.kind === "drama" ? (
        <Button
          className="h-11 min-w-0 flex-1 gap-2 rounded-xl"
          aria-label={`${LESSON_FEED_WORDS.play}: ${item.name}`}
          onClick={() => onOpen(item.key)}
        >
          <Play className="size-4" /> {LESSON_FEED_WORDS.play}
        </Button>
      ) : (
        item.sessions.map((session, at) => (
          <Button
            key={session.id}
            variant={at === 0 ? "default" : "outline"}
            data-slot="lesson-session"
            className="h-auto min-h-11 min-w-0 flex-1 flex-col gap-0 rounded-xl py-1.5"
            aria-label={`${LESSON_FEED_WORDS.practice[session.practice]}: ${item.name}`}
            aria-describedby={`${sizeId}-${at}`}
            onClick={() => onOpen(item.key, session.id)}
          >
            <span className="flex items-center gap-2">
              {session.practice === "lens" ? (
                <ScanSearch className="size-4" />
              ) : (
                <BookOpenText className="size-4" />
              )}
              {LESSON_FEED_WORDS.practice[session.practice]}
            </span>
            <span
              id={`${sizeId}-${at}`}
              className="text-xs font-normal opacity-80"
            >
              {session.opened
                ? `${session.size} · ${LESSON_FEED_WORDS.opened}`
                : session.size}
            </span>
          </Button>
        ))
      )}
    </FeedTile>
  )
}

/**
 * "From the routine": the first few, and a search over all of them once
 * there are more than that.
 */
const FromRoutine = ({
  items,
  isCut,
  note,
  onOpen,
  visit,
}: {
  items: ReadonlyArray<LessonItem>
  /** Home may keep older ones it didn't name. */
  isCut: boolean
  note: StorageNote | null
  onOpen: (key: string, setId?: string) => void
  visit: Visit | undefined
}): JSX.Element => {
  const [query, setQuery] = useState("")
  const shown = searchLessons(items, query)
  useShelf(
    visit,
    "routine",
    useMemo(() => routineOffers(shown), [shown])
  )
  const searching = query.trim() !== ""
  const status = searching
    ? shown.length === 0
      ? LESSON_FEED_WORDS.none(query)
      : LESSON_FEED_WORDS.found(shown.length)
    : items.length > shown.length
      ? LESSON_FEED_WORDS.more(shown.length, items.length)
      : ""
  return (
    <section
      aria-label={LESSON_FEED_WORDS.heading}
      className="flex flex-col gap-2"
    >
      <Heading>{LESSON_FEED_WORDS.heading}</Heading>
      {/* Kept while a query is held, so a level picked under it can clear it. */}
      {(items.length > FEED_FIRST || query !== "") && (
        <div role="search" className="relative">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            type="search"
            enterKeyHint="search"
            aria-label={LESSON_FEED_WORDS.search}
            placeholder={LESSON_FEED_WORDS.placeholder}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            className="h-11 rounded-xl pl-9"
          />
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {shown.map((item) => (
          <RoutineTile key={item.key} item={item} onOpen={onOpen} />
        ))}
      </ul>
      <p
        aria-live="polite"
        data-slot="routine-search-status"
        className="text-muted-foreground px-1 text-sm empty:hidden"
      >
        {[status, isCut ? LESSON_FEED_WORDS.newest : ""]
          .filter(Boolean)
          .join(" ")}
      </p>
      {note !== null && <NoteNotice note={note} slot="routine-note" />}
    </section>
  )
}

/**
 * A word set's card. One on this phone ("Ready for you") is marked new and
 * on this phone (KH5); one home keeps that left it ("Kept on home") is
 * neither.
 */
const ReadyCardButton = ({
  card,
  onOpen,
  onPhone = false,
}: {
  card: ReadyCard
  onOpen: (id: string) => void
  onPhone?: boolean
}): JSX.Element => (
  <li>
    <CardLink asChild className="min-h-16 p-4">
      <button type="button" onClick={() => onOpen(card.id)}>
        <BookOpenText className="text-primary size-6 shrink-0" />
        <CardLinkBody className="gap-0">
          <span className="block font-semibold">
            {setSize(card.practice, card.words, card.lines)}
            {onPhone && (
              <span className="text-primary ml-2 text-xs font-bold tracking-wider uppercase">
                New
              </span>
            )}
          </span>
          {onPhone && (
            <span
              data-slot="set-on-phone"
              className="text-muted-foreground flex items-center gap-1 text-xs"
            >
              <Smartphone className="size-3.5" aria-hidden />
              {SET_WORDS.onThisPhone}
            </span>
          )}
          <span className="text-muted-foreground block text-sm">
            {setLineOf(card)}
          </span>
          {card.context && (
            <span
              data-slot="ready-set-premise"
              className="text-muted-foreground block text-xs"
            >
              {card.context.premise}
            </span>
          )}
          {card.from && (
            <span
              data-slot="ready-set-from"
              className="text-muted-foreground block text-xs"
            >
              {`From ${card.from}`}
            </span>
          )}
        </CardLinkBody>
      </button>
    </CardLink>
  </li>
)

/** The tree pasted this session: it plays, and it can be let go. */
const PastedCard = ({
  title,
  lang,
  details: about,
  onPlay,
  forgetLabel,
  onForget,
}: {
  title: string
  lang?: string
  details: string
  onPlay: () => void
  forgetLabel: string
  onForget?: () => void
}): JSX.Element => (
  <div className="bg-card border-border flex min-h-16 items-stretch rounded-2xl border">
    <button
      type="button"
      onClick={onPlay}
      className="flex min-w-0 flex-1 items-center gap-3 p-4 text-left"
    >
      <span className="min-w-0 flex-1">
        <span lang={lang} className="block truncate font-semibold">
          {title}
        </span>
        <span className="text-muted-foreground mt-1 block text-xs">
          {about} · until this tab closes
        </span>
      </span>
    </button>
    {onForget && (
      <button
        type="button"
        aria-label={forgetLabel}
        onClick={onForget}
        className="text-muted-foreground flex w-12 shrink-0 items-center justify-center"
      >
        <X className="size-4" />
      </button>
    )}
  </div>
)

/**
 * The levels the list holds something at, and "All": picking one shows only
 * what is at that level. Only levels something is at are offered, so none
 * shows an empty list.
 */
const LevelFilter = ({
  held,
  only,
  onOnly,
}: {
  held: ReadonlyArray<{ level: number; count: number }>
  only: number | null
  onOnly: (level: number | null) => void
}): JSX.Element => {
  const chip = (checked: boolean): string =>
    cn(
      "h-9 shrink-0 rounded-full border px-3 text-sm font-semibold",
      checked
        ? "border-primary/40 bg-primary/15"
        : "border-border bg-card text-muted-foreground"
    )
  return (
    <div
      role="radiogroup"
      aria-label={LESSON_FEED_WORDS.levels}
      className="flex flex-wrap gap-1.5"
    >
      <button
        type="button"
        role="radio"
        aria-checked={only === null}
        onClick={() => onOnly(null)}
        className={chip(only === null)}
      >
        {LESSON_FEED_WORDS.all}
      </button>
      {held.map(({ level, count }) => (
        <button
          key={level}
          type="button"
          role="radio"
          aria-checked={only === level}
          aria-label={`TOPIK ${level}`}
          onClick={() => onOnly(level)}
          className={chip(only === level)}
        >
          {`TOPIK ${level}`}
          <span className="text-muted-foreground ml-1.5 text-xs font-normal">
            {count}
          </span>
        </button>
      ))}
    </div>
  )
}

/**
 * The handheld start screen: the dramas there are to step into, the
 * operator's served ones in the order they are served and one the learner's
 * own model wrote. With none served, writing one is the way in.
 */
export const MaterialList = ({
  level,
  onLevel,
  pastedTree = null,
  dramas,
  onPlay,
  onSeed,
  onSceneText,
  sceneFileHint,
  loading,
  error,
  onReload,
  onCreate,
  draftNotes = 0,
  keep,
  onReadAloud,
  addedSets = 0,
  readySets = [],
  onOpenSet,
  keptOnHome = [],
  onOpenFromHome,
  homeNote = null,
  away = false,
  onPhoneSets = addedSets,
  onSetText,
  setFileHint,
  setNote,
  fromRoutine = [],
  routineNamed = fromRoutine.length,
  routineNote = null,
  onOpenRoutine,
  routineStatus,
  onOrder,
  visit,
}: MaterialListProps): JSX.Element => {
  // The level shown alone; null shows every level.
  const [only, setOnly] = useState<number | null>(null)
  const dramaCards = dramas.map((item) => cardOf(item))
  // Only what is shown is counted, so no level offered shows nothing.
  const held = levelsHeld([
    ...(onOpenRoutine ? fromRoutine.map((item) => item.level) : []),
    ...(onReadAloud && onOpenSet ? readySets.map((card) => card.level) : []),
    ...(onReadAloud && onOpenFromHome
      ? keptOnHome.map((card) => card.level)
      : []),
    ...dramaCards.map((card) => card.level),
  ])
  // A level picked, then gone from the list (a new home's answer), shows all.
  // With no row to pick from, or a level picked then gone from the list (a
  // new home's answer), every level shows.
  const showing =
    held.length > 1 && held.some(({ level: at }) => at === only) ? only : null
  const atLevel = (at: number | undefined): boolean =>
    showing === null || at === showing
  const routineShown = fromRoutine.filter((item) => atLevel(item.level))
  const readyShown = readySets.filter((card) => atLevel(card.level))
  const homeShown = keptOnHome.filter((card) => atLevel(card.level))
  const dramasShown = dramaCards.filter((card) => atLevel(card.level))
  const readyOffers = useMemo(
    () =>
      onReadAloud && onOpenSet
        ? readyShown.map((card) => readySetOffer(card.id))
        : null,
    [onReadAloud, onOpenSet, readyShown]
  )
  useShelf(visit, "ready", readyOffers)
  return (
    <div
      data-slot="topik-material-list"
      data-scroll-intent="long-form"
      className={
        // scroll-intent: long-form — the catalogue is as long as the library;
        // a list a thumb scrolls is the phone's native way to browse one.
        "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
      }
    >
      {held.length > 1 && (
        <LevelFilter
          held={held}
          only={showing}
          onOnly={(next) => {
            setOnly(next)
            if (next !== null) onLevel(next)
          }}
        />
      )}

      {routineStatus}

      {onOrder && (
        <CardLink asChild className="min-h-16 shrink-0 p-4">
          <button type="button" data-slot="portion-entry" onClick={onOrder}>
            <PortionMark
              portion="meal"
              className="text-primary size-7 shrink-0"
            />
            <CardLinkBody className="gap-0">
              <span className="block font-semibold">{PORTION_WORDS.title}</span>
              <span className="text-muted-foreground block text-sm">
                {PORTION_WORDS.entryDetails}
              </span>
            </CardLinkBody>
          </button>
        </CardLink>
      )}

      {onOpenRoutine && routineShown.length > 0 && (
        <FromRoutine
          items={routineShown}
          isCut={routineNamed >= HOME_NAMES_NEWEST}
          note={routineNote}
          onOpen={onOpenRoutine}
          visit={visit}
        />
      )}

      {onReadAloud && onOpenSet && readyShown.length > 0 && (
        <section aria-label="Ready for you" className="flex flex-col gap-2">
          <Heading>Ready for you</Heading>
          <ul className="flex flex-col gap-2">
            {readyShown.map((card) => (
              <ReadyCardButton
                key={card.id}
                card={card}
                onOpen={onOpenSet}
                onPhone
              />
            ))}
          </ul>
        </section>
      )}

      {onReadAloud && away && (
        // Said over the list, never in it (HS1): home going quiet is not
        // something the person asked for, so nothing below it moves.
        <Notice dismissible>
          <span data-slot="read-aloud-away" className="flex items-start gap-2">
            <Smartphone className="mt-0.5 size-4 shrink-0" aria-hidden />
            {SET_WORDS.away}
          </span>
        </Notice>
      )}

      {onReadAloud && onOpenFromHome && homeShown.length > 0 && (
        <section
          aria-label={SET_WORDS.keptOnHome}
          className="flex flex-col gap-2"
        >
          <Heading>{SET_WORDS.keptOnHome}</Heading>
          <p className="text-muted-foreground px-1 text-sm">
            {SET_WORDS.keptOnHomeDetail}
          </p>
          <ul className="flex flex-col gap-2">
            {homeShown.map((card) => (
              <ReadyCardButton
                key={card.id}
                card={card}
                onOpen={onOpenFromHome}
              />
            ))}
          </ul>
          {homeNote !== null && <NoteNotice note={homeNote} slot="home-note" />}
        </section>
      )}

      {onReadAloud && onSetText && (
        <OpenFromStorage
          title="Open new words from storage"
          offer="A word set your agent saved, from your drive or this phone."
          onText={onSetText}
          hint={setFileHint}
          note={setNote}
        />
      )}

      {onCreate && (
        <CardLink asChild className="min-h-16 shrink-0 p-4">
          <button type="button" onClick={onCreate}>
            <Sparkles className="text-muted-foreground size-5 shrink-0" />
            <CardLinkBody className="gap-0">
              <span className="block font-semibold">
                {draftNotes > 0
                  ? "Continue your scene"
                  : "Write your own drama"}
              </span>
              <span className="text-muted-foreground block text-sm">
                {draftNotes > 0
                  ? `${draftNotes} voice note${draftNotes === 1 ? "" : "s"} so far. Share them with the prompt, or let the scene go, to start another.`
                  : "Your model writes it from the app's prompt, and the app checks it. It lasts this session."}
              </span>
            </CardLinkBody>
          </button>
        </CardLink>
      )}

      {onReadAloud && addedSets === 0 && (
        <div
          data-slot="read-aloud-empty"
          className="bg-card border-border flex min-h-16 shrink-0 items-center gap-3 rounded-2xl border p-4"
        >
          <BookOpenText className="text-muted-foreground size-6 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Read aloud</span>
            <span className="text-muted-foreground block text-sm">
              Nothing to read yet. Open new words from storage, above.
            </span>
          </span>
        </div>
      )}

      {onReadAloud && addedSets > 0 && (
        <CardLink asChild className="min-h-16 shrink-0 p-4">
          <button type="button" onClick={onReadAloud}>
            <BookOpenText className="text-primary size-6 shrink-0" />
            <CardLinkBody className="gap-0">
              <span className="block font-semibold">Read aloud</span>
              <span className="text-muted-foreground block text-sm">
                Read words and sentences aloud, then hear them. It runs by
                itself.
              </span>
              <span
                data-slot="read-aloud-card-level"
                className="text-muted-foreground mt-1 block text-xs"
              >
                {level > readAloudLevelFor(level)
                  ? `TOPIK ${readAloudLevelFor(level)}, the highest it reads`
                  : `TOPIK ${level}`}
                {` · ${SET_WORDS.onPhone(onPhoneSets, CONTENT_CACHES.wordSets.cap)}`}
              </span>
            </CardLinkBody>
          </button>
        </CardLink>
      )}

      {pastedTree && (
        <section
          aria-label="Pasted this session"
          className="flex flex-col gap-2"
        >
          <Heading>Pasted this session</Heading>
          <PastedCard
            title={titleOf(pastedTree.lesson)}
            lang="ko"
            details={`Drama · TOPIK ${pastedTree.lesson.level}`}
            onPlay={pastedTree.onPlay}
            forgetLabel="Forget this drama"
            onForget={pastedTree.onForget}
          />
          {keep}
        </section>
      )}

      {onSceneText && (
        <OpenFromStorage
          title="Open a scene from storage"
          offer="A drama your model or agent saved, from your drive or this phone."
          onText={onSceneText}
          hint={sceneFileHint}
        />
      )}

      {dramasShown.length > 0 && (
        <section aria-label="Dramas" className="flex flex-col gap-2">
          <Heading>Start from a drama</Heading>
          <ul className="flex flex-col gap-2">
            {dramasShown.map((card) => (
              <Card
                key={card.key}
                card={card}
                onSeed={(card) => onSeed(seedOf(card))}
                onPlay={onPlay}
              />
            ))}
          </ul>
        </section>
      )}

      {loading && (
        <Notice>
          <span className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" /> Loading this week&apos;s
            dramas...
          </span>
        </Notice>
      )}

      {error && (
        <Notice
          key={error}
          tone="danger"
          dismissible
          action={{ label: "Try again", onClick: onReload }}
        >
          {error}
        </Notice>
      )}

      {!loading && !error && dramas.length === 0 && (
        <p className="text-muted-foreground py-8 text-center text-sm">
          No dramas this week yet.
        </p>
      )}
    </div>
  )
}
