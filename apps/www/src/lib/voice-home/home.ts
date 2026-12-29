/**
 * One exchange with home for the voice notes waiting to go (LA13): each
 * note copied for home, oldest first, as its own request
 * (`PUT /voice-notes/:id?of=&ref=&at=`, the audio as the body; paulgsc/server
 * `handlers::voice`). Over a `send` port the home link hands in
 * (`lib/home-link/voice`), so this module makes no request of its own.
 *
 * Home answers with the note it holds and its SHA-256; a note counts as
 * home's only once that hash is the phone's. A replay is answered
 * `unchanged`, so a note sent twice leaves one note on home. A `409` (other
 * audio under that id) or a `422` naming the note's fields is a refusal,
 * kept, and sent again only when asked or once home changes (VO4). A `422` naming only the body means the bytes
 * did not arrive (Android 7's native request sends none): not the note's
 * fault, so it ends the exchange and the note waits.
 * A `409` coded `deleted_for_good` is let go instead (`DeletedPort`, LA23).
 *
 * **VO1 (promise): a note home fails on holds back no note behind it.**
 * - _Claim:_ in `exchangeVoice`, a note home answers otherwise (a status
 *   the link hands back other than `401`, `429` or a `422` naming only the
 *   body, each of which ends the exchange at once; another hash; an answer
 *   it can't read) waits, and the exchange goes on to the next note; only
 *   a second such answer with no note held between them, home's trouble
 *   rather than the note's, ends it. The exchange then ends failed with
 *   the first such answer, so the run is asked again as before, and that
 *   run sends the notes home failed on last (ITEM1, core-utils'
 *   `each-in-turn`), so two of them never hold back the rest for good.
 * - _Family:_ the order of answers across the waiting notes (held, refused,
 *   let go, failing, one after another in any interleaving) × home's answer
 *   to a failing note (a status but `401`, `429` or a body-only `422`,
 *   another hash, an unreadable body) × the runs of one page load.
 * - _Proof:_ the "VO1" tests in `__tests__/home.test.ts`: a failing note
 *   ahead of held ones, failures interleaved with held notes, two in a row,
 *   and the note behind those on the next run,
 *   two with only a refused or let-go note between them, an unreadable
 *   answer ahead of a held note, another hash among held
 *   notes, which failure is reported, a `429` ending it at once, and a
 *   `429` or body-only `422` after a failure reporting the failure; and in
 *   `home-link/__tests__/voice-send.test.ts`, the next run over a port made
 *   anew, as each run makes it.
 * - _Tolerance:_ two failing notes with no held note between them hold back
 *   the notes behind them for that run, so a home that is down costs one
 *   extra request, not one per note; the order is a page load's, as ITEM1's
 *   is. What the run sends after the notes goes either way (STEP1,
 *   core-utils' `steps`), but Drive's word, which lets takes go, waits for a
 *   run whose notes all go.
 *
 * A `429` (home busy) ends the exchange at once, as before: every request
 * after it would be answered busy.
 *
 * **VO5 (promise): a recording is said to be gone only once home, asked,
 * doesn't have it.**
 * - _Claim:_ in `exchangeVoice`, a note with no copy on the shelf goes from
 *   the store it was recorded in, where that has its audio still. One whose
 *   audio is in neither is refused as gone only when home, asked for it by
 *   id, answers with a list that lacks it, or has answered it has no sound
 *   for it and not been heard to take it since (HLS1), and never while its
 *   store can't be read. Listed, its copy stops waiting, once home has taken
 *   any set-aside mark owed for it, or answered that it can't read when it
 *   was set aside (`422`, #4322), and nothing more: a list names
 *   no SHA-256, so it is not held on it. On any other answer it waits
 *   and is tried again next run, holding nothing behind it back, but for
 *   what ends the exchange as it does for a note sent: a `401`, a `429`, or
 *   no answer at all (and then it is asked of last, ITEM1). A note whose own
 *   store has lost its audio, never copied, is counted as gone in Settings,
 *   and said to be by a game's row, on the same word alone
 *   (`lib/home-link/still-on-home`).
 * - _Family:_ why the copy is gone (it left on home's word, whose own
 *   record storage refused before the app closed; it was lost) × its own
 *   store (has the audio, has none, can't be read) × where
 *   it is said (the copy waiting, the copy pass's count, a game's row) × home's answer
 *   (listed, not listed, unreadable, refused, none; its sound lost before,
 *   HLS1) × the kind of note × the
 *   notes behind it × the pairing changing as home answers × a set-aside mark
 *   owed for it or not, taken or not before the app closes.
 * - _Proof:_ the "VO5" tests in `__tests__/home.test.ts` and
 *   `__tests__/model.test.ts`, and in `lib/home-link/__tests__`
 *   `still-on-home.test.ts` (home's answers) and `voice-send.test.ts` (the
 *   lane's own run, Settings' count and a game's row).
 * - _Tolerance:_ one home let the recording go of, or lost the audio of, is
 *   listed all the same, and a Play gives no sound. The row of any listed one
 *   says it was sent home or, where its own store never marked that its sound
 *   left, that it is only on this phone, as before; what home itself lists,
 *   and a game's row once a copy pass found its sound gone, say it is on home.
 *   On a phone paired with no home, a game's row says one is gone unasked. One an
 *   earlier build refused as gone stays refused. One home answered it has no
 *   sound for (HLS1), sent again, whose audio is then in neither place, is
 *   said to be gone without asking, though home may have taken it by then:
 *   its list can name one it has no sound for. Only Studio's and the
 *   soundbites' stores say they couldn't be read: another kind's record lost
 *   whole reads as empty, and a Rust Rounds take whose line names no card is
 *   not looked for, so either can be said gone with its audio here. A home
 *   that lists one and neither takes nor refuses its set-aside mark leaves it waiting,
 *   and the voice lane keeps its place ahead of the others (`goesFirst`) for
 *   as long. One set aside after home listed it loses its mark if its row
 *   leaves the phone before the next run, and so does one said to be gone.
 */
