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
 * sends those due after its exchange (`./voice-run`, `./set-aside`). A Redo's
 * `earlier` take owes none: home has no such mark, and an earlier take is
 * still the owner's record.
 */
import { phoneVoiceHome } from "@/lib/voice-home"
import type { LetGoFirst } from "@/lib/voice-home/home"
import type { AsideMark, VoiceOut } from "@/lib/voice-home/model"
import { ASIDE_OWED_MAX } from "@/lib/voice-home/model"
import type { MarkOwing } from "@/lib/voice-marks"

import type { Candidate } from "./voice-candidates"
import {
  candidates,
  listedNow,
  readNow,
  soundbitesRead,
} from "./voice-candidates"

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
 * The marks owed at Let go in this launch: the store's own write says how it
 * ends, and takes its mark back if it fails (`lib/voice-marks`), so a pass
 * that read the store before it landed doesn't.
 */
const owedHere = new Set<string>()

/** What Let go owes home through, wired to the stores by `./voice-watch` (LA13). */
export const letGoMarks: MarkOwing = {
  owe: (id, at, from) => {
    const isOwed = phoneVoiceHome().owe(id, at, from)
    if (isOwed) owedHere.add(id)
    return isOwed
  },
  unowe: (id): void => {
    owedHere.delete(id)
    phoneVoiceHome().unowe(id)
  },
}

/**
 * Of `ids`, with a note or its mark to send, those whose store has kept what
 * became of them: all but the soundbites let go whose store has yet to say so,
 * or to be read (`letGoAt`'s `pending`), by the last read of it that ended.
 * Every other store writes as its mark is owed.
 */
export function landed(ids: ReadonlyArray<string>): ReadonlyArray<string> {
  const { owed } = phoneVoiceHome().getSnapshot().aside
  const marks = new Map(
    owed.flatMap((mark) => (mark.from === "soundbite" ? [[mark.id, mark]] : []))
  )
  if (marks.size === 0) return ids
  const listed = new Map(
    soundbitesRead().map((each) => [each.note.id, each] as const)
  )
  return ids.filter((id) => {
    const mark = marks.get(id)
    if (mark === undefined) return true
    const note = listed.get(id)
    return note === undefined
      ? listedNow("soundbite")
      : note.aside !== undefined
  })
}

/**
 * When the owner let `note` go, for one about to go home: as its mark is owed
 * or, that not owed yet, as its store has it. Null for one not set aside, and
 * `pending` for one whose store has yet to say so, or to be read this launch
 * (`marksSendable`). One another home took the mark of is set aside for each.
 */
export function letGoAt(note: VoiceOut): ReturnType<LetGoFirst["at"]> {
  const { owed, answered } = phoneVoiceHome().getSnapshot().aside
  const mark = owed.find(({ id }) => id === note.id)
  const listed = candidates().find((each) => each.note.id === note.id)
  const now = (): string => new Date().toISOString()
  if (mark !== undefined) {
    const isKept =
      listed === undefined ? readNow(mark.from) : listed.aside !== undefined
    return isKept ? { when: mark.at } : "pending"
  }
  if (listed === undefined)
    return answered.includes(note.id) ? { when: now() } : null
  return listed.aside === undefined ? null : { when: listed.aside ?? now() }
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
      .filter(({ note, from }) => readNow(from ?? note.of))
      .map(({ note, aside }) => [note.id, aside !== undefined])
  )
}

/**
 * Settles the marks owed against what the stores list (MIC2, LA13): one
 * whose note is listed as current is taken back, its set-aside write never
 * having landed before the app closed (`owedHere`); one whose note no store
 * it could be in lists, read, and whose copy neither waits nor is held is
 * forgotten, since it left the phone before home had it and no mark of it
 * can be taken; and past `ASIDE_OWED_MAX`, the oldest marks of notes that
 * left the phone are dropped, so a home that never takes a mark leaves the
 * record bounded.
 */
export function settleMarks(listed: ReadonlyArray<Candidate>): void {
  const home = phoneVoiceHome()
  const { owed } = home.getSnapshot().aside
  if (owed.length === 0) return
  const standing = standingsRead(listed)
  for (const mark of owed) {
    if (standing.get(mark.id) === false && !owedHere.has(mark.id))
      home.unowe(mark.id)
  }
  const left = owed.filter(
    (mark) => !standing.has(mark.id) && readNow(mark.from)
  )
  home.forget(left.map(({ id }) => id))
  // Past the cap, the oldest marks of notes that left the phone go, home
  // holding them or not: a home without the set-aside route never takes
  // one. A mark whose note is on the phone, or waits to go home, stays.
  const kept = home.getSnapshot()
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
  for (const { note, aside, from } of listed) {
    if (aside !== undefined) home.owe(note.id, aside ?? now, from ?? note.of)
  }
}
