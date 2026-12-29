/**
 * The academy on real code (RR38, #4060): a tour's stops pinned and read as
 * a ticket's code is, and a what-if at its base, with what its run did held
 * to what the model said. The family: the week before or from
 * `ACADEMY_ON_CODE_FROM`, a week with or without real code, and a what-if
 * whose run passed, failed, wasn't made, or whose patch didn't apply.
 */
import { WeekV2Schema } from "@rust-rounds/lib/formats/week"
import { ACADEMY_ON_CODE_FROM } from "@rust-rounds/lib/formats/week-id"
import type { CodeHeads, Prepared } from "@rust-rounds/lib/monday/bundle"
import { prepare } from "@rust-rounds/lib/monday/bundle"
import type { WhatIfRun } from "@rust-rounds/lib/monday/finish"
import { finish, programsOf, whatIfsOf } from "@rust-rounds/lib/monday/finish"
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
import type { ReadFile } from "@some-ui/core-utils"
import type { ProgramRun } from "@some-ui/program-proof"
import { RustcRunSchema } from "@some-ui/program-proof"
import { describe, expect, it } from "vitest"
import { z } from "zod"

const RUNS: Record<string, ProgramRun> = {
  ...z.record(z.string(), RustcRunSchema).parse(sampleRuns),
  ...TYPESCRIPT_RUNS,
}

const UI = "1111111111111111111111111111111111111111"
const EARLIER = "3333333333333333333333333333333333333333"
const CONFIG = "oxlint.config.ts"

const read: ReadFile = (repo, commit, path) =>
  repo === "paulgsc/some-ui" && commit === UI && path === CONFIG
    ? { kind: "file", text: "export default {\n  rules: {},\n}\n" }
    : { kind: "absent" }

/** The sample run, its next week set at `week` (Monday to Sunday, Pacific) and given `heads`. */
function sampled(
  heads: CodeHeads | null,
  week: { id: string; opens: string; due: string }
): Prepared {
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
    bundle: {
      ...prepared.bundle,
      next: { ...next, ...week, code: heads, typescript: true },
    },
  }
}

const FROM = {
  id: ACADEMY_ON_CODE_FROM,
  opens: "2027-01-11T00:00:00-08:00",
  due: "2027-01-17T23:59:00-08:00",
}

const tour = {
  kind: "tour",
  title: "Why lint runs on Oxlint",
  why: "The move weighed speed against parity.",
  forks: [1],
  tests: [{ fork: 1, option: "A" }],
  keywords: ["Oxlint"],
  clarity: ["What did parity cost?"],
  decision: "#3854",
  stops: [
    {
      says: "Every rule, in one place.",
      code: { repo: "some-ui", path: CONFIG, lines: [1, 2] },
    },
  ],
}

const whatIf = {
  kind: "whatIf",
  title: "Drop the stale guard",
  why: "See what the guard holds.",
  forks: [1],
  tests: [{ fork: 1, option: "A" }],
  keywords: ["stale"],
  clarity: ["Which answer lands last?"],
  name: "no-stale-guard",
  repo: "some-ui",
  patch: "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n",
  question: "What if a late copy answer weren't stale?",
  run: "pnpm exec vitest run x",
  expect: "fails",
}

/** What a week from `FROM` also needs: a reading a ticket (`reader.test.ts` holds those), and a TypeScript ticket (`finish-typescript.test.ts`). */
const reading = {
  for: { kind: "ticket" },
  source: "rustonomicon",
  what: "What a move leaves behind",
  part: "Its first sentence",
  why: "Each option moves something.",
  url: "https://doc.rust-lang.org/nomicon/moves.html",
  passage: { from: "one two", to: "eleven twelve" },
  plain: ["In plain words."],
}
const page: Pages = () => {
  const doc = document.implementation.createHTMLDocument()
  doc.body.innerHTML = "<p>one two three. Ten eleven twelve</p>"
  return { kind: "page", doc }
}

/** The sample's values with `items` before the first ticket's academy. */
function valuesWith(items: ReadonlyArray<unknown>): unknown {
  const values = ValuesSchema.parse(SAMPLE_VALUES)
  if (values.week === null) return values
  const { company: _retired, ...week } = values.week
  return {
    ...values,
    week: {
      ...week,
      tickets: [
        ...values.week.tickets.map((ticket, i) =>
          i === 0
            ? {
                ...ticket,
                readings: [reading],
                academy: [...items, ...ticket.academy].slice(0, 8),
                // Each week reads real code from each repository it has a clone of.
                code: [{ repo: "some-ui", path: CONFIG, lines: [1, 1] }],
              }
            : { ...ticket, readings: [reading] }
        ),
        { ...typeScriptTicket(CONFIG), readings: [reading] },
      ],
    },
  }
}

