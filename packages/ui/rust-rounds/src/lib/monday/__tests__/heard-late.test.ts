/**
 * HRL1 (#4188): what the owner said for the routine to read is given to a
 * Monday after home made it out, whenever that was. Over what was said,
 * when home heard it, and whether the week's essay is written.
 */
import type { MailboxFile } from "@rust-rounds/lib/monday/bundle"
import { prepare } from "@rust-rounds/lib/monday/bundle"
import type { WeekRecord } from "@rust-rounds/lib/monday/record"
import {
  TranscriptSchema,
  WeekRecordSchema,
} from "@rust-rounds/lib/monday/record"
import {
  SAMPLE_BRIEF,
  SAMPLE_NOW,
  SAMPLE_RECORDS,
  SAMPLE_TRANSCRIPTS,
} from "@rust-rounds/lib/monday/sample"
import { describe, expect, it } from "vitest"

const WEEK = "2026-w46"
const AT = "2026-11-14T20:12:00.000Z"
const WORDS = "What the owner said, whenever home heard it."
const NOTE = "note-late"

/** The sample week's record with nothing said but its answers. */
const HELD: WeekRecord = {
  ...WeekRecordSchema.parse(SAMPLE_RECORDS[0]),
  pastes: [],
}

/** The week's record with one thing said in `note-late`, for each kind no essay carries. */
const SAID: Readonly<Record<string, WeekRecord>> = {
  "what's in the way at a step": {
    ...HELD,
    friction: [
      { ticket: "QM-311", step: "academy", take: NOTE, recordedAt: AT },
    ],
  },
  "what was said about a pasted error": {
    ...HELD,
    pastes: [{ at: AT, text: "error[E0502]", note: NOTE }],
  },
  "a thought on a reading": {
    ...HELD,
    reflections: [
      { ticket: "QM-311", reading: 1, at: AT, take: NOTE, recordedAt: AT },
    ],
  },
  "a focus": { ...HELD, focus: [{ at: AT, take: NOTE, recordedAt: AT }] },
}

const heardAs = (
  verdict: "garbled" | "nothing_said" | null,
  text = WORDS
): MailboxFile => ({
  name: `transcript-${NOTE}-1.json`,
  body: {
    ...TranscriptSchema.parse(SAMPLE_TRANSCRIPTS[0]?.body),
    note: NOTE,
    text,
    ...(verdict === null ? {} : { verdict: { kind: verdict } }),
  },
})

/** A week's essay as each run may find it: owed now, already put, or held up by a take home hasn't heard. */
const ESSAY = {
  owed: { brief: SAMPLE_BRIEF, transcripts: SAMPLE_TRANSCRIPTS },
  written: {
    brief: [...SAMPLE_BRIEF, { name: `rust-essay-${WEEK}.json`, body: {} }],
    transcripts: SAMPLE_TRANSCRIPTS,
  },
  waiting: { brief: SAMPLE_BRIEF, transcripts: SAMPLE_TRANSCRIPTS.slice(1) },
} as const

/** How many times a run gives the words, in next week's frame and in an essay's part, and what it lists as said, words or not. */
const given = (
  record: WeekRecord,
  essay: keyof typeof ESSAY,
  late: ReadonlyArray<MailboxFile>
): { next: number; essays: number; listed: number } => {
  const { brief, transcripts } = ESSAY[essay]
  const { bundle } = prepare({
    now: SAMPLE_NOW,
    brief,
    records: [record],
    transcripts: [...transcripts, ...late],
  })
  if (bundle.next === null) throw new Error("next week is already there")
  expect(bundle.essays.length).toBe(essay === "owed" ? 1 : 0)
  expect(bundle.waiting.length).toBe(essay === "waiting" ? 1 : 0)
  const times = (of: unknown): number =>
    JSON.stringify(of).split(WORDS).length - 1
  const { inTheWay, pastesSaid, reflections, focus } = bundle.next
  return {
    next: times(bundle.next),
    essays: times(bundle.essays),
    listed: [inTheWay, pastesSaid, reflections, focus].flat().length,
  }
}

describe("HRL1: what the owner said reaches a Monday however late home hears it", () => {
  for (const [what, record] of Object.entries(SAID))
    for (const essay of ["owed", "written", "waiting"] as const) {
      // An error seeds a ticket the Monday its week's essay is written, and
      // what was said about it goes with it then.
      const waits = record.pastes[0]?.note === NOTE && essay === "waiting"
      it(`gives ${what} ${waits ? "with its error, not before" : "once"}, its week's essay ${essay}`, () => {
        // Not heard yet, nothing made out, or blank words with no verdict: in
        // none of the four lists, not as a null either.
        for (const late of [
          [],
          [heardAs("garbled")],
          [heardAs("nothing_said")],
          [heardAs(null, " ")],
        ])
          expect(given(record, essay, late)).toEqual({
            next: 0,
            essays: 0,
            listed: 0,
          })
        // A seed carries what was said about it, on the seed itself.
        const seeded = record.pastes[0]?.note === NOTE && essay === "owed"
        expect(given(record, essay, [heardAs(null)])).toEqual({
          next: waits ? 0 : 1,
          essays: 0,
          listed: waits || seeded ? 0 : 1,
        })
      })
    }

  it("names the error what was said is about", () => {
    const record = SAID["what was said about a pasted error"]
    if (record === undefined) throw new Error("shape")
    const { bundle } = prepare({
      now: SAMPLE_NOW,
      ...ESSAY.written,
      records: [record],
      transcripts: [...SAMPLE_TRANSCRIPTS, heardAs(null)],
    })
    expect(bundle.next?.seeds).toEqual([])
    expect(bundle.next?.pastesSaid).toEqual([
      { week: WEEK, at: AT, text: "error[E0502]", said: WORDS },
    ])
  })
})
