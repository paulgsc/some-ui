/**
 * Clock's facts as the owner gives them (#3708, CLK5; CLK12, CLK13): a day's
 * shift or the day off, an appointment or errand and its removal, and what
 * adding one does to its day, said before it is added. Pure: the facts, the
 * policy and a stamp in, records and effects out. Each record is new; a
 * day's newest shift and an event's newest record hold (`fold`).
 */
import type { Stamp } from "@/lib/clock/day"
import { wholeWord } from "@/lib/clock/plan"
import type { ClockPolicy } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import type {
  ClockEvent,
  Day,
  Facts,
  Game,
  Minute,
  Shift,
  Span,
} from "@/lib/clock/types"
import { DAY, dayOf } from "@/lib/clock/types"

/** A day's shift as the owner gives it, or the day as off. */
export type ShiftSaid =
  | { readonly k: "shift"; readonly span: Span }
  | { readonly k: "off" }

/** The record that keeps `day`'s shift as said: the newest of a day holds. */
export function shiftRecord(
  day: Day,
  said: ShiftSaid,
  stamp: Stamp
): ClockRecord {
  return {
    id: stamp.id,
    kind: "shift",
    day,
    recordedAt: stamp.at,
    body:
      said.k === "off" ? { off: true } : { ...said.span, source: "corrected" },
  }
}

/** An appointment or errand as the owner adds it. */
export type EventDraft = Span & {
  readonly kind: ClockEvent["kind"]
  readonly note: string
}

/** The record that adds `draft`, under the stamp's id as the event's own. */
export function eventRecord(draft: EventDraft, stamp: Stamp): ClockRecord {
  return {
    id: stamp.id,
    kind: "event",
    day: dayOf(draft.from),
    recordedAt: stamp.at,
    body: {
      id: stamp.id,
      kind: draft.kind,
      from: draft.from,
      until: draft.until,
      note: draft.note.trim(),
    },
  }
}

/** The record that puts `event` back after its removal: a newer record of its id, as it was. */
export function restoreRecord(event: ClockEvent, stamp: Stamp): ClockRecord {
  return {
    id: stamp.id,
    kind: "event",
    day: dayOf(event.from),
    recordedAt: stamp.at,
    body: { ...event },
  }
}

/** The record that removes `event` (C1757): a newer record of its id, `removed`. */
export function removalRecord(event: ClockEvent, stamp: Stamp): ClockRecord {
  return {
    id: stamp.id,
    kind: "event",
    day: dayOf(event.from),
    recordedAt: stamp.at,
    body: { ...event, removed: true },
  }
}

/** One thing adding an event does to its day, as the sheet says it before Add. */
export type Effect =
  | { readonly k: "empty" }
  /** It covers the whole shift: Clock counts no work that day. */
  | { readonly k: "covers-shift" }
  /** It runs into the start of the day's shift: work starts after it. */
  | { readonly k: "work-after"; readonly at: Minute }
  /** It falls in the day's shift: work stops at its start, and picks up after it unless it runs past the shift's end. */
  | {
      readonly k: "work-stops"
      readonly at: Minute
      readonly resumes: Minute | null
    }
  /** An appointment that takes the whole day: Clock plans nothing in these hours. */
  | { readonly k: "whole-day"; readonly span: Span }
  /** An appointment: Clock guesses the hours either side are taken. */
  | { readonly k: "around"; readonly before: number; readonly after: number }
  /** An errand takes only its own time. */
  | { readonly k: "errand" }

/** What adding `draft` does to its day, in order. */
export function effectsOf(
  draft: EventDraft,
  facts: Facts,
  policy: ClockPolicy
): ReadonlyArray<Effect> {
  if (draft.until <= draft.from) return [{ k: "empty" }]
  const out: Array<Effect> = []
  const day = dayOf(draft.from)
  // A shift can start the day before or run past midnight, so the shift it
  // meets may be filed under the day either side.
  const shift = [day, day - 1, day + 1]
    .map((d) => facts.shiftOn(d))
    .find(
      (s): s is Shift =>
        s !== null && draft.from < s.until && draft.until > s.from
    )
  if (shift !== undefined)
    out.push(
      draft.from <= shift.from && draft.until >= shift.until
        ? { k: "covers-shift" }
        : draft.from <= shift.from
          ? { k: "work-after", at: draft.until }
          : {
              k: "work-stops",
              at: draft.from,
              resumes: draft.until < shift.until ? draft.until : null,
            }
    )
  const appt = policy.around.appointment
  if (draft.kind === "errand") out.push({ k: "errand" })
  else if (wholeWord(draft.note, appt.wholeDay))
    out.push({
      k: "whole-day",
      span: {
        from: day * DAY + appt.wholeDayFrom,
        until: day * DAY + appt.wholeDayUntil,
      },
    })
  else out.push({ k: "around", before: appt.before, after: appt.after })
  return out
}

/** Each of `count` days from `start`: its shift, or null for a day off. */
export function shiftsOf(
  start: Day,
  count: number,
  facts: Facts
): ReadonlyArray<{ readonly day: Day; readonly shift: Shift | null }> {
  return Array.from({ length: count }, (_, i) => ({
    day: start + i,
    shift: facts.shiftOn(start + i),
  }))
}

/** Appointments and errands from yesterday on, soonest first. */
export const eventsAhead = (
  events: ReadonlyArray<ClockEvent>,
  today: Day
): ReadonlyArray<ClockEvent> =>
  events
    .filter((e) => dayOf(e.until - 1) >= today - 1)
    .sort((a, b) => a.from - b.from)

/** Games not yet over at `now`, soonest first. */
export const gamesAhead = (
  games: ReadonlyArray<Game>,
  now: Minute
): ReadonlyArray<Game> =>
  games
    .filter((g) => g.kickoff + g.minutes > now)
    .sort((a, b) => a.kickoff - b.kickoff)
