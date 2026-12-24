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
import { useEffect, useState, useSyncExternalStore } from "react"
import type { HomeWord } from "@some-ui/core-utils"
import {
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
import { useQuery } from "@tanstack/react-query"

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
import { waitingFeeds } from "@/lib/episode-feedback/home"
import type { HomeNotesOutcome } from "@/lib/episode-feedback/home-query"
import {
  episodeNotesMoved,
  homeNotesQuery,
  notesAnswered,
} from "@/lib/episode-feedback/home-query"
import type { Feed } from "@/lib/feeds"
import { libraryTakes } from "@/lib/library-takes"
import { phoneWasBusy } from "@/lib/phone-busy"
import { FEED_FACTS } from "@/lib/studio-index"
import { CardRoute } from "@/components/card-route"

const WORDS = FEEDBACK_WORDS

/** Every note kept on this phone, oldest first. */
const useEpisodeNotes = (): ReadonlyArray<Note> =>
  useSyncExternalStore(episodeFeedback.subscribe, episodeFeedback.getSnapshot)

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
  const notes = notesOn(useEpisodeNotes(), feed, episode)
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
        <Notice key={kept} onDismiss={() => setKept(0)}>
          {WORDS.keptHere}
        </Notice>
      )}
      <p className="text-muted-foreground text-sm">
        {WORDS.onThis(notes.length)}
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

/** What home has said of a note. */
type Word = (note: Note) => HomeWord

/**
 * What the page says of home, above the notes, when it can't list them all:
 * of a home that keeps some feeds' notes, the feeds of `notes` it doesn't yet.
 */
function homeLine(
  read: HomeNotesOutcome | undefined,
  failed: unknown,
  notes: ReadonlyArray<Note>
): string | null {
  if (failed !== null)
    return phoneWasBusy(failed) ? WORDS.home.busy : WORDS.home.away
  if (read === undefined) return null
  if (read.kind !== "read") return WORDS.home[read.kind]
  const waiting = waitingFeeds(read.notYet, notes)
  return waiting.length === 0
    ? null
    : WORDS.home.notYet(waiting.map((feed) => FEED_FACTS[feed].name))
}

/**
 * Studio's Feedback page's body: every note, the newest first, each with
 * where it is, or `none` when there is none.
 */
export const FeedbackNotes = ({ none }: { none: string }): JSX.Element => {
  const notes = useEpisodeNotes()
  // Home answering for a note on the lane's run: its place moves.
  useSyncExternalStore(
    episodeNotesMoved.subscribe,
    episodeNotesMoved.getSnapshot
  )
  const home = useQuery(homeNotesQuery)
  if (notes.length === 0)
    return <p className="text-muted-foreground text-sm">{none}</p>
  const answered = notesAnswered()
  const storedAt =
    home.data?.kind === "read" ? home.data.storedAt : new Map<string, string>()
  const word: Word = ({ id, feed }) => {
    const at = storedAt.get(id)
    if (at !== undefined) return { says: "has", since: at }
    // Not known yet: never said as only on this phone (PO1).
    if (answered === null) return { says: "unread" }
    // Home read it back when it was sent; its list wasn't read just now.
    if (answered.held.has(id)) return { says: "has", since: null }
    if (answered.refused.has(id)) return { says: "refused", because: null }
    const kind = home.data?.kind
    if (kind === "unpaired") return { says: "not-yet", until: "paired" }
    const waits =
      kind === "older" ||
      (home.data?.kind === "read" && home.data.notYet.has(feed))
    return waits ? { says: "not-yet", until: "newer-home" } : { says: "going" }
  }
  const line = homeLine(home.data, home.error, notes)
  return (
    <>
      <p className="text-muted-foreground text-sm">{WORDS.kept}</p>
      {line !== null && <p className="text-sm">{line}</p>}
      <FeedbackList notes={notes} word={word} />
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

/** Where a note is: this phone keeps every one (`HOME_KINDS`' `episodeNotes`). */
const NotePlace = ({ word }: { word: HomeWord }): JSX.Element => {
  const place = placeOf(word, true, () => "every")
  // oxlint-disable-next-line react/purity -- the clock read at render on purpose; Oxlint's port counts `new Date()`, which eslint-plugin-react-hooks did not (C2193)
  const today = dayOf(new Date())
  const why = placeWhy(place, (at) => WORDS.day(at, today))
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
  word,
}: {
  notes: ReadonlyArray<Note>
  word: Word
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
          <NotePlace word={word(note)} />
        </NoteCard>
      </li>
    ))}
  </ul>
)
