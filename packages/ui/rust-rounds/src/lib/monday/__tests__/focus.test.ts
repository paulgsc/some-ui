/**
 * Monday folds what the owner asked to focus on (RR34 B2, C2567): each
 * focus said in a week home made final, that no ticket names yet, gets a
 * ticket of its own in next week, before pasted errors and topics.
 */
import type { MailboxFile, Prepared } from "@rust-rounds/lib/monday/bundle"
import { fociToFold, prepare } from "@rust-rounds/lib/monday/bundle"
import { finish } from "@rust-rounds/lib/monday/finish"
import { heardByNote, WeekRecordSchema } from "@rust-rounds/lib/monday/record"
import {
  SAMPLE_BRIEF,
  SAMPLE_NOW,
  SAMPLE_RECORDS,
  SAMPLE_TRANSCRIPTS,
  SAMPLE_VALUES,
} from "@rust-rounds/lib/monday/sample"
import sampleRuns from "@rust-rounds/lib/monday/sample/runs.json"
import type { Focus, Seed } from "@rust-rounds/lib/monday/topics"
import { chooseTopics, FOCUS_MOST } from "@rust-rounds/lib/monday/topics"
import { ValuesSchema } from "@rust-rounds/lib/monday/values"
import { QUILLMOSS_WEEK } from "@rust-rounds/lib/sample-week"
import { readWeek } from "@rust-rounds/lib/week-check"
import type { RustcRun } from "@some-ui/program-proof"
import { RustcRunSchema } from "@some-ui/program-proof"
import { describe, expect, it } from "vitest"
import { z } from "zod"

const RUNS: Record<string, RustcRun> = z
  .record(z.string(), RustcRunSchema)
  .parse(sampleRuns)

const AT = "2026-11-13T18:30:00.000Z"
const LINE = `2026-w46:FOCUS:${AT}`
const SAID = "Get me fluent in home deploy's commands, toward a cheat sheet."

/** What home heard in the take `note`, said for `ref`. */
const transcript = (note: string, ref: string, text: string): MailboxFile => ({
  name: `transcript-${note}-1.json`,
  body: {
    schema: "some-ui.voice-transcript/1",
    note,
    of: "rust-round",
    ref,
    at: AT,
    text,
    language: "en",
    model: "ggml-small.en",
    heardAt: AT,
  },
})

/** The sample's week 46 record with one focus said, its take `note-focus`. */
const recordWithFocus = (): unknown => ({
  ...WeekRecordSchema.parse(SAMPLE_RECORDS[0]),
  focus: [{ at: AT, take: "note-focus", recordedAt: AT }],
})

const focusAt = (at: string): Focus => ({
  week: "2026-w46",
  at,
  line: `2026-w46:FOCUS:${at}`,
  said: "something",
})

const seedAt = (at: string): Seed => ({
  week: "2026-w46",
  at,
  text: "error[E0502]",
  said: null,
})

describe("fociToFold (C2567)", () => {
  const record = WeekRecordSchema.parse(recordWithFocus())
  const heard = heardByNote([transcript("note-focus", LINE, SAID)])

  it("lists a focus home heard, with what it heard", () => {
    expect(
      fociToFold({ weeks: [], finals: [record], heard, ending: new Set() })
    ).toEqual({
      foci: [{ week: "2026-w46", at: AT, line: LINE, said: SAID }],
      unheardFocus: [],
    })
  })

  it("leaves out a focus a ticket of any week already names", () => {
    const [first, ...rest] = QUILLMOSS_WEEK.tickets
    if (first === undefined) throw new Error("the sample week changed shape")
    const folded = {
      ...QUILLMOSS_WEEK,
      tickets: [{ ...first, focus: LINE }, ...rest],
    }
    expect(
      fociToFold({
        weeks: [folded],
        finals: [record],
        heard,
        ending: new Set(),
      }).foci
    ).toEqual([])
  })

  it("says a focus home heard nothing in only the Monday its week's essay is written", () => {
    const garbled = transcript("note-focus", LINE, "")
    const unheard = heardByNote([
      {
        ...garbled,
        body: {
          ...z.looseObject({}).parse(garbled.body),
          verdict: { kind: "garbled" },
        },
      },
    ])
    expect(
      fociToFold({
        weeks: [],
        finals: [record],
        heard: unheard,
        ending: new Set(["2026-w46"]),
      })
    ).toEqual({
      foci: [],
      unheardFocus: [{ week: "2026-w46", at: AT, line: LINE }],
    })
    expect(
      fociToFold({
        weeks: [],
        finals: [record],
        heard: unheard,
        ending: new Set(),
      }).unheardFocus
    ).toEqual([])
  })

  it("lets a focus home hasn't heard yet wait, said nowhere", () => {
    expect(
      fociToFold({
        weeks: [],
        finals: [record],
        heard: heardByNote([]),
        ending: new Set(["2026-w46"]),
      })
    ).toEqual({ foci: [], unheardFocus: [] })
  })
})

