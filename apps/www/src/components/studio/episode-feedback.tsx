/**
 * Feedback on an episode (SFEED6, #2745): under an episode's video, "Leave a
 * note here" catches the moment the video stands at and offers decision 7's
 * fixed categories, and a spoken part recorded on the library desk through
 * the take pattern (`TakeList`); Studio's Feedback page lists every note
 * kept. Reads `lib/episode-feedback`'s snapshot and the desk's, and steps
 * the pure draft; every word is its table's. Phone build only
 * (`build.paths.ts`).
 */
import type { JSX, ReactNode } from "react"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import type { HomeWord } from "@some-ui/core-utils"
import {
  assertNever,
  dayOf,
  listed,
  placeOf,
  placeSaid,
  placeWhy,
} from "@some-ui/core-utils"
import {
  Button,
  Notice,
  RefusalNotice,
  TakeList,
  useTakePattern,
} from "@some-ui/shared"
import type { LibraryPhone } from "@some-ui/soundbites"

import { hasAudience } from "@/lib/build-profile"
import { FEED_WORDS } from "@/lib/call-videos"
import type { Category, HeldPlayer, Note } from "@/lib/episode-feedback"
import {
  CATEGORY_WORDS,
  DESTINATION_WORDS,
  destinationsOf,
  episodeFeedback,
  FEEDBACK_WORDS,
  keepable,
  noteOf,
  notesOn,
  SAID,
  SHOWN,
  spokenLine,
  spokenTakeOf,
} from "@/lib/episode-feedback"
import type { EveryNote } from "@/lib/episode-feedback/home"
import { everyNote, waitingFeeds } from "@/lib/episode-feedback/home"
import type { NotesEnd } from "@/lib/episode-feedback/home-notes"
import {
  episodeNotesMoved,
  homeNotes,
  notesAnswered,
  notesPairing,
  unshownOn,
  wasHeard,
  watchNotes,
} from "@/lib/episode-feedback/home-notes"
import type { Feed } from "@/lib/feeds"
import { FEEDS } from "@/lib/feeds"
import { libraryTakes } from "@/lib/library-takes"
import { FEED_FACTS } from "@/lib/studio-index"
import { CardRoute } from "@/components/card-route"

const WORDS = FEEDBACK_WORDS

/**
 * Every note the owner left, on this phone or another, oldest first; asked
 * of home as the screen opens, as the app comes back and on a drag down.
 */
function useEveryNote(): EveryNote & {
  /** How many more home gave on an episode, or on any, than can be shown here. */
  readonly unshown: (on?: { feed: Feed; episode: string }) => number
} {
  const own = useSyncExternalStore(
    episodeFeedback.subscribe,
    episodeFeedback.getSnapshot
  )
  const { held } = useSyncExternalStore(homeNotes.subscribe, homeNotes.docs)
  const end = useSyncExternalStore(homeNotes.subscribe, homeNotes.ended)
  useEffect(watchNotes, [])
  return useMemo(
    () => ({
      ...everyNote(own, held),
      unshown: (on) => unshownOn(end, held, own, on),
    }),
    [own, held, end]
  )
}

const Choices = ({
  label,
  categories,
  picked,
  onToggle,
}: {
  label: string
  categories: ReadonlyArray<Category>
  picked: ReadonlyArray<Category>
  onToggle: (category: Category) => void
}): JSX.Element => (
  <fieldset className="flex flex-col gap-2">
    <legend className="text-sm font-medium">{label}</legend>
    <div className="flex flex-wrap gap-2">
      {categories.map((category) => {
        const on = picked.includes(category)
        return (
          <Button
            key={category}
            size="sm"
            variant={on ? "default" : "outline"}
            aria-pressed={on}
            onClick={() => onToggle(category)}
          >
            {CATEGORY_WORDS[category]}
          </Button>
        )
      })}
    </div>
  </fieldset>
)