const problems = (done: ReturnType<typeof finish>): ReadonlyArray<string> =>
  done.ok ? [] : done.problems

const weekOf = (done: ReturnType<typeof finish>): unknown =>
  done.ok
    ? done.files.find((f) => f.name.startsWith("rust-week-"))?.body
    : undefined

/** The sample's runs, keyed for an academy that two items now lead. */
function runsShifted(by: number): Record<string, ProgramRun> {
  return Object.fromEntries(
    Object.entries(RUNS).map(([key, run]) => {
      const place = /^TB-101\/academy\/(\d+)$/.exec(key)?.[1]
      return [
        place === undefined
          ? key
          : `TB-101/academy/${String(Number(place) + by)}`,
        run,
      ]
    })
  )
}

const failed: WhatIfRun = { kind: "ran", status: 1, tail: "1 failed\n" }

describe("finish, the academy on real code (RR38)", () => {
  it("pins a tour's stops and keeps a what-if's run, with the starters keyed by their place", () => {
    const given = valuesWith([tour, whatIf])
    const done = finish({
      ...sampled({ "some-ui": UI }, FROM),
      values: given,
      runs: runsShifted(2),
      tried: { "TB-101/academy/2": failed },
      read,
      page,
    })
    expect(problems(done)).toEqual([])
    const academy = WeekV2Schema.parse(weekOf(done)).tickets[0]?.academy
    expect(academy?.[0]).toMatchObject({
      kind: "tour",
      stops: [
        {
          says: "Every rule, in one place.",
          code: {
            repo: "some-ui",
            commit: UI,
            path: CONFIG,
            lines: [1, 2],
            text: "export default {\n  rules: {},",
          },
        },
      ],
    })
    // Each ticket keeps what to read, its minutes counted, never the passage.
    const { passage: _passage, plain: _plain, ...kept } = reading
    expect(
      WeekV2Schema.parse(weekOf(done)).tickets.map((t) => t.readings)
    ).toEqual(
      ["tb-101-1", "tb-102-1", "tb-103-1", "tb-104-1"].map((chapter) => [
        { ...kept, minutes: 1, chapter },
      ])
    )
    // The passages go to the week's published readings, one chapter each.
    const readings = done.ok ? done.readings : null
    expect(readings?.week).toBe(ACADEMY_ON_CODE_FROM)
    expect(readings?.chapters.map(({ id }) => id)).toEqual([
      "tb-101-1",
      "tb-102-1",
      "tb-103-1",
      "tb-104-1",
    ])
    const { expect: _said, ...written } = whatIf
    expect(academy?.[1]).toEqual({
      ...written,
      base: UI,
      ran: { status: 1, tail: "1 failed\n" },
    })
    // Home records only the starters, each under its place in the whole academy.
    const parsed = ValuesSchema.parse(given)
    expect(
      programsOf(parsed.week?.tickets ?? [])
        .map(({ key }) => key)
        .filter((k) => k.startsWith("TB-101/"))[0]
    ).toBe("TB-101/academy/3")
    expect(whatIfsOf(parsed.week?.tickets ?? [], { "some-ui": UI })).toEqual([
      {
        key: "TB-101/academy/2",
        repo: "some-ui",
        base: UI,
        patch: whatIf.patch,
        run: whatIf.run,
      },
    ])
  })

  it("keeps a what-if at the earlier commit it names", () => {
    const done = finish({
      ...sampled({ "some-ui": UI }, FROM),
      values: valuesWith([{ ...whatIf, base: EARLIER }]),
      runs: runsShifted(1),
      tried: { "TB-101/academy/1": failed },
      read,
      page,
    })
    expect(problems(done)).toEqual([])
    expect(
      WeekV2Schema.parse(weekOf(done)).tickets[0]?.academy[0]
    ).toMatchObject({ base: EARLIER })
  })

  it("holds a what-if's run to what the model said it does", () => {
    const at = 'week: TB-101\'s academy item 1 ("Drop the stale guard")'
    const run = (tried: WhatIfRun | undefined): ReadonlyArray<string> =>
      problems(
        finish({
          ...sampled({ "some-ui": UI }, FROM),
          values: valuesWith([whatIf]),
          runs: runsShifted(1),
          tried: tried === undefined ? {} : { "TB-101/academy/1": tried },
          read,
          page,
        })
      )
    expect(run({ kind: "ran", status: 0, tail: "" })).toEqual([
      `${at}: you said its run fails, and it passed; fix its question, patch, run or expect`,
    ])
    expect(run({ kind: "notApplied", why: "patch does not apply" })).toEqual([
      `${at}: its patch doesn't apply at ${UI}: patch does not apply`,
    ])
    expect(run(undefined)).toEqual([`${at}: it wasn't run; run finish again`])
    expect(run({ kind: "foreignBase", head: UI })).toEqual([
      `${at}: its base ${UI} isn't some-ui's commit ${UI} or one before it; a named base is only to apply it earlier`,
    ])
    expect(run({ kind: "notRun", why: "spawnSync timeout ENOBUFS" })).toEqual([
      `${at}: its command couldn't be run: spawnSync timeout ENOBUFS`,
    ])
  })

  it("says every problem of the week and its essays in one round, items refused included (#4117)", () => {
    const values = valuesWith([
      {
        ...tour,
        stops: [
          {
            ...tour.stops[0],
            code: { ...tour.stops[0]?.code, path: "gone.ts" },
          },
        ],
      },
      whatIf,
    ])
    const said = problems(
      finish({
        ...sampled({ "some-ui": UI }, FROM),
        values: { ...ValuesSchema.parse(values), essays: [] },
        // No starter was run, so each is said by its own place, after both items.
        runs: {},
        tried: { "TB-101/academy/2": { kind: "notApplied", why: "no" } },
        read,
      })
    )
    for (const each of [
      /academy item 1 .*gone\.ts/,
      /academy item 2 .*its patch doesn't apply/,
      /TB-101's exercise 3 .*hasn't been run with rustc/,
      /2026-w46 is owed an essay/,
    ])
      expect(said).toContainEqual(expect.stringMatching(each))
    expect(said.filter((line) => /academy item [12] /.test(line))).toHaveLength(
      2
    )
  })

  it("says two tickets share an id, and nothing of the runs they share (#4117)", () => {
    const values = ValuesSchema.parse(valuesWith([whatIf]))
    const said = problems(
      finish({
        ...sampled({ "some-ui": UI }, FROM),
        values: {
          ...values,
          week: values.week && {
            ...values.week,
            tickets: values.week.tickets.map((ticket, i) =>
              i === 1 ? { ...ticket, id: "TB-101" } : ticket
            ),
          },
        },
        runs: runsShifted(1),
        tried: { "TB-101/academy/1": failed },
        read,
      })
    )
    expect(said).toContainEqual(expect.stringMatching(/used twice/))
    expect(said.filter((line) => /expects|rustc/.test(line))).toEqual([])
  })

  it("gives each what-if of a week its own name, which names its branch", () => {
    const done = finish({
      ...sampled({ "some-ui": UI }, FROM),
      values: valuesWith([whatIf, { ...whatIf, title: "Again" }]),
      runs: runsShifted(2),
      tried: { "TB-101/academy/1": failed, "TB-101/academy/2": failed },
      read,
      page,
    })
    expect(problems(done)).toContainEqual(
      expect.stringMatching(
        /"no-stale-guard" names another what-if of this week/
      )
    )
  })

  it("says what is wrong with an item in its own words", () => {
    const values = ValuesSchema.parse(SAMPLE_VALUES)
    const starter = values.week?.tickets[0]?.academy[0]
    if (starter === undefined || !("starter" in starter))
      throw new Error("shape")
    const { tries: _dropped, ...noTries } = starter
    const done = finish({
      ...sampled({ "some-ui": UI }, FROM),
      values: valuesWith([noTries, { ...tour, decision: "the oxlint move" }]),
      runs: runsShifted(2),
      read,
      page,
    })
    expect(problems(done)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/academy\.0\.tries: /),
        expect.stringMatching(
          /academy\.1\.decision: a decision is a call, like C2551, or an epic, like #3854/
        ),
      ])
    )
  })

  it(`refuses tours and what-ifs before ${ACADEMY_ON_CODE_FROM}, and in a week of no real code`, () => {
    const before = problems(
      finish({
        ...sampled(
          { "some-ui": UI },
          {
            id: "2027-w01",
            opens: "2027-01-04T00:00:00-08:00",
            due: "2027-01-10T23:59:00-08:00",
          }
        ),
        values: valuesWith([tour]),
        runs: runsShifted(1),
        read,
        page,
      })
    )
    expect(before).toContainEqual(
      expect.stringMatching(
        new RegExp(`start with ${ACADEMY_ON_CODE_FROM}; make it a starter`)
      )
    )
    const noCode = problems(
      finish({
        ...sampled(null, FROM),
        values: valuesWith([tour]),
        runs: runsShifted(1),
        read,
        page,
      })
    )
    expect(noCode).toContainEqual(
      expect.stringMatching(
        /a week that reads no real code has no tours or what-ifs/
      )
    )
  })
})
