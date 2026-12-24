/**
 * Whether home has a recording this phone has the audio of nowhere: asked of
 * home's own list, by the recording's id, before it is said to be gone (VO5,
 * `lib/voice-home/home`). Home's word that it held it can be lost where
 * storage was full as it came, and the phone's copy went on that word.
 *
 * What home answered is kept for this launch, by the pairing it answered
 * under, so each is asked of once a launch and Settings says gone only what
 * home answered it lacks (`homeHas`). One that home answered it has no sound
 * for (HLS1) it lacks, whatever its list names: it isn't asked for.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { createListeners, readAs } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import { z } from "zod"

import { phoneVoiceHome } from "@/lib/voice-home"
import type { AskHome } from "@/lib/voice-home/home"
import type { VoiceOut } from "@/lib/voice-home/model"

import { keptPath } from "./kept-read"
import type { Pairing } from "./model"

const ListSchema = z.object({ notes: z.array(z.object({ id: z.string() })) })

/** What home answered this launch, by pairing, then by note: whether it has it. */
let said: ReadonlyMap<string, ReadonlyMap<string, boolean>> = new Map()
const listeners = createListeners()

/** What home answered so far, for a screen to follow. */
export const homeSaid = {
  subscribe: listeners.add,
  getSnapshot: (): typeof said => said,
}

/** Home gave no list this phone can read, to the native log. */
function unlisted(status: number): void {
  reportFailure({
    port: "voice notes (whether home has one)",
    error: {
      ...toIntentError(new Error(`home answered ${status}`)),
      summary:
        "Home couldn't say whether it has a recording this phone no longer has, so it is asked again.",
    },
  })
}

/** Whether the home of `under` answered it has no sound for `id`, not since taken again (HLS1). */
function isLost(under: string, id: string): boolean {
  const { pairing, lost = {} } = phoneVoiceHome().getSnapshot()
  return pairing === under && Object.hasOwn(lost, id)
}

/** Asks the home of `pairing`, over `send`, whether it has a note (VO5). */
export function askHomeOf(send: HomeCall, pairing: string): AskHome {
  return async ({ of, id }) => {
    if (isLost(pairing, id)) return false
    const known = said.get(pairing)?.get(id)
    if (known !== undefined) return known
    const { status, body } = await send("GET", keptPath(of, id))
    const list = status === 200 ? readAs(ListSchema, body) : null
    if (list === null) {
      // Refused for its key, or busy: the link's own to tell.
      if (status !== 401 && status !== 429) unlisted(status)
      return { status }
    }
    const has = list.notes.some((each) => each.id === id)
    said = new Map(said).set(pairing, new Map(said.get(pairing)).set(id, has))
    listeners.notify()
    return has
  }
}

/** What the home this phone is paired with answered of `id`; undefined before it has. */
export function homeHas(now: Pairing, id: string): boolean | undefined {
  if (now.kind !== "paired") return undefined
  return isLost(now.id, id) ? false : said.get(now.id)?.get(id)
}

/**
 * Asks of each of `notes`, whose audio is gone from its own store, that home
 * hasn't answered for yet. One it gives no list for is asked of again next
 * run; a home that is busy, or refuses this phone's key, is asked no more.
 */
export async function askOfGone(
  notes: ReadonlyArray<VoiceOut>,
  ask: AskHome
): Promise<void> {
  for (const note of notes) {
    const had = await ask(note)
    if (typeof had !== "boolean" && [401, 429].includes(had.status)) return
  }
}
