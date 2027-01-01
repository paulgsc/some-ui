/**
 * What each kind of voice note is told home as (LA13): one family of pure
 * mappers, each from the record one store keeps to a `VoiceOut` said `of` a
 * `VoiceOf` (`lib/voice-home/model.ts`). Which of them are on this phone is
 * `./voice-candidates`'s to read; this module reads no store.
 *
 * - a reflection said aloud (`lib/reflection-voice`), recorded again or set
 *   aside or not (MIC5): `reflection`, its session, when it was said;
 * - a Jobs voice note (`lib/jobs`), once an event names it, or once the
 *   event that records its form files it out of the draft, or its form is
 *   given up on (#2443): `jobs`, the pick (`<day>:<pick>`) or scout, when
 *   that event was made, or it was said; why I let an ask pass, said aloud,
 *   the same way but as `jobs-answer`, the ask by its id, which no routine
 *   reads (C3095);
 * - the drama's next scene said aloud (`lib/scene-voice`), once it is kept,
 *   asked for or not, set aside or not (HF2, #2177; MIC5): `scene`,
 *   `next-scene` (an ask names it by its id), when it was kept;
 * - a game bite (`lib/game-bites`), once Undo and the question of what it
 *   was about are closed: `game`, the game's ESPN id, when it was kept, and
 *   every field it keeps;
 * - a Studio take still on the phone (`@some-ui/soundbites`' `notesForHome`,
 *   handed in as the app starts, `lib/studio-keeping`): `studio`, the take as
 *   `<project>:<shot>:<take>`, when it was recorded; one an
 *   earlier home held is offered to the home paired with now (#4300);
 * - a soundbite (`@some-ui/soundbites`' store, handed in then too,
 *   `lib/soundbite-keeping`; HF5 #2180): `soundbite`, how it came to be
 *   recorded, when it was; its record goes as a study note (`./notes`);
 * - a note said on a screen (`lib/speak`, #4724): `soundbite` too, what it is
 *   about (`jobs:brief:<id>`), when said; it has no record;
 * - a grammar-lens take (`lib/lens-takes`): `lens`, the line, when taken;
 * - a hunch spoken in the shop (`lib/hunch-takes`): `hunch`, the hunch's
 *   name, when said;
 * - a day said for Clock (`lib/day-takes`, CLK9): `day`, the ISO date it is
 *   about, when said;
 * - a LeetType spoken answer's take (`lib/leetype-takes`): `leetype`, the
 *   session file and screen, when taken; its note goes as a study note;
 * - a Rust Rounds note (`lib/rust-rounds`, RR6 #2237): `rust-round`, the card
 *   it was said on as `@some-ui/rust-rounds`' `homeRef` names it, when taken;
 *   its transcript reaches the tutor through the mailbox; once home holds
 *   it, its audio leaves this phone and the note stays listed, heard from
 *   home after (`./voice-audio`);
 * - a take on a week's ticket (`lib/rust-rounds`' `rustWeekDesk`, RR13
 *   #2688): `rust-round`, the week and ticket as `<week>:<ticket>`, when
 *   taken, but only once its week is sent: until then it waits on the phone
 *   (`waits`), as a new idea's take does;
 * - a take of the interview week (`lib/interview-week`'s `interviewDesk`,
 *   IW5): `interview`, its line as IW1 names it (`<week>:<question>` for an
 *   answer, `<week>:read:<card>` for a read), when taken, once its
 *   page is left (IW20);
 * - a Studio idea answer's take (`lib/idea-takes`, MIC10): `studio`, the
 *   answer as `idea:<idea>:<question>`, when taken; home gives its words back
 *   to the idea screen (`./heard`). A new idea's take (ST26) goes the same
 *   way, but only once its idea is sent: until then it waits on the phone
 *   (`waits`), and its desk lists it for nobody here; an answer of an idea
 *   on home said again (#2579) the same way, from a desk of its own, once
 *   its idea is sent again, when the take it replaces is set aside on home
 *   (`lib/idea-takes`' `setAsideReplaced`);
 * - a take with no scene yet, recorded on Takes on home (`lib/library-takes`,
 *   ST32): `studio`, named by its own id as `take:<id>`, when taken; home
 *   lists it with every take it keeps, and ST30 attaches it to a scene by
 *   that id.
 *
 * The family is keyed by the store a note is kept in, not by `VoiceOf`
 * alone: `studio` is told from Studio's takes, idea takes and takes with no
 * scene, and `rust-round` from a card's notes and a week's tickets, each
 * with its own ref, so no one table over `VoiceOf` can hold it.
 */
import { assertNever } from "@some-ui/core-utils"
import type { KeptBite } from "@some-ui/game-week"
import type { Soundbite } from "@some-ui/soundbites"
import { spokenPartOfLine } from "@some-ui/video-render/spoken-line"

