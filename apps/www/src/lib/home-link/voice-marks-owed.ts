/**
 * Which set-aside marks home is owed for the notes on this phone, settled
 * against what their stores list (MIC2, LA13).
 *
 * A note the owner let go where it was recorded (`standing: "set-aside"`,
 * D3 on epic #2368) owes home its set-aside mark (MIC2 #2372), so home's
 * routines stop reading it. Every store with Let go (reflections, Jobs
 * notes, scene notes, soundbites, lens and LeetType takes, Rust Rounds
 * notes, takes with no scene; game bites,
 * Studio's scene takes and idea takes have none) sets a note aside through
 * `lib/voice-marks`. Let go owes the mark in the voice-home record before it writes the
 * standing (`lib/voice-marks`, which `./voice-watch` wires), where it
 * outlives the note on this phone; each pass and each hand-off of what
 * home holds owes it for a note set aside before that (`oweMarks`); the run
 * sends those due once its exchange has synced (`./voice-run`, `./set-aside`). A Redo's
 * `earlier` take owes none: home has no such mark, and an earlier take is
 * still the owner's record.
 */
import { tellAtLimit } from "@/lib/not-kept"
import { phoneVoiceHome } from "@/lib/voice-home"
import type { AsideMark } from "@/lib/voice-home/model"
import { ASIDE_OWED_MAX, ASIDE_OWED_TOLD } from "@/lib/voice-home/model"

import type { Candidate } from "./voice-candidates"
import { readNow } from "./voice-candidates"

/**
 * Which set-aside marks may go to home now (MIC2, LA13): one whose note its
 * store lists as set aside, or whose note its store, read, lists no more
 * (it left the phone once home held it). One whose note is listed as
 * current goes nowhere: its set-aside write is pending or never happened
 * (the soundbites' store writes after the mark is owed, and the app can be
 * closed between).
 */
export function marksSendable(
  listed: ReadonlyArray<Candidate>
): (mark: AsideMark) => boolean {
  const standing = standingsRead(listed)
  return (mark): boolean => standing.get(mark.id) ?? readNow(mark.from)
}

/**
 * Whether each note `listed` is set aside, by id, from the stores read now
 * alone: soundbites listed by a read that is not the last pass's say
 * nothing, so a stale list can neither send a mark nor take one back.
 */
function standingsRead(
  listed: ReadonlyArray<Candidate>
): ReadonlyMap<string, boolean> {
  return new Map(
    listed
      .filter(({ note }) => readNow(note.of))
      .map(({ note, aside }) => [note.id, aside !== undefined])
  )
}

/**
 * Settles the marks owed against what the stores list (MIC2, LA13): one
 * whose note is listed as current is taken back, its set-aside write never
 * having landed; one whose note no store it could be in lists, read, and
 * whose copy neither waits nor is held is forgotten, since it left the
 * phone before home had it and no mark of it can be taken; and past
 * `ASIDE_OWED_MAX`, the oldest marks of notes that left the phone are
 * dropped, so a home that never takes a mark leaves the record bounded. The
 * shell says so before that, from `ASIDE_OWED_TOLD` (`tellAtLimit`).
 */
export function settleMarks(listed: ReadonlyArray<Candidate>): void {
  const home = phoneVoiceHome()
  const { owed } = home.getSnapshot().aside
  if (owed.length === 0) return
  const standing = standingsRead(listed)
  for (const mark of owed) {
    if (standing.get(mark.id) === false) home.unowe(mark.id)
  }
  const left = owed.filter(
    (mark) => !standing.has(mark.id) && readNow(mark.from)
  )
  home.forget(left.map(({ id }) => id))
  // Past the cap, the oldest marks of notes that left the phone go, home
  // holding them or not: a home without the set-aside route never takes
  // one. A mark whose note is on the phone, or waits to go home, stays.
  const kept = home.getSnapshot()
  if (kept.aside.owed.length >= ASIDE_OWED_TOLD) tellAtLimit("setAsideFull")
  const over = kept.aside.owed.length - ASIDE_OWED_MAX
  if (over <= 0) return
  const waiting = new Set(kept.waiting.map((note) => note.id))
  const gone = new Set(left.map(({ id }) => id))
  home.drop(
    kept.aside.owed
      .filter((mark) => gone.has(mark.id) && !waiting.has(mark.id))
      .slice(0, over)
      .map(({ id }) => id)
  )
}

/**
 * Notes, in the voice-home record, the mark home is owed for each of
 * `listed` set aside before Let go owed it (`lib/voice-marks`): when its
 * store says it was let go, or now for one with no time it can read. The
 * first time noted stands, so a mark already owed or answered is left as it
 * is.
 */
export function oweMarks(listed: ReadonlyArray<Candidate>): void {
  const home = phoneVoiceHome()
  const now = new Date().toISOString()
  for (const { note, aside } of listed) {
    if (aside !== undefined) home.owe(note.id, aside ?? now, note.of)
  }
}
