import type { RunsAnswer } from "@topik/lib/topik/adapter/routine-runs"
import {
  createRunLog,
  parseRoutineRuns,
} from "@topik/lib/topik/adapter/routine-runs"
import { describe, expect, it } from "vitest"

const run = (
  startedAt: string,
  over: Record<string, unknown> = {}
): Record<string, unknown> => ({
  schema: "some-ui.routine-run/1",
  routine: "reflections",
  startedAt,
  finishedAt: startedAt,
  outcome: "done",
  found: { reflections: 1, prompts: 0 },
  added: [
    {
      folder: "scene",
      name: "scene-a.json",
      title: "TOPIK 2 · 로맨스 · 첫 만남",
    },
  ],
  ...over,
})
const held = (
  name: string,
  file: unknown
): { folder: string; name: string; file: unknown } => ({
  folder: "run",
  name,
  file,
})
const AT = "2026-10-24T18:00:00.000Z"

describe("parseRoutineRuns", () => {
  it("reads each run home holds, with when home answered", () => {
    expect(
      parseRoutineRuns({
        files: [],
        runs: [
          held(
            "run-reflections-20261024T160208Z.json",
            run("2026-10-24T16:02:08Z", {
              outcome: "partly",
              problems: ["One drama couldn't be made playable."],
              voice: { waiting: 1, missed: 0, unread: false },
              nextBy: "2026-10-25T17:00:00Z",
            })
          ),
        ],
        at: AT,
      })
    ).toEqual({
      at: AT,
      listed: [],
      opened: [],
      runs: [
        {
          name: "run-reflections-20261024T160208Z.json",
          startedAt: "2026-10-24T16:02:08.000Z",
          finishedAt: "2026-10-24T16:02:08.000Z",
          outcome: "partly",
          found: { reflections: 1, prompts: 0 },
          added: [
            {
              folder: "scene",
              name: "scene-a.json",
              title: "TOPIK 2 · 로맨스 · 첫 만남",
            },
          ],
          problems: ["One drama couldn't be made playable."],
          voice: { waiting: 1, missed: 0, unread: false },
          spoken: null,
          nextBy: "2026-10-25T17:00:00.000Z",
        },
      ],
    })
  })

  it("reads what became of the reflections only spoken, and keeps a run whose word on them it can't read (RB2)", () => {
    const spokenOf = (spoken: unknown): unknown =>
      parseRoutineRuns({
        runs: [held("a.json", run("2026-10-24T16:02:08Z", { spoken }))],
        at: AT,
      })?.runs.map((one) => one.spoken)
    expect(spokenOf({ answered: 2, left: 1 })).toEqual([
      { answered: 2, left: 1 },
    ])
    expect(spokenOf(undefined)).toEqual([null])
    expect(spokenOf({ answered: "2" })).toEqual([null])
  })

  it("keeps every instant as UTC, whatever offset it came with, so they compare as text", () => {
    const answer = parseRoutineRuns({
      runs: [
        held(
          "a.json",
          run("2026-10-25T01:02:08+09:00", {
            nextBy: "2026-10-25T14:00:00+09:00",
          })
        ),
      ],
      at: "2026-10-25T06:00:00+09:00",
    })
    expect(answer?.at).toBe("2026-10-24T21:00:00.000Z")
    expect(answer?.runs[0]).toMatchObject({
      startedAt: "2026-10-24T16:02:08.000Z",
      nextBy: "2026-10-25T05:00:00.000Z",
    })
  })

  it("leaves out a run of a shape it does not know, and reads an answer without runs as saying nothing of them", () => {
    const answer = parseRoutineRuns({
      runs: [
        held("a.json", run("2026-10-24T16:02:08Z", { outcome: "fine" })),
        held("b.json", run("yesterday")),
        held("c.json", { schema: "some-ui.routine-run/2" }),
        held("d.json", run("2026-10-23T16:02:08Z")),
      ],
      at: AT,
    })
    expect(answer?.runs.map((one) => one.name)).toEqual(["d.json"])
    expect(answer?.runs[0]).toMatchObject({ problems: [], nextBy: null })
    expect(parseRoutineRuns({ files: [] })).toBeNull()
    expect(parseRoutineRuns({ files: [], runs: [] })).toBeNull()
    expect(parseRoutineRuns(null)).toBeNull()
  })
})

