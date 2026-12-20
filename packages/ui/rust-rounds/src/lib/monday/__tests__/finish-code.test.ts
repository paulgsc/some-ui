/**
 * Real code in next week (RR32, #4054): the model names a repository, a path
 * and lines; `finish` pins the commit the bundle gives and copies the lines
 * in from it, and from `REAL_CODE_FROM` holds every week to reading each
 * repository it has a clone of. The family: the week before or from that
 * week, the clones given (none, one, both), and what each reference finds
 * there (its lines, a file too short, no clone of its repository).
 */
import type { RustcRun } from "@rust-rounds/lib/formats"
import { RustcRunSchema } from "@rust-rounds/lib/formats"
import { WeekV2Schema } from "@rust-rounds/lib/formats/week"
import { REAL_CODE_FROM } from "@rust-rounds/lib/formats/week-id"
import type { CodeHeads, Prepared } from "@rust-rounds/lib/monday/bundle"
import { prepare } from "@rust-rounds/lib/monday/bundle"
import { finish } from "@rust-rounds/lib/monday/finish"
import {
  SAMPLE_BRIEF,
  SAMPLE_NOW,
  SAMPLE_RECORDS,
  SAMPLE_TRANSCRIPTS,
  SAMPLE_VALUES,
} from "@rust-rounds/lib/monday/sample"
import sampleRuns from "@rust-rounds/lib/monday/sample/runs.json"
import { ValuesSchema } from "@rust-rounds/lib/monday/values"
import type { ReadFile } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"
import { z } from "zod"

const RUNS: Record<string, RustcRun> = z
  .record(z.string(), RustcRunSchema)
  .parse(sampleRuns)

const UI = "1111111111111111111111111111111111111111"
const SERVER = "2222222222222222222222222222222222222222"
const SIGNALS = "apps/www/src/lib/clock/signals-home.ts"
const CLOCK = "apps/servers/file_host/src/handlers/clock.rs"

/** A clone of each repository holding one file at the commit the bundle pins. */
const read: ReadFile = (repo, commit, path) => {
  const files: Record<string, [string, string, string]> = {
    "paulgsc/some-ui": [UI, SIGNALS, "a\nb\nc\nd\n"],
    "paulgsc/server": [SERVER, CLOCK, "fn signals() {\n    all()\n}\n"],
  }
  const held = files[repo]
  if (held === undefined) return { kind: "no-clone" }
  if (commit !== held[0]) return { kind: "no-commit" }
  return path === held[1] ? { kind: "file", text: held[2] } : { kind: "absent" }
}

/** The sample run, with next week given `heads` (null: before real code). */
function sampled(heads: CodeHeads | null): Prepared {
  const prepared = prepare({
    now: SAMPLE_NOW,
    brief: SAMPLE_BRIEF,
    records: SAMPLE_RECORDS,
    transcripts: SAMPLE_TRANSCRIPTS,
  })
  const next = prepared.bundle.next
  if (next === null) throw new Error("the sample owes no next week")
  return {
    ...prepared,
    bundle: { ...prepared.bundle, next: { ...next, code: heads } },
  }
}

/** The sample's values with each ticket's `code` set by its place. */
function valuesWith(
  code: ReadonlyArray<unknown>,
  { company = false }: { readonly company?: boolean } = {}
): unknown {
  const values = ValuesSchema.parse(SAMPLE_VALUES)
  if (values.week === null) return values
  const { company: named, ...week } = values.week
  return {
    ...values,
    week: {
      ...week,
      ...(company && named !== undefined ? { company: named } : {}),
      tickets: values.week.tickets.map((ticket, i) =>
        code[i] === undefined ? ticket : { ...ticket, code: code[i] }
      ),
    },
  }
}

const ui = { repo: "some-ui", path: SIGNALS, lines: [2, 3] }
const server = { repo: "server", path: CLOCK, lines: [1, 3] }

const problems = (done: ReturnType<typeof finish>): ReadonlyArray<string> =>
  done.ok ? [] : done.problems