/**
 * The open note's spoken part: its takes on the library desk, answering
 * the note's own line. When the note closes, a take under way is kept and
 * one of its takes playing stops.
 */
const SpokenPart = ({
  id,
  phone,
}: {
  id: string
  phone: LibraryPhone
}): JSX.Element => {
  const { takes, noRoom } = useSyncExternalStore(
    phone.subscribe,
    phone.getSnapshot
  )
  const line = spokenLine(id)
  useEffect(
    () => (): void => {
      const { answers, playback } = phone.pattern.getSnapshot()
      const playing =
        playback.kind !== "quiet" &&
        phone
          .getSnapshot()
          .takes.some(
            (take) => take.id === playback.id && take.answers === line
          )
      if (answers === line || playing) phone.pattern.leave()
    },
    [phone, line]
  )
  return (
    <div className="flex flex-col gap-2">
      <TakeList
        fullPage="sendHome"
        pattern={phone.pattern}
        answers={line}
        takes={takes}
        label={WORDS.say}
        full={noRoom === null ? undefined : WORDS.sayNoRoom[noRoom]}
      />
      <p className="text-muted-foreground text-xs">{WORDS.sayLine}</p>
    </div>
  )
}

/**
 * The note control under `feed`'s episode `episode`, whose video `player`
 * moves, and holds at the note's moment while it is open (NM1).
 */