import type {
  HomeCall,
  HomeExchanged,
  ItemEnd,
  Turns,
} from "@some-ui/core-utils"
import {
  eachInTurn,
  FORGOTTEN_HERE,
  PASSED,
  readAs,
  refusalOf,
  unexpectedAnswer,
  unexpectedOf,
  WENT,
} from "@some-ui/core-utils"
import { z } from "zod"

import { GONE_WHY } from "./model"
import type { NoteAnswered, VoiceHomeState, VoiceOf, VoiceOut } from "./model"

/** Home's ceiling for one note (`voice_repo::NOTE_CEILING`). */
export const NOTE_CEILING = 1024 * 1024

/** A note's audio as a request carries it, with the hash home should answer. */
export type Encoded = { readonly base64: string; readonly sha256: string }

export type VoiceHomePort = {
  state: () => VoiceHomeState
  /** The copy's audio, or null if it is gone from this phone. */
  audio: (id: string) => Promise<Blob | null>
  encode: (blob: Blob) => Promise<Encoded>
  /**
   * Whose turn it is among the notes (VO1), the record's own for a page load:
   * a run may send from another port made over it.
   */
  readonly turns: Turns
  /** What home said of a note: held, or refused for good. */
  answered: (answer: NoteAnswered) => void
}

/**
 * How this phone lets go of a note home answers deleted for good: home's
 * word that the owner deleted it, whose answer this phone never heard (LA23),
 * or, of an interview take, that its recording went at its week's close,
 * which `letGo` tells apart (IA2, `lib/home-link/went-at-close`). `letGo` is the
 * delete path's own let-go on a receipt (`letGoDeleted`), kind by kind;
 * `ready` says whether a kind's let-go can run in this launch: Studio's
 * and the soundbites' once their stores are handed in, as the app starts, and
 * every other kind at once (HEARD4, #3079). A note so answered whose kind
 * isn't ready is held back, for this launch only, in `heldBack`: until its
 * kind is ready (`unready`), so the first run that can sends it once more
 * and lets it go; or for the rest of the launch once its let-go failed
 * (`failed`), so a store that keeps failing costs one request a launch.
 */
export type DeletedPort = {
  readonly letGo: (of: VoiceOf, ids: ReadonlyArray<string>) => Promise<boolean>
  readonly ready: (of: VoiceOf) => boolean
  /**
   * Notes that home deleted a note whose let-go can't run yet, so no other
   * home is ever sent it (DHG1, `lib/home-link/deleted-here`).
   */
  readonly note: (of: VoiceOf, id: string) => void
  readonly heldBack: Map<string, "unready" | "failed">
}

/**
 * Whether home has a note, asked by id (VO5); the status it answered with
 * when that gave no list this phone can read.
 */
export type AskHome = (
  note: VoiceOut
) => Promise<boolean | { readonly status: number }>

/** Where a recording this phone has no copy of on its shelf may be (VO5). */
export type Elsewhere = {
  /**
   * Its audio in the store it was recorded in; null when that has none, and
   * undefined while it can't be read (one not handed in yet, a failed read).
   */
  readonly own: (note: VoiceOut) => Promise<Blob | null | undefined>
  readonly home: AskHome
}

/** Whether `deleted` holds `note` back from this run. */
function heldBack(deleted: DeletedPort, note: VoiceOut): boolean {
  const why = deleted.heldBack.get(note.id)
  return why === "failed" || (why === "unready" && !deleted.ready(note.of))
}

const DeletedForGood = z.object({
  error: z.object({ code: z.literal("deleted_for_good") }),
})

const NoteAnswer = z.object({
  note: z.object({ id: z.string(), sha256: z.string() }),
})

