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
import { phoneGameBites } from "@/lib/game-bites"
import { phoneVoiceHome } from "@/lib/voice-home"
import type {
  CopyPass,
  Unsendable,
  VoiceOf,
  VoiceOut,
} from "@/lib/voice-home/model"
import { NO_PASS, passWith, VOICE_OFS } from "@/lib/voice-home/model"
import type { StraightNote } from "@/lib/voice-home/runtime"

import { pairing } from "./index"
import { homeHas } from "./still-on-home"
import type { Candidate } from "./voice-candidates"
import { candidates, readStores, saysAll } from "./voice-candidates"
import { oweMarks, settleMarks } from "./voice-marks-owed"
import { reported } from "./voice-report"

/**
 * What this phone can't send home, from the last copy pass: each note whose
 * audio is gone that home, asked, answered it doesn't have (VO5).
 */
export function unsendable(
  pass: CopyPass,
  settled: (id: string) => boolean,
  has: (id: string) => boolean | undefined
): Unsendable {
  return {
    gone: [...pass.gone].filter((id) => !settled(id) && has(id) === false)
      .length,
  }
}

/** The notes the last copy pass found gone that home hasn't answered for (VO5). */
export function goneUnasked(): Array<VoiceOut> {
  // Read at every app start: no store is read for a phone with none to ask of.
  if (lastPass.gone.size === 0 || pairing().kind !== "paired") return []
  const { settled } = phoneVoiceHome()
  return candidates().flatMap(({ note, away }) =>
    away !== true &&
    lastPass.gone.has(note.id) &&
    !settled(note.id) &&
    homeHas(pairing(), note.id) === undefined
      ? [note]
      : []
  )
}

/** Whether `of`'s store has said every note it has. */
const saysIts = (of: VoiceOf): boolean =>
  saysAll(of) && (of !== "game" || phoneGameBites().isRead())

/**
 * Sets back to refused each note tried again that no store lists now (VO2):
 * deleted where it was recorded. Its Try again is offered again, which is all
 * this undoes. Only once every store this pass could read was read, and its
 * own said all it has (`saysAll`): Studio's and the soundbites' once handed
 * in, a Rust week's once home says it serves this build (`waitsOnHome`), a
 * game bite's once read, as the app opens. Until then it goes on waiting to
 * go, so a note offered to a home paired anew is asked of it (HP1). One an
 * earlier build kept doesn't say whose it is, so it waits for every store.
 */
function settleRetries(listed: ReadonlyArray<Candidate>): void {
  const home = phoneVoiceHome()
  const ids = new Set(listed.map(({ note }) => note.id))
  for (const { id, note, retrying } of home.getSnapshot().refused) {
    if (retrying !== true || ids.has(id)) continue
    const said =
      note === undefined ? VOICE_OFS.every(saysIts) : saysIts(note.of)
    if (said) home.unretry(id)
  }
}

/**
 * Copies each note not yet copied, held or refused, while the phone is
 * paired, and says what it could not copy and why: a note whose
 * audio is gone, one this phone failed to copy or list. One with no room
 * for a copy goes straight from its store (VO3). A
 * failure goes on to the next note, and a store that can't be listed to the
 * next store.
 */
async function copyAll(): Promise<CopyPass> {
  const home = phoneVoiceHome()
  let pass = NO_PASS
  const gone = new Set<string>()
  // Those with no room for a copy, sent straight from their store (VO3).
  const straight: Array<StraightNote> = []
  let failed = false
  const listed = await readStores()
  if (!listed) pass = passWith(pass, "fault")
  const all = candidates()
  oweMarks(all)
  settleMarks(all)
  if (listed) settleRetries(all)
  for (const { note, audio, away } of all) {
    if (pairing().kind !== "paired") break
    // One whose audio has left for home has none here to copy (LG1).
    if (home.settled(note.id) || away === true) continue
    try {
      const blob = await audio()
      if (blob === null) {
        gone.add(note.id)
        // A refused note tried again with no recording to copy stays
        // refused, its Try again offered again (VO2); one with no room for
        // a copy has nothing to send straight (VO3).
        home.unretry(note.id)
        home.unsendable(note.id)
        continue
      }
      // An unpairing can land while the audio is read.
      if (pairing().kind !== "paired") break
      const end = await home.copy(note, blob)
      if (end === "roomless") straight.push({ note, audio })
      pass = passWith(pass, end)
    } catch (error) {
      if (!failed) reported(error)
      failed = true
      pass = passWith(pass, "fault")
    }
  }
  home.goStraight(straight)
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
      return { ...lastPass, faults: 1 }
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