describe("parseRoutineRuns, beside the jobs routine", () => {
  it("leaves out another routine's runs, even one this shape would take", () => {
    const answer = parseRoutineRuns({
      runs: [
        held(
          "run-jobs-20261024T145207Z.json",
          run("2026-10-24T14:52:07Z", { routine: "jobs" })
        ),
        held(
          "run-reflections-20261023T160208Z.json",
          run("2026-10-23T16:02:08Z")
        ),
      ],
      at: AT,
    })
    expect(answer?.runs.map((one) => one.name)).toEqual([
      "run-reflections-20261023T160208Z.json",
    ])
    expect(answer?.runs[0]).not.toHaveProperty("routine")
  })
})

describe("createRunLog", () => {
  const answer = (at: string, ...starts: Array<string>): RunsAnswer => ({
    at,
    listed: [],
    opened: [],
    runs: starts.map((startedAt) => ({
      name: `run-${startedAt}.json`,
      startedAt,
      found: { reflections: 0, prompts: 0 },
      finishedAt: null,
      problems: [],
      voice: null,
      spoken: null,
      nextBy: null,
      outcome: "done",
      added: [],
    })),
  })

  it("holds every run once, newest first, and when home last answered", () => {
    const log = createRunLog()
    log.keep("home", answer("2026-10-23T18:00:00.000Z", "2026-10-23T16:00:00Z"))
    log.keep("home", answer(AT, "2026-10-24T16:00:00Z", "2026-10-23T16:00:00Z"))
    // An older answer, served again after a look that failed, moves nothing back.
    log.keep("home", answer("2026-10-23T18:00:00.000Z"))
    const held = log.held("home")
    expect(held.runs.map((one) => one.startedAt)).toEqual([
      "2026-10-24T16:00:00Z",
      "2026-10-23T16:00:00Z",
    ])
    expect(held.lookedAt).toBe(AT)
  })

  it("holds what any phone opened, only added to, and what home listed last (HS5)", () => {
    const log = createRunLog()
    let told = 0
    log.subscribe(() => {
      told += 1
    })
    const said = (
      at: string,
      files: ReadonlyArray<string>,
      opened?: unknown
    ): void => {
      const read = parseRoutineRuns({
        files: files.map((name) => ({ folder: "scene", name, file: {} })),
        runs: [],
        at,
        ...(opened === undefined ? {} : { opened }),
      })
      if (read !== null) log.keep("home", read)
    }
    said("2026-10-23T18:00:00.000Z", ["a.json"], ["scene/a.json"])
    said(AT, ["b.json", "c.json"], ["scene/b.json"])
    expect(told).toBe(2)
    // An older answer moves the list back nowhere, and what it opened stays.
    said("2026-10-22T18:00:00.000Z", ["a.json"], ["scene/z.json"])
    const held = log.held("home")
    expect([...held.listed]).toEqual(["scene/b.json", "scene/c.json"])
    expect([...held.opened].sort()).toEqual([
      "scene/a.json",
      "scene/b.json",
      "scene/z.json",
    ])
    // A home from before it said, or one that says something else: none more.
    said(AT, ["b.json", "c.json"])
    said(AT, ["b.json", "c.json"], "scene/q.json")
    expect(log.held("home")).toBe(held)
  })

  it("keeps nothing on the device: a new page holds no run (KH6)", () => {
    createRunLog().keep("home", answer(AT, "2026-10-24T16:00:00Z"))
    expect(createRunLog().held("home").runs).toEqual([])
  })

  it("keeps a run whose voice tally it can't read, and says the tally is garbled", () => {
    const voiceOf = (voice: unknown): unknown =>
      parseRoutineRuns({
        runs: [held("run-b.json", run("2026-10-24T16:00:00Z", { voice }))],
        at: AT,
      })?.runs[0]?.voice
    expect(voiceOf(undefined)).toBeNull()
    expect(voiceOf({ waiting: 1, missed: 0 })).toBe("garbled")
    expect(voiceOf({ waiting: -1, missed: 0, unread: false })).toBe("garbled")
    expect(voiceOf({ waiting: 0, missed: 0, unread: "false" })).toBe("garbled")
  })

  it("holds nothing of one home under another, and tells only on a change", () => {
    const log = createRunLog()
    let told = 0
    log.subscribe(() => {
      told += 1
    })
    log.keep("a", answer(AT, "2026-10-24T16:00:00Z"))
    const first = log.held("a")
    log.keep("a", answer(AT, "2026-10-24T16:00:00Z"))
    expect(log.held("a")).toBe(first)
    expect(told).toBe(1)
    expect(log.held("b")).toEqual({
      runs: [],
      listed: new Set(),
      opened: new Set(),
      lookedAt: null,
    })
  })
})
