/**
 * Copies each voice note on this phone for home (`lib/voice-home`) while
 * the phone is paired, one pass at a time: outside React, so `./voice`'s
 * hook only starts and stops it (`./voice-watch`). Which notes are
 * candidates is `./voice-candidates`'s to read, and the run that sends the
 * copies is `./voice-run`.
 *
 * Copying deletes nothing where the note was recorded; letting it go there
 * leaves the copy, which goes once home holds the note (LG1,
 * `./voice-let-go`). Each pass says what it could not copy and why
 * (`copyPasses`), so Settings never counts as waiting a note this phone
 * cannot send (LA14).
 */
import { phoneVoiceHome } from "@/lib/voice-home"
import type { CopyPass, Unsendable } from "@/lib/voice-home/model"
import { NO_PASS, passWith } from "@/lib/voice-home/model"

import { pairing } from "./index"
import type { Candidate } from "./voice-candidates"
import { candidates, readStores } from "./voice-candidates"
import { oweMarks, settleMarks } from "./voice-marks-owed"
import { reported } from "./voice-report"

/** What this phone can't send home, from the last copy pass. */
export function unsendable(
  pass: CopyPass,
  settled: (id: string) => boolean
): Unsendable {
  return { gone: [...pass.gone].filter((id) => !settled(id)).length }
}

/**
 * Sets back to refused each note tried again that no store lists now (VO2):
 * deleted where it was recorded, or in a store not read yet (Studio or the
 * soundbites before their screens hand them in, a Rust week point or
 * opening line while home hasn't said it serves this build). Its Try again
 * is offered again, which is all this undoes, so a store that lists a note
 * only once read costs a tap, never a refusal. Only once every store this
 * pass could read was read.
 */
function settleRetries(listed: ReadonlyArray<Candidate>): void {
  const home = phoneVoiceHome()
  const ids = new Set(listed.map(({ note }) => note.id))
  for (const { id, retrying } of home.getSnapshot().refused) {
    if (retrying === true && !ids.has(id)) home.unretry(id)
  }
}

/**
 * Copies each note not yet copied, held or refused, while the phone is
 * paired, and says what it could not copy and why: a note whose
 * audio is gone, one with no room, one this phone failed to copy or list. A
 * failure goes on to the next note, and a store that can't be listed to the
 * next store.
 */
async function copyAll(): Promise<CopyPass> {
  const home = phoneVoiceHome()
  let pass = NO_PASS
  const gone = new Set<string>()
  let failed = false
  const listed = await readStores()
  if (!listed) pass = passWith(pass, "fault")
  const all = candidates()
  oweMarks(all)
  settleMarks(all)
  if (listed) settleRetries(all)
  for (const { note, audio } of all) {
    if (pairing().kind !== "paired") break
    if (home.settled(note.id)) continue
    try {
      const blob = await audio()
      if (blob === null) {
        gone.add(note.id)
        // A refused note tried again with no recording to copy stays
        // refused, its Try again offered again (VO2).
        home.unretry(note.id)
        continue
      }
      // An unpairing can land while the audio is read.
      if (pairing().kind !== "paired") break
      pass = passWith(pass, await home.copy(note, blob))
    } catch (error) {
      if (!failed) reported(error)
      failed = true
      pass = passWith(pass, "fault")
    }
  }
  return { ...pass, gone }
}

let copying: Promise<void> | null = null
let again = false
let lastPass = NO_PASS
const passListeners = new Set<() => void>()

/** What the last copy pass could not copy, for the lane's counts (`./voice`). */
export const copyPasses = {
  getSnapshot: (): CopyPass => lastPass,
  subscribe(listener: () => void): () => void {
    passListeners.add(listener)
    return (): void => {
      passListeners.delete(listener)
    }
  },
}

/** One copy pass at a time; a change during one asks for one more after it. */
export function copySoon(): void {
  // Only once known paired; a pairing read later asks again (`changed`).
  if (pairing().kind !== "paired") return
  if (copying !== null) {
    again = true
    return
  }
  copying = copyAll()
    .catch((error: unknown): CopyPass => {
      reported(error)
      // What the last pass found gone stays gone.
      return { ...lastPass, roomless: 0, faults: 1 }
    })
    .then((pass) => {
      lastPass = pass
      for (const listener of passListeners) listener()
    })
    .finally(() => {
      copying = null
      if (again) {
        again = false
        copySoon()
      }
    })
}

/** The copy pass running now, if any (`copySoon` starts one). */
export function copyRunning(): Promise<void> | null {
  return copying
}
