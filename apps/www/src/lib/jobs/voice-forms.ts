/**
 * Whose voice notes are whose (`./model`'s `voice`): the owner a form records
 * its notes under, which notes a form's draft holds, and how its take rows
 * list them. A note leaves its form once an event names it, or once its form
 * is given up on (`abandonedVoice`).
 */
import { hasLapsed, pacificDay } from "@some-ui/job-desk"
import type { PatternTake } from "@some-ui/voice-capture"
import { ON_PHONE } from "@some-ui/voice-capture"

import type { JobEvent, JobsState, VoiceNote } from "./model"
import { standingOf } from "./standing"

/** Voice ids the log names: no longer a draft's to set aside. */
export function named(log: ReadonlyArray<JobEvent>): Set<string> {
  const ids = new Set<string>()
  for (const e of log) if ("voice" in e) for (const id of e.voice) ids.add(id)
  return ids
}

/** A pick's event that names voice notes. */
export function carriesPickVoice(
  e: JobEvent
): e is JobEvent & { type: "passed" | "fit-note" | "debrief" } {
  return e.type === "passed" || e.type === "fit-note" || e.type === "debrief"
}

/**
 * The voice notes `owner` has that no event names yet, those out of the
 * draft among them: what the form's take rows list.
 */
export function formVoice(
  state: JobsState,
  owner: string
): ReadonlyArray<VoiceNote> {
  const keep = named(state.log)
  return state.voice.filter(
    (n) => n.owner === owner && !keep.has(n.id) && n.filed === undefined
  )
}

/**
 * `owner`'s notes as the take pattern lists them, answering `owner`. A
 * draft's note goes home only once an event names it, so each is kept on
 * this phone.
 */
export function formTakes(state: JobsState, owner: string): Array<PatternTake> {
  return formVoice(state, owner).map((note, at) => ({
    id: note.id,
    answers: owner,
    durationMs: note.durationMs,
    // A note kept before the phone noted when sorts by the order kept.
    recordedAt: note.at ?? new Date(at).toISOString(),
    standing: note.standing ?? "current",
    kept: ON_PHONE,
  }))
}

/** The voice notes in `owner`'s draft: what its event names once recorded. */
export function draftVoice(
  state: JobsState,
  owner: string
): ReadonlyArray<VoiceNote> {
  return formVoice(state, owner).filter((n) => n.standing === undefined)
}

/** The owner a pick's pass, fit note or debrief records its voice notes under. */
export function pickOwner(
  day: string,
  pickId: string,
  form: "pass" | "fit" | "debrief"
): string {
  return `${day}/${pickId}/${form}`
}

/** The pick whose form `owner` is, or null for the scout's. */
function pickOf(owner: string): { day: string; pickId: string } | null {
  const at =
    /^(?<day>\d{4}-\d{2}-\d{2})\/(?<pickId>[^/]+)\/(?:pass|fit|debrief)$/
  const found = at.exec(owner)?.groups
  return found === undefined ? null : { day: found.day, pickId: found.pickId }
}

/**
 * On Pacific day `today`, the notes of forms given up on, each with its
 * pick as home is told it (`<day>:<pick>`): no event names one, its pick is
 * no longer open (lapsed, passed, archived or debriefed), and it has itself
 * waited as long as a pick does before it lapses (`hasLapsed`), so one said
 * lately stays in the form it was said in (C3042). Those in the draft and
 * those out of it alike. The scout's form is never one: it stays open for
 * the next scout, whose event files what is out of its draft.
 */
export function abandonedVoice(
  state: JobsState,
  today: string
): ReadonlyMap<string, string> {
  const keep = named(state.log)
  const refs = new Map<string, string>()
  for (const note of state.voice) {
    const pick = pickOf(note.owner)
    if (pick === null || note.filed !== undefined || keep.has(note.id)) continue
    const at = new Date(note.at ?? "")
    // One kept before the phone noted when is as old as its digest.
    const said = Number.isNaN(at.getTime()) ? pick.day : pacificDay(at)
    if (
      hasLapsed(said, today) &&
      standingOf(state, pick.day, pick.pickId, today).kind !== "open"
    )
      refs.set(note.id, `${pick.day}:${pick.pickId}`)
  }
  return refs
}

export const SCOUT_OWNER = "scout"
