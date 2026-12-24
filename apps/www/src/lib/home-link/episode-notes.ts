/**
 * The notes left on the feeds' episodes, going home (SFEED6, #2745;
 * paulgsc/server `handlers::episode_notes`): each note kept on this phone
 * (`lib/episode-feedback`) goes home once, by one `PUT /feeds/:feed/notes/:id`
 * of the note as the phone keeps it, over the voice lane's `send`
 * (`./voice-run`'s `sendVoice`), after the lane's notes have gone, so a
 * spoken note's take is on home first. This module makes no request of its
 * own, and lets nothing on the phone go: the note stays kept there.
 *
 * What home holds is remembered per pairing in `./sent` (`episodeNotes`). A
 * note never changes once kept, so its id is enough. Home's answers, as
 * `./keyed-send` reads them:
 *
 * - `200` carrying the note back, the same one, its spoken take included:
 *   held;
 * - `409` naming notes: a spoken note's take home doesn't hold yet, so the
 *   note waits and goes on a later run, once its take has;
 * - `409` (a different note under the same id) or `422`: refused, kept on
 *   the phone, and not offered again until home is another version (RFA1),
 *   said to the native log;
 * - `404`: a home that doesn't keep notes on that feed's episodes yet, so
 *   that feed's notes wait (the other feeds' still go), said to the native
 *   log once a launch;
 * - `401`: home no longer knows this phone, and the run ends there;
 * - anything else leaves that note waiting, and the others go (ITEM1 and,
 *   for the other feeds', STEP1; core-utils' `each-in-turn` and `steps`).
 */
import type {
  HomeCall,
  HomeExchanged,
  KeyedStorage,
  Turns,
} from "@some-ui/core-utils"
import { createTurns, inSteps, isRecord, jsonOf } from "@some-ui/core-utils"

import type { Note } from "@/lib/episode-feedback"
import { episodeFeedback } from "@/lib/episode-feedback"
import { FEEDS } from "@/lib/feeds"
import { movesSignal } from "@/lib/moves"

import type { KeyedSend } from "./keyed-send"
import { sendKeyed, untakenTold } from "./keyed-send"
import type { Pairing } from "./model"
import { refusedAgain } from "./refused-again"
import type { Sent } from "./sent"
import { readSent, rememberSent, heldUnder } from "./sent"

/** How home answered for one note, as `sent.episodeNotes` remembers it. */
type Answered = "held" | "refused"

const notesMoves = movesSignal()

/**
 * What moves when home comes to hold a note, or refuses one: the voice
 * lane's record and the Feedback page listen to it.
 */
export const episodeNotesMoved = notesMoves.moves

// What another version of home refused waits again (RFA1).
refusedAgain.subscribe(notesMoves.moved)

const notePath = (note: Note): string =>
  `/feeds/${note.feed}/notes/${encodeURIComponent(note.id)}`

/** Whether a `200`'s body carries back the note that was sent. */
function carriesBack(body: string, note: Note): boolean {
  const answer = jsonOf(body)
  if (!isRecord(answer) || !isRecord(answer.note)) return false
  const held = answer.note
  return (
    (answer.change === "added" || answer.change === "unchanged") &&
    held.id === note.id &&
    held.feed === note.feed &&
    held.episode === note.episode &&
    held.atMs === note.atMs &&
    Array.isArray(held.categories) &&
    held.categories.join() === note.categories.join() &&
    held.writtenAt === note.writtenAt &&
    (held.take ?? null) === (note.take ?? null)
  )
}

/** Home not taking a note, said to the native log. */
const untaken = untakenTold("Episode notes (send to home)", {
  unkept:
    "Home doesn't keep notes on some episodes yet, so those wait on this phone until it runs a newer version.",
  refused: "Home didn't take a note on an episode, so it stays on this phone.",
})

/** What a run needs: the notes to send, and where to remember home's answers. */
export type EpisodeNotesPort = {
  readonly going: () => ReadonlyArray<Note>
  readonly answered: (answered: Answered, note: Note) => void
}

/** Each feed, and whose turn it is among its notes. */
const FEED_TURNS = FEEDS.map((feed) => ({
  feed,
  turns: createTurns(Infinity),
}))

/** How a note goes home, and where home's answer is kept (`./keyed-send`). */
const notesSent = (port: EpisodeNotesPort, turns: Turns): KeyedSend<Note> => ({
  turns,
  what: "a note on an episode",
  path: notePath,
  body: (note) => JSON.stringify(note),
  kept: carriesBack,
  answered: (note, answer): void => {
    if (answer.kind !== "missing") port.answered(answer.kind, note)
  },
  untaken: (note, status): void => {
    untaken(note.id, status)
  },
})

/**
 * Sends each note `port` names, a feed at a time and oldest first within
 * it but those home failed at, and says how the run ended.
 */
export async function sendEpisodeNotes(
  port: EpisodeNotesPort,
  send: HomeCall
): Promise<HomeExchanged> {
  const going = port.going()
  return inSteps(
    FEED_TURNS.map(
      ({ feed, turns }) =>
        () =>
          sendKeyed(
            going.filter((note) => note.feed === feed),
            notesSent(port, turns),
            send
          )
    )
  )
}

/** The kept notes home has answered for under `pairing` neither way yet. */
const unanswered = (sent: Sent): ReadonlyArray<Note> =>
  episodeFeedback
    .getSnapshot()
    .filter((note) => !(note.id in sent.episodeNotes))

/**
 * The notes kept on this phone as a run under `pairing` sends them,
 * remembering home's answers in `storage`. Each answer is remembered onto
 * the record as it stands then, since the drain writes the same record.
 */
export function phoneEpisodeNotes(
  storage: KeyedStorage | null,
  pairing: string
): EpisodeNotesPort {
  return {
    going: () => unanswered(readSent(storage, pairing)),
    answered: (answered, note): void => {
      rememberSent(storage, readSent(storage, pairing), {
        episodeNotes: { [note.id]: answered },
      })
      notesMoves.moved()
    },
  }
}

/**
 * The notes home doesn't hold yet under `pairing`, holds, and refused, for
 * the lane's count and the Feedback page.
 */
export function episodeNotesWaiting(
  storage: KeyedStorage | null,
  pairing: Pairing
): {
  readonly waiting: number
  readonly held: ReadonlySet<string>
  readonly refused: ReadonlySet<string>
} {
  const notes = episodeFeedback.getSnapshot()
  const known = heldUnder(storage, pairing)
  if (known === null)
    return { waiting: notes.length, held: new Set(), refused: new Set() }
  const sent = known.episodeNotes
  const ids = (answered: Answered): ReadonlySet<string> =>
    new Set(notes.filter((n) => sent[n.id] === answered).map((n) => n.id))
  return {
    waiting: notes.filter((note) => !(note.id in sent)).length,
    held: ids("held"),
    refused: ids("refused"),
  }
}
