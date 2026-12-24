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
 * A `409` coded `deleted_for_good` is let go instead (`DeletedPort`, LA8).
 *
 * **VO1 (promise): a note home fails on holds back no note behind it.**
 * - _Claim:_ in `exchangeVoice`, a note home answers otherwise (a status
 *   the link hands back other than `401`, `429` or a `422` naming only the
 *   body, each of which ends the exchange at once; another hash; an answer
 *   it can't read) waits, and the exchange goes on to the next note; only
 *   a second such answer with no note held between them, home's trouble
 *   rather than the note's, ends it. The exchange then ends failed with
 *   the first such answer, so the run is asked again as before.
 * - _Family:_ the order of answers across the waiting notes (held, refused,
 *   let go, failing, one after another in any interleaving) × home's answer
 *   to a failing note (a status but `401`, `429` or a body-only `422`,
 *   another hash, an unreadable body).
 * - _Proof:_ the "VO1" tests in `__tests__/home.test.ts`: a failing note
 *   ahead of held ones, failures interleaved with held notes, two in a row,
 *   two with only a refused or let-go note between them, an unreadable
 *   answer ahead of a held note, another hash among held
 *   notes, which failure is reported, a `429` ending it at once, and a
 *   `429` or body-only `422` after a failure reporting the failure.
 * - _Tolerance:_ two failing notes with no held note between them hold back
 *   the notes behind them, so a home that is down costs one extra request,
 *   not one per note; when the failures are the notes' own, every run ends
 *   at the same pair, and the notes behind wait until either goes. And a
 *   run whose exchange failed sends nothing after it
 *   (`lib/home-link/voice-run`: Drive's word, ideas, episode notes,
 *   set-aside marks, videos, conveyor moves) until a run's notes all go
 *   (#3722).
 *
 * A `429` (home busy) ends the exchange at once, as before: every request
 * after it would be answered busy.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { readAs, refusalOf, unexpectedAnswer } from "@some-ui/core-utils"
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
  /** What home said of a note: held, or refused for good. */
  answered: (answer: NoteAnswered) => void
}

/**
 * How this phone lets go of a note home answers deleted for good: home's
 * word that the owner deleted it, whose answer this phone never heard (LA8),
 * or, of an interview take, that its recording went at its week's close,
 * which `letGo` tells apart (IA2, `lib/home-link/went-at-close`). `letGo` is the
 * delete path's own let-go on a receipt (`letGoDeleted`), kind by kind;
 * `ready` says whether a kind's let-go can run in this launch: Studio's
 * and the soundbites' wait for their page to hand its store in, and every
 * other kind is ready at once (HEARD4, #3079). A note so answered whose kind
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

function pathOf(note: VoiceOut): string {
  const query = new URLSearchParams({ of: note.of, ref: note.ref, at: note.at })
  // A game bite's fields (`VoiceOut.fields`), which never name these three.
  for (const [name, value] of Object.entries(note.fields ?? {})) {
    if (!query.has(name)) query.set(name, value)
  }
  return `/voice-notes/${encodeURIComponent(note.id)}?${query.toString()}`
}

/**
 * Sends each copy waiting over `send`, which reaches the home of `pairing`:
 * what home says it holds is that pairing's word (HP1, `./model`).
 */
export async function exchangeVoice(
  port: VoiceHomePort,
  send: HomeCall,
  deleted: DeletedPort,
  pairing: string
): Promise<HomeExchanged> {
  // The first answer home gave otherwise this run (VO1), and whether the
  // last note sent got one too.
  let first: HomeExchanged | null = null
  let failedLast = false
  for (const note of port.state().waiting) {
    if (heldBack(deleted, note)) continue
    const blob = await port.audio(note.id)
    if (blob === null) {
      port.answered({
        kind: "refused",
        id: note.id,
        note,
        why: GONE_WHY,
        because: "gone",
      })
      continue
    }
    if (blob.size > NOTE_CEILING) {
      port.answered({
        kind: "refused",
        id: note.id,
        note,
        why: "longer than home keeps",
        because: "too-long",
      })
      continue
    }
    const { base64, sha256 } = await port.encode(blob)
    const answer = await send("PUT", pathOf(note), {
      contentType: note.contentType,
      base64,
    })
    if (answer.status === 401) return { kind: "forgotten" }
    if (answer.status === 409 && readAs(DeletedForGood, answer.body) !== null) {
      if (!deleted.ready(note.of)) {
        deleted.note(note.of, note.id)
        deleted.heldBack.set(note.id, "unready")
      } else if (await deleted.letGo(note.of, [note.id])) {
        deleted.heldBack.delete(note.id)
      } else {
        deleted.heldBack.set(note.id, "failed")
      }
      continue
    }
    if (answer.status === 409) {
      port.answered({
        kind: "refused",
        id: note.id,
        note,
        why: "home holds another recording under its name",
        because: "other-recording",
      })
      continue
    }
    if (answer.status === 422) {
      if (bodyOnly(answer.body))
        return first ?? unexpectedAnswer("a voice note", 422)
      port.answered({
        kind: "refused",
        id: note.id,
        note,
        why: refusalOf(answer.body),
        because: "fields",
      })
      continue
    }
    const held = readAs(NoteAnswer, answer.body)?.note ?? null
    if (
      answer.status !== 200 ||
      held?.id !== note.id ||
      held.sha256 !== sha256
    ) {
      first ??= unexpectedAnswer("a voice note", answer.status)
      if (failedLast || answer.status === 429) return first
      failedLast = true
      continue
    }
    failedLast = false
    port.answered({ kind: "held", id: note.id, pairing })
  }
  return first ?? { kind: "synced" }
}
