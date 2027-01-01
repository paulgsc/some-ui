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
  for (const e of log) for (const id of namedBy(e)) ids.add(id)
  return ids
}

/** The voice notes `e` names; none for an event that names none. */
export const namedBy = (
  e: Pick<JobEvent, "type"> | { readonly voice?: ReadonlyArray<string> }
): ReadonlyArray<string> => ("voice" in e ? (e.voice ?? []) : [])

/** The most notes one no names, as home takes them (C3095). */
export const MAX_ANSWER_VOICE = 20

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
 * note listed here has not gone home (an event names it, or it is filed,
 * first), so each is kept on this phone.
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

const ASK = "ask/"

/** The owner the ask `outcomeId`'s draft and its spoken reason are kept under. */
export const askOwner = (outcomeId: string): string => `${ASK}${outcomeId}`

/** The ask whose form `owner` is, or null for a pick's or the scout's. */
export const askOf = (owner: string): string | null =>
  owner.startsWith(ASK) ? owner.slice(ASK.length) : null

/** The pick whose form `owner` is, or null for the scout's. */
function pickOf(owner: string): { day: string; pickId: string } | null {
  const at =
    /^(?<day>\d{4}-\d{2}-\d{2})\/(?<pickId>[^/]+)\/(?:pass|fit|debrief)$/
  const found = at.exec(owner)?.groups
  return found === undefined ? null : { day: found.day, pickId: found.pickId }
}

/**
 * On Pacific day `today`, the notes of forms given up on, each as home is
 * told it (`VoiceNote`'s `filed`): under its pick, as said when it was. A form
 * is given up on once its pick is no longer open (lapsed, passed, archived or
 * debriefed), and nothing was said in it for as long as a pick waits before it
 * lapses (`hasLapsed`), so a form gone back to keeps all it holds (C3042); nor
 * is it `inUse`, open now or used as lately (`./form-use`). Its notes no event
 * names go, those in the draft and those out of it alike.
 *
 * An ask's form is given up on the same way once the ask waits on me no more
 * (`waits`): settled by my mail, ended or taken back. One I answered filed its
 * notes with the answer.
 *
 * Two kinds of form are never given up on: the scout's, which stays open for
 * the next scout, whose event files what is out of its draft; and one of a
 * pick taken and never debriefed, which stays open.
 *
 * It reads the log, so it is asked only of one that has all home holds.
 */
export function abandonedVoice(
  state: JobsState,
  today: string,
  inUse: ReadonlySet<string>,
  waits: ReadonlySet<string>
): ReadonlyMap<string, NonNullable<VoiceNote["filed"]>> {
  const given = new Map<string, NonNullable<VoiceNote["filed"]>>()
  for (const owner of new Set(state.voice.map((note) => note.owner))) {
    const [pick, ask] = [pickOf(owner), askOf(owner)]
    if ((pick === null && ask === null) || inUse.has(owner)) continue
    const notes = formVoice(state, owner)
    const waited = notes.every((note) => {
      const at = new Date(note.at ?? "")
      // One kept before the phone noted when is as old as its digest.
      const said = Number.isNaN(at.getTime())
        ? (pick?.day ?? "")
        : pacificDay(at)
      return hasLapsed(said, today)
    })
    const isClosed =
      pick === null
        ? ask !== null && !waits.has(ask)
        : standingOf(state, pick.day, pick.pickId, today).kind !== "open"
    if (waited && isClosed)
      for (const { id, at } of notes)
        given.set(id, {
          ref: pick === null ? (ask ?? "") : `${pick.day}:${pick.pickId}`,
          at: at ?? new Date(pick?.day ?? today).toISOString(),
        })
  }
  return given
}

export const SCOUT_OWNER = "scout"
/** The scout form's own draft, or that of one for a suggested job's posting. */
export const scoutOwner = (suggestionId?: string): string =>
  suggestionId === undefined ? SCOUT_OWNER : `${SCOUT_OWNER}:${suggestionId}`

/** The suggested jobs, by id, whose posting I began to paste, of the drafts' `owners`. */
export const draftedOf = (
  owners: Readonly<Record<string, unknown>>
): ReadonlyArray<string> =>
  Object.keys(owners).flatMap((owner) =>
    owner.startsWith(`${SCOUT_OWNER}:`)
      ? [owner.slice(SCOUT_OWNER.length + 1)]
      : []
  )
