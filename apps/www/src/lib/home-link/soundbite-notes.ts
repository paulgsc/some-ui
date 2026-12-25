/**
 * What a phone noted beside each soundbite, read back from home (HOME-STATE
 * HS5, #4050; `./kinds`' `studyNotes`): Studio's Takes lists every phone's
 * soundbites from home, each with its audio and how it stands
 * (`./takes-read`), and this says of each when and around what it was said.
 *
 * Asked once as a list that shows soundbites opens, and held in memory for
 * the page: a soundbite is listed and played only with home answering, so a
 * copy on the phone would say nothing more. A note is never listed by
 * itself: it outlives its recording on home, and only Takes knows which are
 * set aside or deleted. An answer this build can't read leaves a soundbite
 * saying what its take does.
 */
import { createListeners } from "@some-ui/core-utils"
import type { LibraryNoted, SoundbiteNoted } from "@some-ui/soundbites"
import { z } from "zod"

import { readHome } from "./home-read"
import { askSoundbiteNotes } from "./logs-read"
import { inFront } from "./visibility"
import type { Asked } from "./while-busy"

const NOTE = z.object({
  id: z.string(),
  note: z.object({
    recordedAt: z.string(),
    context: z.object({
      source: z.string(),
      lastSessionAt: z.string().nullable(),
      openSessions: z.number(),
    }),
  }),
})

/** `GET /study-notes/soundbite`: each note as its phone sent it; one this build can't read is left out. */
const NOTES = z.object({ notes: z.array(z.unknown()) }).transform(
  ({ notes }): ReadonlyMap<string, SoundbiteNoted> =>
    new Map(
      notes.flatMap((held) => {
        const read = NOTE.safeParse(held)
        return read.success ? [[read.data.id, read.data.note] as const] : []
      })
    )
)

const NONE: ReadonlyMap<string, SoundbiteNoted> = new Map()

/** The notes over `ask`: what the app uses, and what a test hands in. */
export function soundbiteNotes(
  ask: () => Promise<Asked> = askSoundbiteNotes
): LibraryNoted {
  const listeners = createListeners()
  let notes = NONE
  let listening = 0
  let reading = false
  const read = async (): Promise<void> => {
    if (reading) return
    reading = true
    const got = await readHome(ask, NOTES, () => listening > 0 && inFront())
    reading = false
    if (got.kind !== "read") return
    notes = got.value
    listeners.notify()
  }
  return {
    subscribe(listener): () => void {
      const unlisten = listeners.add(listener)
      listening += 1
      if (listening === 1) void read()
      return (): void => {
        listening -= 1
        unlisten()
      }
    },
    getSnapshot: () => notes,
  }
}