import type { DayTake } from "@/lib/day-takes"
import type { HunchTake } from "@/lib/hunch-takes"
import type { IdeaTake } from "@/lib/idea-takes"
import type { JobEvent, JobsState } from "@/lib/jobs/model"
import { askOf, namedBy } from "@/lib/jobs/voice-forms"
import type { LeetypeTake } from "@/lib/leetype-takes"
import type { LensTake } from "@/lib/lens-takes"
import type { LibraryTake } from "@/lib/library-takes"
import type { QuickfireTake } from "@/lib/quickfire"
import type { RustRoundTake } from "@/lib/rust-rounds"
import type { KeptSceneNote } from "@/lib/scene-voice"
import type { Reflection } from "@/lib/session-reflection/policy"
import type { SpokenNote } from "@/lib/speak"
import type { Take as DeskTake } from "@/lib/takes-desk"
import type { VoiceOf, VoiceOut } from "@/lib/voice-home/model"

/**
 * When a note was set aside (D3), ISO 8601, as its store recorded it
 * (`standing` and `setAsideAt`); null for one set aside with no time it can
 * read (before stores noted when, or a time that is no time); undefined for
 * one not set aside, a Redo's `earlier` included, which owes home no mark.
 * Its mark was owed at Let go (`lib/voice-marks`); this is how a pass owes
 * it for one set aside before that.
 */
export function asideAt(kept: object | undefined): string | null | undefined {
  if (kept === undefined) return undefined
  if (Reflect.get(kept, "standing") !== "set-aside") return undefined
  const at: unknown = Reflect.get(kept, "setAsideAt")
  const ms =
    typeof at === "number" ? at : typeof at === "string" ? Date.parse(at) : NaN
  // A number past the dates a Date can hold is no time either.
  const when = new Date(ms)
  return Number.isFinite(when.getTime()) ? when.toISOString() : null
}

/** A finished voice reflection, as home is told it; null for any other. */
export function reflectionNote(reflection: Reflection): VoiceOut | null {
  const { body } = reflection
  // One whose recording home deleted for good has none to send (HEARD4).
  if (body.kind !== "voice" || body.deletedAt !== undefined) return null
  return {
    id: reflection.id,
    of: "reflection",
    ref: reflection.sessionId,
    at: reflection.createdAt,
    contentType: body.mimeType,
  }
}

/** What a Jobs event's voice notes belong to; null for an event that names none of its own. */
function jobsRef(event: JobEvent): string | null {
  switch (event.type) {
    case "passed":
    case "fit-note":
    case "debrief": {
      return `${event.day}:${event.pickId}`
    }
    case "scout": {
      return event.scout.id
    }
    case "answered": {
      return event.outcomeId
    }
    case "taken":
    case "archived":
    case "resume-ready":
    case "apply-opened":
    case "read":
    case "outcome":
    case "applied":
    case "mail-waiting":
    case "step-settled":
    case "going-on":
    case "mail-ties":
    case "suggested":
    case "step-booking":
    case "outcome-withdrawn":
    case "disagree":
    case "shared":
    case "arrived": {
      // A share names notes other events named first.
      return null
    }
    default: {
      return assertNever(event)
    }
  }
}

/**
 * Each voice note the Jobs record names, as home is told it, by the first
 * event that names it, and each filed without one (`VoiceNote`'s `filed`). A
 * note whose entry is gone (let go, or home holds it) is left out. One whose
 * entry stays but whose audio is gone is offered, found gone and named as
 * such (LA14).
 */
export function jobsNotes(state: JobsState): Array<VoiceOut> {
  const types = new Map(state.voice.map((note) => [note.id, note.mimeType]))
  const notes = new Map<string, VoiceOut>()
  for (const event of state.log) {
    const ref = jobsRef(event)
    if (ref === null) continue
    const of = event.type === "answered" ? "jobs-answer" : "jobs"
    for (const id of namedBy(event)) {
      const contentType = types.get(id)
      if (contentType === undefined || notes.has(id)) continue
      notes.set(id, { id, of, ref, at: event.at, contentType })
    }
  }
  // Notes no event names go home once filed (#2443): a form's out of its
  // draft (recorded again or set aside) with the event that recorded it, and
  // all of a form given up on.
  for (const note of state.voice) {
    if (note.filed === undefined || notes.has(note.id)) continue
    notes.set(note.id, {
      id: note.id,
      of: askOf(note.owner) === null ? "jobs" : "jobs-answer",
      ref: note.filed.ref,
      at: note.filed.at,
      contentType: note.mimeType,
    })
  }
  return [...notes.values()]
}

/**
 * A scene note, as home is told it. One kept before the phone noted when is
 * told home as of now.
 */
