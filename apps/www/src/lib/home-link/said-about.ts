/**
 * What the owner said a note said with Speak is about, sent home (#4724):
 * `PUT /voice-notes/:id/about?is=&at=` (paulgsc/server
 * `handlers::voice::put_about`, `voice_repo::spoken`). Home keeps each word
 * and goes by the one said last; it decides whether a note said in Self or
 * Clock leaves home at all, and its routines are told it with the words.
 *
 * One `PUT` per word owed (`lib/speak/said-about`) whose note no longer waits
 * on this phone, over the voice lane's `send` (`./voice-run`), with no body.
 * Home's answers:
 *
 * - `204`, kept: owed no more;
 * - `404`, no such note for this phone's account, and `422`, a word or time it
 *   can't take (a phone's clock set ahead): still owed, said to the native log
 *   once a word a launch, and the others go. One deleted for good is owed no
 *   more once the phone hears of it (`./voice-let-go`);
 * - `401`: home no longer knows this phone, and the run ends there;
 * - anything else leaves the word owed, sent last the next time (ITEM1).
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

import type { Word } from "@/lib/speak/said-about"

import { homeTakes } from "./home-takes"

/** The contract epoch from which home keeps it (paulgsc/server#1883). */
export const ABOUT_EPOCH = 64

/** The words home's refusal of which this launch has told the native log. */
const refusedSaid = new Set<string>()

/** A word home did not take, to the native log: never what it is about. */
function untaken({ id, at }: Word, status: number): void {
  const word = `${id} ${at}`
  if (refusedSaid.has(word)) return
  refusedSaid.add(word)
  reportFailure({
    port: "what a note is about",
    error: {
      ...toIntentError(new Error(`${id}: home answered ${String(status)}`)),
      summary: "Home didn't take what a note is about.",
    },
  })
}

export type SaidAboutPort = {
  /** The words due now, oldest first. */
  readonly due: () => ReadonlyArray<Word>
  readonly took: (word: Word) => void
}

const pathOf = ({ id, is, at }: Word): string =>
  `/voice-notes/${encodeURIComponent(id)}/about?${new URLSearchParams({ is, at }).toString()}`

/** Whose turn it is among the words. */
const turns = createTurns(Infinity)

/** Sends each word due, and says how the exchange ended. */
export async function sendSaidAbout(
  port: SaidAboutPort,
  send: HomeCall,
  takes: () => boolean = () => homeTakes(ABOUT_EPOCH)
): Promise<HomeExchanged> {
  const due = port.due()
  // An older home would answer as if it held none of them.
  if (due.length === 0 || !takes()) return { kind: "synced" }
  return eachInTurn(
    turns,
    due,
    ({ id }) => id,
    async (word): Promise<ItemEnd> => {
      const { status } = await send("PUT", pathOf(word))
      if (status === 204) {
        port.took(word)
        return WENT
      }
      if (status === 401) return FORGOTTEN_HERE
      if (status !== 404 && status !== 422)
        return unexpectedOf("what a note is about", status)
      untaken(word, status)
      return PASSED
    }
  )
}
