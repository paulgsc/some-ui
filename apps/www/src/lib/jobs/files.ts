/**
 * The files the phone files with home for the morning run, made from the
 * record: what the log holds since the last share of their kind that
 * arrived (a filing, or a Drive share from before HF2). Each names its voice
 * notes by id (`notes`), whose audio goes home by the voice lane, never in
 * the file. `@some-ui/job-desk` owns the shapes, and each file is checked
 * with it before it is filed, so the routine never reads one the phone
 * could not.
 *
 * **JFO1 (promise): a day's untouched picks are filed once (#4388).**
 * - _Claim:_ whatever the phone's clock reads, a day's picks left untouched
 *   are said by one decisions file this phone files, and by no later one
 *   once home holds it.
 * - _Family:_ the clock moved between the digest's opening and the file, or
 *   the file and the opening (back or on, by seconds, hours or past a day) ×
 *   the app closed between or not × the clock put right after × the file read
 *   by a run, or missed, with a step in it or none × whose file said the day
 *   (this phone's, another's on the same home, this one's from before its
 *   record was restored) × whether that file's share says its days.
 * - _Proof:_ `__tests__/runtime.test.ts` "JFO1", through the runtime.
 * - _Tolerance:_ a file whose days nothing says (filed while home didn't take
 *   them with the share, `UNTOUCHED_EPOCH`, or hadn't said whether it does in
 *   the time a file waits; of more than `UNTOUCHED_MAX` days; by an earlier
 *   build, or read here by one) is known by when it was made, so there a day
 *   can be said once more, or not at all, a clock moved or not (#4395). Two phones that each
 *   file before either reads the other's share both say a day. A day another
 *   phone's file said that a run missed is that phone's to say again, so not
 *   said again if that phone is gone, nor is one this phone's own file said
 *   before its record was restored from home, which can't tell whose it was.
 *   A file a morning run missed that carried a step or said a day's untouched
 *   picks is filed again with what it carried, and its days said again, once
 *   for each run that missed them; so are the days of a file after it, read or
 *   not, where the first missed carried a step. One that held only an answer
 *   to a next step isn't filed again: home works those out from every file it
 *   holds. A file made with the clock back looks missed, once, by a run made
 *   before it that came just after; one made with the clock ahead isn't known
 *   to be missed until a run made after the time it says.
 */
import { extensionOf, fingerprintOf } from "@some-ui/core-utils"
import type { Decisions, Scouts } from "@some-ui/job-desk"
import {
  decisionsFileName,
  DecisionsSchema,
  scoutsFileName,
  ScoutsSchema,
} from "@some-ui/job-desk"

import type { JobEvent, JobsState, ShareKind, VoiceNote } from "./model"
import { refusedFile } from "./model"
import {
  deliveredThrough,
  filedShares,
  homeOutbox,
  sharesOn,
  untouchedReported,
} from "./sent"
import {
  byRecorded,
  debriefOf,
  decisionOf,
  fitNotesOf,
  isPickStep,
  pickEvents,
} from "./standing"
import { carriesPickVoice } from "./voice-forms"

export type OutgoingFile = {
  kind: ShareKind
  name: string
  /**
   * What it says, whatever it is called and whenever it was made: a file
   * home refused is known by it (`isRefusedFile`), since the name moves with
   * the day, and a scouts file's with the second.
   */
  says: string
  json: string
  /** Where in the log what it covers begins. */
  since: number
  /** The log's length it covers. */
  through: number
  /** The days whose picks it says were left untouched. */
  untouched: ReadonlyArray<string>
}

/**
 * A file the record holds but job-desk would refuse: never filed, and said
 * instead of the file, so a bad event can't silently stop the filing.
 */
type Unshareable = { kind: ShareKind; problem: string }

export type Outgoing = OutgoingFile | Unshareable | null

const pad = (n: number): string => String(n).padStart(2, "0")