describe("chooseTopics with foci (C2567)", () => {
  it(`folds at most ${FOCUS_MOST} foci, oldest first, before any pasted error`, () => {
    const choice = chooseTopics({
      typescript: false,
      weeks: [],
      focus: [
        focusAt("2026-11-14T00:00:00.000Z"),
        focusAt("2026-11-12T00:00:00.000Z"),
        focusAt("2026-11-13T00:00:00.000Z"),
      ],
      seeds: [
        seedAt("2026-11-10T00:00:00.000Z"),
        seedAt("2026-11-11T00:00:00.000Z"),
      ],
      due: [],
    })
    expect(choice.focus.map((f) => f.at)).toEqual([
      "2026-11-12T00:00:00.000Z",
      "2026-11-13T00:00:00.000Z",
    ])
    expect(choice.notFolded.map((f) => f.at)).toEqual([
      "2026-11-14T00:00:00.000Z",
    ])
    // Two foci leave one of the three for a pasted error, and one topic.
    expect(choice.seeds.map((s) => s.at)).toEqual(["2026-11-10T00:00:00.000Z"])
    expect(choice.notSeeded.map((s) => s.at)).toEqual([
      "2026-11-11T00:00:00.000Z",
    ])
    expect(choice.topics).toHaveLength(1)
  })
})

describe("Monday's week, with a focus to fold (C2567)", () => {
  const prepared = (): Prepared =>
    prepare({
      now: SAMPLE_NOW,
      brief: SAMPLE_BRIEF,
      records: [recordWithFocus()],
      transcripts: [
        ...SAMPLE_TRANSCRIPTS,
        transcript("note-focus", LINE, SAID),
      ],
    })

  it("offers the focus in next week's frame, and holds finish to a ticket for it", () => {
    const { bundle, history } = prepared()
    expect(bundle.next?.focus).toEqual([
      { week: "2026-w46", at: AT, line: LINE, said: SAID },
    ])
    const missing = finish({
      bundle,
      history,
      values: SAMPLE_VALUES,
      runs: RUNS,
    })
    expect(missing.ok ? [] : missing.problems).toContainEqual(
      `week: the focus said at ${AT} is folded into 0 tickets; it gets one, which names it in its focus`
    )
    const values = ValuesSchema.parse(structuredClone(SAMPLE_VALUES))
    const ticket = values.week?.tickets.find((t) => t.id === "TB-102")
    if (ticket === undefined) throw new Error("the sample has no TB-102")
    ticket.focus = LINE
    const done = finish({ bundle, history, values, runs: RUNS })
    if (!done.ok) throw new Error(done.problems.join("\n"))
    const file = done.files.find((f) => f.name === "rust-week-2026-w47.json")
    const week = readWeek(file?.body)
    if (!week.ok) throw new Error("the week doesn't read")
    expect(week.week.tickets.find((t) => t.id === "TB-102")?.focus).toBe(LINE)
  })

  it("refuses a ticket naming a focus the bundle doesn't list", () => {
    const { bundle, history } = prepared()
    const values = ValuesSchema.parse(structuredClone(SAMPLE_VALUES))
    for (const [i, t] of (values.week?.tickets ?? []).entries())
      t.focus = i === 0 ? LINE : `2026-w46:FOCUS:2026-11-01T00:00:00.000Z`
    const done = finish({ bundle, history, values, runs: RUNS })
    expect(done.ok ? [] : done.problems).toContainEqual(
      expect.stringMatching(
        /'s focus 2026-w46:FOCUS:2026-11-01T00:00:00.000Z isn't one the bundle lists/
      )
    )
  })
})

describe("a revision this build doesn't read (C2567)", () => {
  it("is named in the bundle, and finish puts nothing until main is pulled", () => {
    const { bundle, history } = prepare({
      now: SAMPLE_NOW,
      brief: [
        ...SAMPLE_BRIEF,
        { name: "rust-week-2026-w46-r2.json", body: { not: "a week" } },
      ],
      records: SAMPLE_RECORDS,
      transcripts: SAMPLE_TRANSCRIPTS,
    })
    expect(bundle.newer).toEqual([{ week: "2026-w46", rev: 2 }])
    const done = finish({ bundle, history, values: SAMPLE_VALUES, runs: RUNS })
    expect(done.ok ? [] : done.problems).toContainEqual(
      "brief: the newest revision of 2026-w46 is r2, which this build doesn't read; pull main and run again"
    )
  })
})