export function sceneNote(note: KeptSceneNote, now: Date): VoiceOut {
  return {
    id: note.id,
    of: "scene",
    ref: "next-scene",
    at: note.at ?? now.toISOString(),
    contentType: note.mimeType,
  }
}

/**
 * `text` as a `ref` home takes: letters, digits, `.`, `_`, `:` and `-`, at
 * most 200; anything else becomes `-`.
 */
export function refOf(text: string): string {
  const ref = text.replace(/[^\w.:-]+/g, "-").slice(0, 200)
  return ref === "" ? "-" : ref
}

/**
 * A desk's take, as home is told it: a note `of` a kind, its ref read from
 * the take (by default its line, as a ref home takes). Each desk's note
 * below is one of these.
 */
const deskNote =
  (of: VoiceOf, ref: (take: DeskTake) => string = (take) => refOf(take.line)) =>
  (take: DeskTake): VoiceOut => ({
    id: take.id,
    of,
    ref: ref(take),
    at: new Date(take.takenAt).toISOString(),
    contentType: take.mimeType,
  })

/** A hunch spoken in the shop, as home is told it: its ref is the hunch's name. */
export const hunchNote: (take: HunchTake) => VoiceOut = deskNote("hunch")

/** Why a Quickfire pick was made, as home is told it: its ref is the card's. */
export const quickfireNote: (take: QuickfireTake) => VoiceOut =
  deskNote("quickfire")

/** A day said for Clock, as home is told it: its ref is the ISO date it is about. */
export const dayNote: (take: DayTake) => VoiceOut = deskNote("day")

/** A grammar-lens take, as home is told it. */
export const lensNote: (take: LensTake) => VoiceOut = deskNote("lens")

/** A LeetType spoken answer's take (its `line` is `<file>#<screen>`), as home is told it. */
export const leetypeNote: (take: LeetypeTake) => VoiceOut = deskNote(
  "leetype",
  (take) => refOf(take.line.replace("#", ":"))
)

/**
 * A Rust Rounds note, as home is told it: by `ref`, what its line names
 * (`rustRoundRef`); null while it names no card truly, and the note
 * waits on this phone.
 */
export function rustRoundNote(
  take: RustRoundTake,
  ref: (line: string) => string | null
): VoiceOut | null {
  const named = ref(take.line)
  return named === null
    ? null
    : {
        id: take.id,
        of: "rust-round",
        ref: named,
        at: new Date(take.takenAt).toISOString(),
        contentType: take.mimeType,
      }
}

/**
 * A week's take named by its line, as home is told it, said `of`: a Rust
 * Rounds ticket's (`<week>:<ticket>`, RR13) or the interview week's
 * (`<week>:<question>` or `<week>:read:<card>`, IW1). Its ref is its line.
 */
export const lineNote = (
  of: "rust-round" | "interview"
): ((take: DeskTake) => VoiceOut) => deskNote(of, (take) => take.line)

/**
 * A take on the desk of Studio's answers, as home is told it: a Studio note
 * under its `line`, `idea:<idea>:<question>` for an idea's answer (an ask's
 * ref, `answerRef`, for an answer recorded before asks left the phone,
 * C1097), which home reads as any other.
 */
export const ideaNote: (take: IdeaTake) => VoiceOut = deskNote("studio")

/**
 * A take with no scene yet (ST32), as home is told it: a Studio note named
 * by its own id, so a scene can name it later (ST30). Home lists it as a
 * take (`GET /voice-notes/takes`) and deletes it from My data as one. A
 * spoken card's part read on the same desk (W5, `lib/studio-spoken`) is
 * named by its part's line instead (`spoken:<card>.<part>`, C807), which
 * home keeps as a take with no scene too.
 */
export const libraryNote: (take: LibraryTake) => VoiceOut = deskNote(
  "studio",
  (take) =>
    refOf(spokenPartOfLine(take.line) === null ? `take:${take.id}` : take.line)
)

/**
 * A note said on a screen, as home is told it: a soundbite whose ref is what
 * it is about (`lib/speak/subjects`), where one from the Soundbites page says
 * how it came to be recorded.
 */
export const spokenNote: (take: SpokenNote) => VoiceOut = deskNote("soundbite")

/** A soundbite, as home is told it. */
export function soundbiteNote(bite: Soundbite): VoiceOut {
  return {
    id: bite.id,
    of: "soundbite",
    ref: bite.context.source,
    at: bite.recordedAt,
    contentType: bite.mimeType,
  }
}

/** A game bite, as home is told it. */
export function gameNote(bite: KeptBite): VoiceOut {
  return {
    id: bite.id,
    of: "game",
    ref: bite.gameId,
    at: bite.at,
    contentType: bite.contentType,
    fields: bite.fields,
  }
}
