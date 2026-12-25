/**
 * Home's mark on a voice note the owner let go on the phone (D3 on epic
 * #2368, MIC2 #2372): `PUT /voice-notes/:id/set-aside?at=` (paulgsc/server
 * `handlers::voice::put_set_aside`, `voice_repo::set_aside`), so the
 * transcriber's queue, the transcripts filed for the mailbox and the
 * reflections index skip the note from then on. Home keeps the note, its
 * audio and any transcript; a Jobs note is still heard and filed. There is
 * no route that un-sets a mark, and the phone has no undo for Let go.
 *
 * One `PUT` per mark due (`marksDue`: owed, for a note home holds, or one
 * whose audio has left this phone, which may be on this home), over the
 * voice lane's `send` (`./voice-run`'s `sendVoice`), with no body, so this
 * module makes no request of its own and sends nothing of the phone's but
 * the note's id and when it was let go. Home's answers:
 *
 * - `204`, marked or already marked (the first time stands): answered;
 * - `404`, home holds no such note for this phone's account: still owed,
 *   and asked again on every run, said to the native log once per mark a
 *   launch. It is never given up: a `404` is also what a home without the
 *   route answers, and one paired again with another account only costs a
 *   request a run;
 * - `422` naming `at`, a time home can't read: answered for good, since no
 *   later run could send another, and said to the native log;
 * - `401`: home no longer knows this phone, and the run ends there;
 * - anything else leaves the mark owed, sent last the next time, and the
 *   others go (ITEM1, core-utils' `each-in-turn`).
 *
 * A note let go before home holds it goes with its mark, in one request
 * (`PUT /voice-notes/:id?aside=`, `takesAside`), so home never has it
 * unmarked, to hear and file. Its mark is then sent here all the same: home
 * keeps the first, and the phone hears it was taken.
 *
 * A request that fails on the way (no answer) throws, as the lane's other
 * requests do, and the mark stays owed for the next run.
 */
import type { HomeCall, HomeExchanged, ItemEnd } from "@some-ui/core-utils"
import {
  createTurns,
  eachInTurn,
  FORGOTTEN_HERE,
  PASSED,
  unexpectedOf,
  WENT,
} from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import { SERVER_CONTRACT_EPOCH } from "@some-ui/server-routes"

import type {
  AsideMark,
  AsidePort,
  VoiceHomeState,
} from "@/lib/voice-home/model"

import { servesNow } from "./serves-now"

/**
 * The contract epoch from which home takes a note with its mark
 * (paulgsc/server#1769). An older home drops the mark and says nothing, so
 * the phone asks first: this build asks home for its own epoch
 * (`./serves-model`), and is served only by a home at least as new.
 */
const ASIDE_EPOCH = 53

// Widened from the snapshot's literal, which moves with each sync.
const SNAPSHOT_EPOCH: number = SERVER_CONTRACT_EPOCH

/** Whether home takes a note and its set-aside mark together, as it last said. */
export const takesAside = (): boolean =>
  SNAPSHOT_EPOCH >= ASIDE_EPOCH && servesNow() === "fits"

/**
 * Of `ids`, about to go home, those a run can send now: all but the ones let
 * go first, while home can't take one with its mark.
 */
export function goingNow(
  ids: ReadonlyArray<string>,
  { owed, answered }: VoiceHomeState["aside"]
): ReadonlyArray<string> {
  if (owed.length + answered.length === 0 || takesAside()) return ids
  const letGo = new Set([...owed.map(({ id }) => id), ...answered])
  return ids.filter((id) => !letGo.has(id))
}

/** The mark's request, as home takes it: the note's id, and `at` in the query. */
export function setAsidePath(mark: AsideMark): string {
  const query = new URLSearchParams({ at: mark.at })
  return `/voice-notes/${encodeURIComponent(mark.id)}/set-aside?${query.toString()}`
}

/** The marks whose `404` this launch has already told the native log. */
const unfoundSaid = new Set<string>()

/** A mark home did not take, to the native log (a `404` once a launch). */
function untaken(mark: AsideMark, status: number): void {
  if (status === 404) {
    if (unfoundSaid.has(mark.id)) return
    unfoundSaid.add(mark.id)
  }
  reportFailure({
    port: "voice notes (set aside on home)",
    error: {
      ...toIntentError(
        new Error(`${mark.id}: home answered ${String(status)}`)
      ),
      summary:
        status === 404
          ? "Home didn't find a voice note set aside on this phone, so it is asked again next time."
          : "Home couldn't read when a voice note was set aside, so it isn't marked set aside there.",
    },
  })
}

/** Whose turn it is among the marks. */
const turns = createTurns(Infinity)

/** Sends each mark due, oldest first but those home failed at, and says how the exchange ended. */
export function markSetAside(
  port: AsidePort,
  send: HomeCall
): Promise<HomeExchanged> {
  return eachInTurn(
    turns,
    port.due(),
    ({ id }) => id,
    async (mark): Promise<ItemEnd> => {
      const answer = await send("PUT", setAsidePath(mark))
      if (answer.status === 204) {
        port.answered("marked", mark.id)
        return WENT
      }
      if (answer.status === 401) return FORGOTTEN_HERE
      if (answer.status === 404 || answer.status === 422) {
        if (answer.status === 422) port.answered("unmarkable", mark.id)
        untaken(mark, answer.status)
        return PASSED
      }
      return unexpectedOf("a set-aside mark", answer.status)
    }
  )
}
