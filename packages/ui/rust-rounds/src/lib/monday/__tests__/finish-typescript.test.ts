/**
 * TypeScript in next week (RR41, #4475). The family: the week before or from
 * `TYPESCRIPT_FROM`, a ticket's and a starter's language, the real code the
 * ticket reads (some-ui's TypeScript, another file, none), and what its
 * program did (as said, otherwise, never run).
 */
import { WeekV2Schema } from "@rust-rounds/lib/formats/week"
import {
  READINGS_FROM,
  REAL_CODE_FROM,
  TYPESCRIPT_FROM,
} from "@rust-rounds/lib/formats/week-id"
import type { Prepared } from "@rust-rounds/lib/monday/bundle"
import { prepare } from "@rust-rounds/lib/monday/bundle"
import { finish, TYPESCRIPT_LINE } from "@rust-rounds/lib/monday/finish"
import { weekMayHold } from "@rust-rounds/lib/monday/home-takes"
import type { Pages } from "@rust-rounds/lib/monday/reader"
import {
  SAMPLE_BRIEF,
  SAMPLE_NOW,
  SAMPLE_RECORDS,
  SAMPLE_TRANSCRIPTS,
  SAMPLE_VALUES,
} from "@rust-rounds/lib/monday/sample"
import sampleRuns from "@rust-rounds/lib/monday/sample/runs.json"
import {
  TYPESCRIPT_RUNS,
  typeScriptTicket,
} from "@rust-rounds/lib/monday/sample/typescript"
import { ValuesSchema } from "@rust-rounds/lib/monday/values"
import type { ProgramRun } from "@some-ui/program-proof"
import { RustcRunSchema } from "@some-ui/program-proof"
import { describe, expect, it } from "vitest"
import { z } from "zod"

const RUNS: Readonly<Record<string, ProgramRun>> = {
  ...z.record(z.string(), RustcRunSchema).parse(sampleRuns),
  ...TYPESCRIPT_RUNS,
}
const UI = "1".repeat(40)
const SIGNALS = "apps/www/src/lib/clock/signals-home.ts"

const WEEKS = {
  [REAL_CODE_FROM]: ["2026-12-28", "2027-01-03"],
  [TYPESCRIPT_FROM]: ["2027-01-04", "2027-01-10"],
} as const

function sampled(id: keyof typeof WEEKS): Prepared {
  const prepared = prepare({
    now: SAMPLE_NOW,
    brief: SAMPLE_BRIEF,
    records: SAMPLE_RECORDS,
    transcripts: SAMPLE_TRANSCRIPTS,
  })
  const next = prepared.bundle.next
  if (next === null) throw new Error("the sample owes no next week")
  const [monday, sunday] = WEEKS[id]
  const held = weekMayHold(id, { may: true })
  const week = {
    id,
    opens: `${monday}T00:00:00-08:00`,
    due: `${sunday}T23:59:00-08:00`,
    code: { "some-ui": UI },
    typescript: held.may,
    noTypeScript: held.may ? null : held.why,
  }
  return {
    ...prepared,
    bundle: { ...prepared.bundle, next: { ...next, ...week } },
  }
}

const reading = {
  for: { kind: "ticket" },
  source: "typescript-handbook",
  what: "Narrowing to never",
  part: "Exhaustiveness checking",
  why: "It says what is left once every kind is met.",
  url: "https://www.typescriptlang.org/docs/handbook/2/narrowing.html",
  passage: { from: "one two", to: "eleven twelve" },
  plain: ["In plain words."],
}
const page: Pages = () => {
  const doc = document.implementation.createHTMLDocument()
  doc.body.innerHTML = "<p>one two three. Ten eleven twelve</p>"
  return { kind: "page", doc }
}

/** The sample's next week finished as `id`, `more` after its own tickets. */
function finished(
  id: keyof typeof WEEKS,
  more: ReadonlyArray<object>,
  runs: Readonly<Record<string, ProgramRun>> = RUNS
): ReturnType<typeof finish> {
  const values = ValuesSchema.parse(SAMPLE_VALUES)
  if (values.week === null) throw new Error("the sample writes no week")
  const { company: _retired, ...week } = values.week
  const readings = id < READINGS_FROM ? {} : { readings: [reading] }
  return finish({
    ...sampled(id),
    values: {
      ...values,
      week: {
        ...week,
        tickets: [
          ...week.tickets.map((ticket, i) => ({
            ...ticket,
            ...readings,
            ...(i === 0
              ? {
                  code: [{ repo: "some-ui", path: "README.md", lines: [1, 1] }],
                }
              : {}),
          })),
          ...more.map((ticket) => ({ ...ticket, ...readings })),
        ],
      },
    },
    runs,
    read: () => ({ kind: "file", text: "a line\n" }),
    page,
  })
}