/** `20261018T145200` in local time: a stamp that sorts and names a file. */
function stampOf(at: Date): string {
  const day = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}`
  return `${day}T${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`
}

/** Names `ids` `<prefix>_voice-<n>.<ext>`, `n` counting from `first`. */
function voiceNames(
  voice: ReadonlyArray<VoiceNote>,
  ids: ReadonlyArray<string>,
  prefix: string,
  first: number
): Array<{ id: string; name: string }> {
  return ids.map((id, i) => {
    const note = voice.find((n) => n.id === id)
    const ext = extensionOf(note?.mimeType ?? "audio/webm")
    return { id, name: `${prefix}_voice-${first + i}.${ext}` }
  })
}

/** A pick's voice notes in the order recorded, numbered across all its events: the same names on every phone. */
function pickVoice(
  state: JobsState,
  day: string,
  pickId: string
): Array<{ id: string; name: string }> {
  const ids = pickEvents(state.log, day, pickId).flatMap((e) =>
    carriesPickVoice(e) ? e.voice : []
  )
  return voiceNames(state.voice, ids, `${day}_${pickId}`, 1)
}

function since(state: JobsState, kind: ShareKind): ReadonlyArray<JobEvent> {
  return state.log.slice(deliveredThrough(state, kind))
}

/**
 * `decisions-<day>.json`: each pick decided or debriefed since the last
 * decisions share that arrived, as it stands now; the picks of an earlier
 * day's digest nobody touched; disagreements, outcomes and outcomes taken
 * back since; my answers to next steps, and the board messages I read. Null when there is nothing new to say.
 */
export function decisionsFile(
  state: JobsState,
  day: string,
  at: string
): Outgoing {
  const fresh = since(state, "decisions")
  const touched = new Map<string, { day: string; pickId: string }>()
  for (const e of fresh) {
    if (isPickStep(e)) touched.set(`${e.day}/${e.pickId}`, e)
  }

  const picks: Decisions["picks"] = []
  const notes: Record<string, string> = {}
  const untouched: Array<string> = []
  for (const digest of state.digests) {
    const stale = digest.day < day && !untouchedReported(state, digest.day)
    if (stale) untouched.push(digest.day)
    for (const pick of digest.picks) {
      const key = `${digest.day}/${pick.id}`
      const decision = decisionOf(state, digest.day, pick.id)
      if (!touched.has(key) && !(stale && decision === null)) continue
      // In the order recorded, as `decisionOf` reads them (TP1).
      const events = pickEvents(state.log, digest.day, pick.id)
      const passed = events.filter((e) => e.type === "passed").at(-1)
      const decider = events
        .filter(
          (e) =>
            e.type === "passed" || e.type === "taken" || e.type === "archived"
        )
        .at(-1)
      const debrief = debriefOf(state, digest.day, pick.id)
      // Whatever the pick's decision now: a note goes out once.
      const fit = fitNotesOf(state, digest.day, pick.id)
      const names = pickVoice(state, digest.day, pick.id)
      const nameOf = (id: string): string => {
        const name = names.find((n) => n.id === id)?.name ?? id
        notes[name] = id
        return name
      }
      picks.push({
        day: digest.day,
        pickId: pick.id,
        fingerprint: pick.fingerprint,
        id: decider?.id ?? null,
        decision: decision ?? "untouched",
        reasons:
          decision === "passed" && passed?.type === "passed"
            ? [...passed.reasons]
            : [],
        note:
          decision === "passed" && passed?.type === "passed" ? passed.note : "",
        voice:
          decision === "passed" && passed?.type === "passed"
            ? passed.voice.map(nameOf)
            : [],
        debrief:
          decision === "taken" && debrief
            ? {
                id: debrief.id,
                minutes: debrief.minutes,
                friction: debrief.friction,
                frictionChips: [...debrief.chips],
                what: debrief.what,
                voice: debrief.voice.map(nameOf),
                result: debrief.result,
              }
            : null,
        fit: fit.map((e) => ({
          id: e.id,
          note: e.note,
          voice: e.voice.map(nameOf),
        })),
      })
    }
  }
  const disagreements = fresh.flatMap((e) =>
    e.type === "disagree"
      ? [{ id: e.id, fingerprint: e.fingerprint, note: e.note }]
      : []
  )
  // An outcome home read from mail is home's own: the run reads it from
  // the mailbox, so no decisions file carries it back (#3789).
  const outcomes = fresh.flatMap((e) =>
    e.type === "outcome" && e.source !== "mail"
      ? [
          {
            id: e.id,
            fingerprint: e.fingerprint,
            event: e.event,
            on: e.on,
            note: e.note,
          },
        ]
      : []
  )
  const withdrawals = fresh.flatMap((e) =>
    e.type === "outcome-withdrawn" ? [{ id: e.id, outcome: e.outcomeId }] : []
  )
  // Every answer to a next step: the mail pass reads them so it writes no deck
  // for one I already answered (JOBMAIL-STEP), and the newest stands. Never my
  // words, my reason or how ready I felt: no run reads them, and the file
  // leaves home (C3087).
  const nextSteps = fresh.flatMap((e) => {
    // One put aside still waits on me, so no run may take it for answered.
    if (e.type !== "answered" || e.answer === "later") return []
    const { id, at, outcomeId, answer } = e
    const on = e.answer === "scheduled" ? e.on : undefined
    return [{ id, at, outcomeId, answer, ...(on === undefined ? {} : { on }) }]
  })
  // What a board's message asks, for the run to draft an answer to (#4715):
  // the newest I read of each request.
  const messages = [
    ...new Map(
      byRecorded(fresh.filter((e) => e.type === "message-read")).map((e) => [
        e.outcomeId,
        { id: e.id, at: e.at, outcomeId: e.outcomeId, asks: e.asks },
      ])
    ).values(),
  ]
  if (
    picks.length +
      disagreements.length +
      outcomes.length +
      withdrawals.length +
      nextSteps.length +
      messages.length ===
    0
  )
    return null

  const parsed = DecisionsSchema.safeParse({
    schema: "some-ui.job-decisions/1",
    day,
    digestDay: newestDay(picks) ?? state.digests.at(-1)?.day ?? day,
    sharedAt: at,
    picks,
    notes,
    disagreements,
    outcomes,
    withdrawals,
    nextSteps,
    ...(messages.length === 0 ? {} : { messages }),
  })
  if (!parsed.success) return unshareable("decisions", parsed.error.issues)
  const file: Decisions = parsed.data
  return {
    kind: "decisions",
    name: freeName(state, day),
    says: fingerprintOf({ ...file, day: "", digestDay: "", sharedAt: "" }),
    json: JSON.stringify(file, null, 2),
    since: deliveredThrough(state, "decisions"),
    through: state.log.length,
    untouched,
  }
}

/**
 * The day's next decisions file's name: after every share of the day, and
 * past any name home holds another phone's file under (a `409`, TP1).
 */
function freeName(state: JobsState, day: string): string {
  const taken = new Set(state.home.takenFiles)
  let n = sharesOn(state, "decisions", day) + 1
  while (taken.has(decisionsFileName(day, n))) n += 1
  return decisionsFileName(day, n)
}

/** `scouts-<stamp>.json`: every scout added since the last one that arrived. */
export function scoutsFile(state: JobsState, at: Date): Outgoing {
  const fresh = since(state, "scouts").filter((e) => e.type === "scout")
  if (fresh.length === 0) return null
  const stamp = stampOf(at)
  const notes: Record<string, string> = {}
  const scouts: Scouts["scouts"] = fresh.map((e) => {
    // By the scout, never the share: a retry names the same audio the same.
    const names = voiceNames(state.voice, e.voice, e.scout.id, 1)
    for (const { id, name } of names) notes[name] = id
    return { ...e.scout, voice: names.map((n) => n.name), addedAt: e.at }
  })
  const parsed = ScoutsSchema.safeParse({
    schema: "some-ui.job-scouts/1",
    sharedAt: at.toISOString(),
    scouts,
    notes,
  })
  if (!parsed.success) return unshareable("scouts", parsed.error.issues)
  const file: Scouts = parsed.data
  return {
    kind: "scouts",
    name: scoutsFileName(stamp),
    says: fingerprintOf({ ...file, sharedAt: "" }),
    json: JSON.stringify(file, null, 2),
    since: deliveredThrough(state, "scouts"),
    through: state.log.length,
    untouched: [],
  }
}

/** The newest digest day `picks` answer, if any. */
function newestDay(picks: Decisions["picks"]): string | null {
  return picks.reduce<string | null>(
    (newest, p) => (newest === null || p.day > newest ? p.day : newest),
    null
  )
}

function unshareable(
  kind: ShareKind,
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>
): Unshareable {
  const issue = issues.at(0)
  const where = issue
    ? `${issue.path.map(String).join(".")}: ${issue.message}`
    : ""
  return {
    kind,
    problem: `This phone holds something the morning run can't read, so it isn't sharing ${kind} yet (${where}).`,
  }
}

/** Whether `outgoing` is a file to file. */
export function isFile(outgoing: Outgoing): outgoing is OutgoingFile {
  return outgoing !== null && !("problem" in outgoing)
}

/**
 * Whether an exchange files nothing yet: the record never had all of home's
 * (JR1). Its events go home all the same.
 */
export const holdsFilesBack = ({ home }: JobsState): boolean =>
  !home.recordRead && home.recordLacks > 0

/** Whether home, as it is now, refused a file of this kind that says the same. */
export const isRefusedFile = (
  { home }: JobsState,
  { kind, says }: OutgoingFile
): boolean => home.refusedFiles.includes(refusedFile(kind, says))

/**
 * Of the files of the record for the morning run: how many were filed with
 * home, by this phone or another, and of `files`, those an exchange would
 * file now, how many wait and how many home refused. One waits only once
 * home has the steps it is made of, which are counted till then, and none
 * while files are held back (`holdsFilesBack`), since no send would take it.
 */
export function filesCounts(
  state: JobsState,
  files: ReadonlyArray<OutgoingFile>
): {
  readonly held: number
  readonly waiting: number
  readonly refused: number
} {
  const refused = files.filter((file) => isRefusedFile(state, file)).length
  return {
    held: filedShares(state),
    waiting:
      homeOutbox(state).length > 0 || holdsFilesBack(state)
        ? 0
        : files.length - refused,
    refused,
  }
}
