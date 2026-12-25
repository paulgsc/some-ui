/**
 * What a `deleted_for_good` means for a take of the interview week.
 *
 * Home answers it for a note the owner deleted, and also for one whose
 * recording alone home let go of as its week closed (C560; paulgsc/server
 * `voice_repo::delete::let_go_audio`): a receipt stands for both, and the
 * second keeps its note and what home heard. Either way the phone's copy goes
 * too (the owner, C2920): of the second only its audio, not said to be deleted
 * for good.
 *
 * **IA2 (promise): an interview take home refuses as deleted leaves this
 * phone only on home's word of what became of it.**
 * - _Claim:_ `letGoRefused` asks home's list of recordings by that take's id.
 *   One it doesn't name was deleted by the owner, and is handed to
 *   `letGoDeleted`. One it says it let the recording of go
 *   (`recordingLetGoAt`) has its audio let go here, its row left as it is,
 *   and is settled under the pairing the run goes under (HP1), never sent
 *   again under it. On any other answer it stays, held back for the launch
 *   (LA23); on none the run ends, as on any request home doesn't answer, and
 *   the next one tries it again.
 * - _Family:_ each way the phone can send such a take again (paired again
 *   with the same home; its record of what home holds restored from an older
 *   copy, or cleared; an answer it never heard, tried again once the week
 *   closed; the same store on a second phone of the owner's: each leaves it
 *   not held under the pairing now) × why home refuses it (the owner's
 *   delete, the week's close) × home's answer to the ask (named as let go,
 *   named as there, not named, unreadable, refused, none, or heard after the
 *   phone was paired with another home) × the kind of note. Another home, or
 *   one reset, has no receipt: it takes the take, and refuses nothing.
 * - _Proof:_ `__tests__/went-at-close.test.ts` (each answer), and
 *   `__tests__/went-at-close-run.test.ts` (the voice run, over the phone's own
 *   desk, let-go and voice record: its record cleared, paired again with the
 *   same home, and with another while home answers).
 * - _Tolerance:_ a take the owner deleted, heard to be so once the phone was
 *   paired with another home, reads as held there (`letGoDeleted`): its audio
 *   is gone from here by the owner's own act, so there is nothing to send it.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { readAs } from "@some-ui/core-utils"
import { z } from "zod"

import type { VoiceOf } from "@/lib/voice-home/model"

import { keptPath } from "./kept-read"

const ListSchema = z.object({
  notes: z.array(
    z.object({
      id: z.string(),
      /** When home let its recording go; null while it is there. */
      recordingLetGoAt: z.string().nullable().optional(),
    })
  ),
})

/** How this phone lets go of a note, and settles one that stays here. */
export type RefusedPort = {
  readonly letGo: (of: VoiceOf, ids: ReadonlyArray<string>) => Promise<boolean>
  /** Lets go of takes home let the recording of go itself. */
  /** False when it couldn't, so they stay. */
  readonly letGoWent: (ids: ReadonlyArray<string>) => Promise<boolean>
  /** Home has the note, and this phone sends it there no more. */
  readonly settle: (ids: ReadonlyArray<string>) => void
}

/** Acts on home's `deleted_for_good` for the notes `ids` (IA2); false to try again later. */
export async function letGoRefused(
  send: HomeCall,
  { letGo, letGoWent, settle }: RefusedPort,
  of: VoiceOf,
  ids: ReadonlyArray<string>
): Promise<boolean> {
  if (of !== "interview") return letGo(of, ids)
  let done = true
  for (const id of ids) {
    const answer = await send("GET", keptPath(of, id))
    const list = answer.status === 200 ? readAs(ListSchema, answer.body) : null
    const note = list?.notes.find((each) => each.id === id)
    if (list !== null && note === undefined) {
      done = (await letGo(of, [id])) && done
    } else if (typeof note?.recordingLetGoAt === "string") {
      // Couldn't be let go now: it stays, held back for the launch.
      const gone = await letGoWent([id])
      if (gone) settle([id])
      done = gone && done
    } else {
      done = false
    }
  }
  return done
}