const Refused = z.object({
  error: z.object({ details: z.record(z.string(), z.unknown()) }),
})

/** A `422` that names only the body: the bytes did not arrive. */
function bodyOnly(body: string): boolean {
  const details = readAs(Refused, body)?.error.details
  return details !== undefined && Object.keys(details).join() === "body"
}

/** How a note the owner let go before home held it goes (paulgsc/server's SA1). */
export type LetGoFirst = {
  /**
   * When the owner let `note` go, ISO 8601; null for one not set aside, and
   * `pending` while its store hasn't kept that yet.
   */
  readonly at: (note: VoiceOut) => { readonly when: string } | "pending" | null
  /** Whether home keeps a note and its set-aside mark in one write (epoch 53). */
  readonly taken: () => boolean
}

function pathOf(note: VoiceOut, aside?: string): string {
  const query = new URLSearchParams({ of: note.of, ref: note.ref, at: note.at })
  if (aside !== undefined) query.set("aside", aside)
  // A game bite's fields (`VoiceOut.fields`), which never name these.
  for (const [name, value] of Object.entries(note.fields ?? {})) {
    if (!query.has(name)) query.set(name, value)
  }
  return `/voice-notes/${encodeURIComponent(note.id)}?${query.toString()}`
}

/**
 * Sends each copy waiting over `send`, which reaches the home of `pairing`:
 * what home says it holds is that pairing's word (HP1, `./model`). One the
 * owner let go goes with that said, and waits while home can't take the two
 * together: home would hear it, and file its words, before its mark came.
 */
export function exchangeVoice(
  port: VoiceHomePort,
  send: HomeCall,
  deleted: DeletedPort,
  pairing: string,
  elsewhere: Elsewhere,
  letGoFirst: LetGoFirst
): Promise<HomeExchanged> {
  return eachInTurn(
    port.turns,
    port.state().waiting,
    ({ id }) => id,
    async (note): Promise<ItemEnd> => {
      if (heldBack(deleted, note)) return PASSED
      const refuse = (
        why: string,
        because: Extract<NoteAnswered, { kind: "refused" }>["because"]
      ): ItemEnd => {
        port.answered({
          kind: "refused",
          id: note.id,
          note,
          why,
          because,
          pairing,
        })
        return PASSED
      }
      // With no copy here, its own store can have it still (VO5).
      const blob = (await port.audio(note.id)) ?? (await elsewhere.own(note))
      if (blob === null || blob === undefined) {
        // It may have left on home's word, whose record was lost (VO5).
        const had = await elsewhere.home(note)
        if (typeof had !== "boolean") {
          if (had.status === 401) return FORGOTTEN_HERE
          // No answer to a note sent, so any other but a `429` fails no run.
          return had.status === 429
            ? unexpectedOf("a voice note", 429)
            : { kind: "waits" }
        }
        if (had) {
          port.answered({ kind: "listed", id: note.id, pairing })
          return PASSED
        }
        // Its store isn't read yet, or another home's word, which says
        // nothing of the one paired with now (HP1).
        if (blob === undefined || port.state().pairing !== pairing)
          return { kind: "waits" }
        return refuse(GONE_WHY, "gone")
      }
      if (blob.size > NOTE_CEILING) {
        return refuse("longer than home keeps", "too-long")
      }
      const { base64, sha256 } = await port.encode(blob)
      // Read last: it may have been let go as its audio was read.
      const aside = letGoFirst.at(note)
      if (aside === "pending" || (aside !== null && !letGoFirst.taken()))
        return { kind: "waits" }
      const answer = await send("PUT", pathOf(note, aside?.when), {
        contentType: note.contentType,
        base64,
      })
      if (answer.status === 401) return FORGOTTEN_HERE
      if (
        answer.status === 409 &&
        readAs(DeletedForGood, answer.body) !== null
      ) {
        if (!deleted.ready(note.of)) {
          deleted.note(note.of, note.id)
          deleted.heldBack.set(note.id, "unready")
        } else if (await deleted.letGo(note.of, [note.id])) {
          deleted.heldBack.delete(note.id)
        } else {
          deleted.heldBack.set(note.id, "failed")
        }
        return PASSED
      }
      if (answer.status === 409) {
        return refuse(
          "home holds another recording under its name",
          "other-recording"
        )
      }
      if (answer.status === 422) {
        return bodyOnly(answer.body)
          ? {
              kind: "ends",
              ended: unexpectedAnswer("a voice note", 422),
              itsOwn: true,
            }
          : refuse(refusalOf(answer.body), "fields")
      }
      const held = readAs(NoteAnswer, answer.body)?.note ?? null
      if (
        answer.status !== 200 ||
        held?.id !== note.id ||
        held.sha256 !== sha256
      ) {
        return unexpectedOf("a voice note", answer.status)
      }
      port.answered({ kind: "held", id: note.id, pairing })
      return WENT
    }
  )
}