export const EpisodeNote = ({
  feed,
  episode,
  player,
}: {
  feed: Feed
  episode: string
  player: HeldPlayer
}): JSX.Element => {
  const { draft } = useSyncExternalStore(player.subscribe, player.getSnapshot)
  const [kept, setKept] = useState(0)
  const every = useEveryNote()
  const notes = notesOn(every.notes, feed, episode)
  const end = useSyncExternalStore(homeNotes.subscribe, homeNotes.ended)
  const phone = libraryTakes()
  // A take under way: the note waits for it, so it can name it.
  const recording = useTakePattern(phone.pattern).take.kind !== "idle"
  const keep = (): void => {
    if (draft.kind !== "open") return
    const take = spokenTakeOf(phone.getSnapshot().takes, draft.id)
    const note = noteOf(draft, { feed, episode }, { now: new Date(), take })
    if (note === null) return
    const came = episodeFeedback.keep(note)
    player.note({ type: "kept", came })
    if (came === "kept") setKept((n) => n + 1)
  }
  return (
    <div className="flex flex-col gap-2">
      {kept > 0 && (
        <Notice key={kept} passing onDismiss={() => setKept(0)}>
          {WORDS.keptHere}
        </Notice>
      )}
      <p className="text-muted-foreground text-sm">
        {WORDS.onThis(
          notes.length,
          every.unshown({ feed, episode }),
          wasHeard(end, feed)
        )}
      </p>
      {draft.kind === "closed" ? (
        <Button size="sm" variant="outline" onClick={player.noteHere}>
          {WORDS.leave}
        </Button>
      ) : (
        <section className="flex flex-col gap-3 rounded-lg border p-3">
          <div>
            <h3 className="font-medium">{WORDS.at(draft.atMs)}</h3>
            <p className="text-muted-foreground text-xs">{WORDS.held}</p>
          </div>
          <p className="text-muted-foreground text-sm">{WORDS.pick}</p>
          <Choices
            label={WORDS.said}
            categories={SAID}
            picked={draft.picked}
            onToggle={(category) => player.note({ type: "toggled", category })}
          />
          <Choices
            label={WORDS.shown}
            categories={SHOWN}
            picked={draft.picked}
            onToggle={(category) => player.note({ type: "toggled", category })}
          />
          <SpokenPart id={draft.id} phone={phone} />
          {draft.refused === "full" ? (
            <RefusalNotice
              tone="danger"
              dismissible={false}
              refusal={{
                said: WORDS.refused.full,
                wayOut: { kind: "none", why: WORDS.refused.fullWhy },
              }}
            />
          ) : draft.refused !== null ? (
            <Notice key={draft.refused} tone="danger">
              {WORDS.refused[draft.refused]}
            </Notice>
          ) : null}
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={!keepable(draft, "episode", false) || recording}
              onClick={keep}
            >
              {WORDS.keep}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => player.note({ type: "cancelled" })}
            >
              {WORDS.cancel}
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}

/** What home has said of a note, and whether this phone keeps it itself. */
type Known = (note: Note) => {
  readonly word: HomeWord
  readonly isOwn: boolean
}

/** The feeds the last read passed over because home keeps no notes on them yet. */
const notYetIn = (end: NotesEnd | null): ReadonlySet<Feed> =>
  new Set(
    (end?.passed ?? []).flatMap(({ page, kind }) =>
      kind === "older" ? [page] : []
    )
  )

/**
 * What the page says of home, above the notes, when it can't list them all:
 * of a home that keeps some feeds' notes, the feeds of `notes` it doesn't yet.
 */
function homeLine(
  end: NotesEnd | null,
  notes: ReadonlyArray<Note>
): string | null {
  if (end === null) return null
  switch (end.kind) {
    case "unpaired":
    case "older":
    case "away":
    case "busy": {
      return WORDS.home[end.kind]
    }
    case "unreadable": {
      return WORDS.home.away
    }
    case "read": {
      if (end.passed.some(({ kind }) => kind === "unreadable"))
        return WORDS.home.away
      const notYet = notYetIn(end)
      if (notYet.size === FEEDS.length) return WORDS.home.older
      const waiting = waitingFeeds(notYet, notes)
      return waiting.length === 0
        ? null
        : WORDS.home.notYet(waiting.map((feed) => FEED_FACTS[feed].name))
    }
    default: {
      return assertNever(end.kind)
    }
  }
}

/** What it says of home where there is no note to show; null where `homeLine`'s stands. */
function emptyLine(end: NotesEnd | null): string | null {
  if (end === null) return null
  switch (end.kind) {
    case "unpaired":
    case "away":
    case "busy": {
      return WORDS.noneHere[end.kind]
    }
    case "unreadable": {
      return WORDS.noneHere.away
    }
    case "read": {
      return wasHeard(end) ? null : WORDS.noneHere.away
    }
    case "older": {
      return null
    }
    default: {
      return assertNever(end.kind)
    }
  }
}

/**
 * Studio's Feedback page's body: every note, the newest first, each with
 * where it is, or `none` when there is none.
 */
export const FeedbackNotes = ({ none }: { none: string }): JSX.Element => {
  const { notes, storedAt, unshown } = useEveryNote()
  const more = unshown()
  const end = useSyncExternalStore(homeNotes.subscribe, homeNotes.ended)
  // Home answering for a note on the lane's run: its place moves.
  useSyncExternalStore(
    episodeNotesMoved.subscribe,
    episodeNotesMoved.getSnapshot
  )
  // The pairing read since: what home holds of each is known then (PO1).
  useSyncExternalStore(notesPairing.subscribe, notesPairing.getSnapshot)
  const line = homeLine(end, notes)
  if (notes.length === 0) {
    // None is said only once home was heard, or there is no home to ask.
    const isKnown = wasHeard(end)
    const said = isKnown ? null : (line ?? WORDS.reading)
    // "What the phone last knew" is said of something under it alone.
    const why = more === 0 ? (emptyLine(end) ?? said) : said
    return (
      <div className="text-muted-foreground flex flex-col gap-2 text-sm">
        {isKnown && more === 0 && <p>{none}</p>}
        {why !== null && <p>{why}</p>}
        {more > 0 && <p>{WORDS.more(more)}</p>}
      </div>
    )
  }
  const answered = notesAnswered()
  const notYet = notYetIn(end)
  const own = new Set(episodeFeedback.getSnapshot().map(({ id }) => id))
  const wordOf = ({ id, feed }: Note): HomeWord => {
    const at = storedAt.get(id)
    if (at !== undefined) return { says: "has", since: at }
    // Not known yet: never said as only on this phone (PO1).
    if (answered === null) return { says: "unread" }
    // Home read it back when it was sent; its list wasn't read just now.
    if (answered.held.has(id)) return { says: "has", since: null }
    if (answered.refused.has(id)) return { says: "refused", because: null }
    if (end?.kind === "unpaired") return { says: "not-yet", until: "paired" }
    return end?.kind === "older" || notYet.has(feed)
      ? { says: "not-yet", until: "newer-home" }
      : { says: "going" }
  }
  return (
    <>
      <p className="text-muted-foreground text-sm">{WORDS.kept}</p>
      {line !== null && <p className="text-sm">{line}</p>}
      {more > 0 && <p className="text-sm">{WORDS.more(more)}</p>}
      <FeedbackList
        notes={notes}
        known={(note) => ({ word: wordOf(note), isOwn: own.has(note.id) })}
      />
    </>
  )
}

/** One note's card, opening its episode where the build carries the page (A3). */
const NoteCard = ({
  note,
  children,
}: {
  note: Note
  children: ReactNode
}): JSX.Element =>
  hasAudience("apk") ? (
    <CardRoute
      to="/journal/episodes/$feed/$key"
      params={{ feed: note.feed, key: note.episode }}
      search={{ at: note.atMs }}
    >
      {children}
    </CardRoute>
  ) : (
    <div className="bg-card border-border/60 flex flex-col gap-1 rounded-2xl border px-4 py-3">
      {children}
    </div>
  )

/**
 * Where a note is: this phone keeps every one left on it (`HOME_KINDS`'
 * `episodeNotes`), and another phone's shows here from home's.
 */
const NotePlace = ({ word, isOwn }: ReturnType<Known>): JSX.Element => {
  const place = placeOf(word, isOwn, () => "every")
  // oxlint-disable-next-line react/purity -- the clock read at render on purpose; Oxlint's port counts `new Date()`, which eslint-plugin-react-hooks did not (C2193)
  const today = dayOf(new Date())
  const day = (at: string): string => WORDS.day(at, today)
  // `placeWhy` says where a recording plays; a note is read here either way.
  const why =
    place.at !== "home"
      ? placeWhy(place, day)
      : place.since === null
        ? null
        : WORDS.homeSince(day(place.since))
  return (
    <span className="text-muted-foreground text-xs">
      {placeSaid(place)}
      {why === null ? null : ` · ${why}`}
    </span>
  )
}

/**
 * Every note, newest first, each opening its episode at its moment (EDGES,
 * #3981), as a take's row in My data does (C2701).
 */
export const FeedbackList = ({
  notes,
  known,
}: {
  notes: ReadonlyArray<Note>
  known: Known
}): JSX.Element => (
  <ul className="flex flex-col gap-2">
    {[...notes].reverse().map((note) => (
      <li key={note.id}>
        <NoteCard note={note}>
          <span className="text-base font-extrabold">
            {FEED_FACTS[note.feed].name} ·{" "}
            {FEED_WORDS[note.feed].label(note.episode)}
          </span>
          <span className="text-sm">
            {WORDS.at(note.atMs)}:{" "}
            {listed(note.categories.map((c) => CATEGORY_WORDS[c]))}
          </span>
          <span className="text-muted-foreground text-sm">
            {WORDS.goes}:{" "}
            {listed(
              destinationsOf(note.categories).map((d) => DESTINATION_WORDS[d])
            )}
          </span>
          {note.take !== undefined && (
            <span className="text-muted-foreground text-sm">
              {WORDS.spoken}
            </span>
          )}
          <NotePlace {...known(note)} />
        </NoteCard>
      </li>
    ))}
  </ul>
)