const problems = (done: ReturnType<typeof finish>): ReadonlyArray<string> =>
  done.ok ? [] : done.problems

const NONE =
  "week: no TypeScript ticket reads some-ui's own TypeScript; at least one does each week"

describe("finish, a TypeScript ticket (RR41)", () => {
  it("carries what its program did, and says its language", () => {
    const done = finished(TYPESCRIPT_FROM, [typeScriptTicket(SIGNALS)])
    expect(problems(done)).toEqual([])
    const file = done.ok
      ? done.files.find((f) => f.name.startsWith("rust-week-"))?.body
      : null
    const ticket = WeekV2Schema.parse(file).tickets.at(-1)
    expect(ticket).toMatchObject({
      id: "TB-104",
      language: "typescript",
      ran: RUNS["TB-104"],
      code: [{ path: SIGNALS, commit: UI, text: "a line" }],
    })
    expect(ticket?.spec.endsWith(` ${TYPESCRIPT_LINE}`)).toBe(true)
  })

  it("is in every week, on some-ui's own TypeScript, from its first", () => {
    expect(problems(finished(TYPESCRIPT_FROM, []))).toContain(NONE)
    expect(
      problems(finished(TYPESCRIPT_FROM, [typeScriptTicket("README.md")]))
    ).toEqual([NONE])
    expect(problems(finished(REAL_CODE_FROM, []))).toEqual([])
  })

  it("is refused before its first week, a starter alone too", () => {
    const refused = [
      `week: TB-104: this week can't hold TypeScript (TypeScript starts with ${TYPESCRIPT_FROM}); write it in Rust`,
    ]
    expect(
      problems(finished(REAL_CODE_FROM, [typeScriptTicket(SIGNALS)]))
    ).toEqual(refused)
    const inRust = {
      ...typeScriptTicket(SIGNALS),
      language: "rust",
      program: "fn main() {}\n",
      expect: { outcome: "prints", stdout: "" },
    }
    const ran: ProgramRun = {
      outcome: "prints",
      toolchain: "1.97.0",
      compileStderr: "",
      stdout: "",
    }
    expect(
      problems(finished(REAL_CODE_FROM, [inRust], { ...RUNS, "TB-104": ran }))
    ).toEqual(refused)
  })

  it("is judged by a TypeScript source, though its concept is in no area", () => {
    const ticket = {
      ...typeScriptTicket(SIGNALS),
      concepts: [{ id: "narrow-late", name: "Narrowing late" }],
    }
    const done = finished(TYPESCRIPT_FROM, [ticket])
    expect(problems(done)).toEqual([])
    const file = done.ok
      ? done.files.find((f) => f.name.startsWith("rust-week-"))?.body
      : null
    expect(WeekV2Schema.parse(file).references).toContain("typescript-handbook")
  })

  it("is held to what tsc and node did, by name", () => {
    const { "TB-104": _program, ...rest } = RUNS
    const ticket = [typeScriptTicket(SIGNALS)]
    expect(problems(finished(TYPESCRIPT_FROM, ticket, rest))).toEqual([
      "week: TB-104's program hasn't been run with tsc",
    ])
    const threw: ProgramRun = {
      language: "typescript",
      toolchain: "7.0.2",
      node: "22.24.0",
      outcome: "throws",
      stdout: "",
      stderr: "Error: boom\n",
    }
    expect(
      problems(finished(TYPESCRIPT_FROM, ticket, { ...RUNS, "TB-104": threw }))
    ).toEqual([
      'week: TB-104\'s program expects {"outcome":"prints","stdout":"2\\n1\\n"}, and tsc 7.0.2 gave an error nothing caught',
    ])
  })

  it("never keeps tsc from speaking", () => {
    for (const hush of ["@ts-nocheck", "@ts-ignore", "@ts-expect-error"]) {
      const ticket = {
        ...typeScriptTicket(SIGNALS),
        program: `// ${hush}\nconsole.log(1)\n`,
      }
      expect(problems(finished(TYPESCRIPT_FROM, [ticket]))).toEqual([
        `week: TB-104's program says ${hush}, which keeps tsc from saying what it makes of it; leave it out`,
      ])
    }
  })

  it("answers its own topic: one in the other language doesn't", () => {
    const { bundle, history } = sampled(REAL_CODE_FROM)
    const next = bundle.next
    if (next === null) throw new Error("the sample owes no next week")
    const topics = next.topics.map((topic) => ({
      ...topic,
      language: "typescript" as const,
    }))
    const done = finish({
      bundle: { ...bundle, next: { ...next, topics } },
      history,
      values: SAMPLE_VALUES,
      runs: RUNS,
    })
    for (const { id } of topics)
      expect(problems(done)).toContain(
        `week: the topic ${id} is TypeScript's; write a ticket that names it in TypeScript`
      )
  })
})