describe("finish, real code (RR32)", () => {
  it("pins each reference at the bundle's commit and copies its lines in", () => {
    const done = finish({
      ...sampled({ "some-ui": UI, server: SERVER }),
      values: valuesWith([[ui], [server, ui]]),
      runs: RUNS,
      read,
    })
    expect(problems(done)).toEqual([])
    const body = done.ok
      ? done.files.find((f) => f.name.startsWith("rust-week-"))?.body
      : undefined
    expect(WeekV2Schema.parse(body).tickets.map((t) => t.code)).toEqual([
      [{ ...ui, commit: UI, text: "b\nc" }],
      [
        { ...server, commit: SERVER, text: "fn signals() {\n    all()\n}" },
        { ...ui, commit: UI, text: "b\nc" },
      ],
      undefined,
    ])
  })

  it(`refuses real code in a week before ${REAL_CODE_FROM}, which a phone may not draw yet`, () => {
    const done = finish({
      ...sampled(null),
      values: valuesWith([[ui]], { company: true }),
      runs: RUNS,
      read,
    })
    expect(problems(done)).toContainEqual(
      expect.stringMatching(/reads real code.*leave its code out/)
    )
  })

  it("asks for a ticket on each repository it has a clone of", () => {
    const done = finish({
      ...sampled({ "some-ui": UI, server: SERVER }),
      values: valuesWith([[ui]]),
      runs: RUNS,
      read,
    })
    expect(problems(done)).toContain(
      "week: no ticket reads real code from server; at least one does each week"
    )
  })

  it("asks nothing of a repository it has no clone of, and refuses reading it", () => {
    const done = finish({
      ...sampled({ "some-ui": UI }),
      values: valuesWith([[ui], [server]]),
      runs: RUNS,
      read,
    })
    expect(problems(done)).toEqual([
      expect.stringMatching(
        /server apps\/servers\/file_host\/src\/handlers\/clock\.rs:1-3: no clone of paulgsc\/server was given to prepare, so read only some-ui/
      ),
    ])
  })

  it("reads code at an earlier commit it names, and refuses one the clone lacks", () => {
    const before = "3333333333333333333333333333333333333333"
    const earlier: ReadFile = (repo, commit, path) =>
      commit === before
        ? { kind: "file", text: "old\nbug\n" }
        : read(repo, commit, path)
    const done = finish({
      ...sampled({ "some-ui": UI }),
      values: valuesWith([[{ ...ui, commit: before, lines: [2, 2] }]]),
      runs: RUNS,
      read: earlier,
    })
    expect(problems(done)).toEqual([])
    const lacking = finish({
      ...sampled({ "some-ui": UI }),
      values: valuesWith([[{ ...ui, commit: before }]]),
      runs: RUNS,
      read,
    })
    expect(problems(lacking)).toEqual([
      expect.stringMatching(/the clone of some-ui given doesn't hold 3{40}/),
    ])
  })

  it("refuses lines past the file's end at its commit", () => {
    const done = finish({
      ...sampled({ "some-ui": UI }),
      values: valuesWith([[{ ...ui, lines: [3, 5] }]]),
      runs: RUNS,
      read,
    })
    expect(problems(done)).toEqual([
      expect.stringMatching(
        /has 4 lines at 1{40}, and the reference reads up to line 5/
      ),
    ])
  })
})

describe("prepare, real code's commits (RR32)", () => {
  const nextOf = (now: string, code: CodeHeads): unknown =>
    prepare({
      now: new Date(now),
      brief: SAMPLE_BRIEF,
      records: SAMPLE_RECORDS,
      transcripts: SAMPLE_TRANSCRIPTS,
      code,
    }).bundle.next?.code

  it(`gives none before ${REAL_CODE_FROM}, and the clones' from it`, () => {
    const heads = { "some-ui": UI, server: SERVER }
    // Monday 21 December's run writes 2026-w52; Monday 28 December's, 2026-w53.
    expect(nextOf("2026-12-21T12:00:00Z", heads)).toBeNull()
    expect(nextOf("2026-12-28T12:00:00Z", heads)).toEqual(heads)
  })
})

/** The invented company retires with real code (C2543), held for phones from before it. */
describe("finish, the company's retirement (C2543)", () => {
  it(`still names one in a week before ${REAL_CODE_FROM}, which a phone from before reads as required`, () => {
    expect(
      problems(
        finish({
          ...sampled(null),
          values: valuesWith([], { company: true }),
          runs: RUNS,
        })
      )
    ).toEqual([])
    expect(
      problems(finish({ ...sampled(null), values: valuesWith([]), runs: RUNS }))
    ).toContainEqual(expect.stringMatching(/still names a company/))
  })

  it(`writes none from ${REAL_CODE_FROM}, and refuses one given`, () => {
    const heads = { "some-ui": UI, server: SERVER }
    const done = finish({
      ...sampled(heads),
      values: valuesWith([[ui], [server]]),
      runs: RUNS,
      read,
    })
    expect(problems(done)).toEqual([])
    const body = done.ok
      ? done.files.find((f) => f.name.startsWith("rust-week-"))?.body
      : undefined
    expect(WeekV2Schema.parse(body).company).toBeUndefined()
    expect(
      problems(
        finish({
          ...sampled(heads),
          values: valuesWith([[ui], [server]], { company: true }),
          runs: RUNS,
          read,
        })
      )
    ).toContainEqual(expect.stringMatching(/leave its company out/))
  })
})
