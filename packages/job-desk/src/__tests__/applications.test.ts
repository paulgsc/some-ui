import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import type { Applications, TakenPick } from "@job-desk/applications"
import { applicationsOf, unnamedIn } from "@job-desk/applications"
import { owed } from "@job-desk/brief-owed"
import type { Decisions } from "@job-desk/decisions"
import { parseDecisions } from "@job-desk/decisions"
import { finishWork } from "@job-desk/finish"
import type { MailEvent } from "@job-desk/mail"
import { standingAnswers } from "@job-desk/next-step"
import { stepState } from "@job-desk/step"
import { describe, expect, it } from "vitest"

const pick = (over: Partial<TakenPick> = {}): TakenPick => ({
  day: "2026-12-01",
  pickId: "acme-1",
  fingerprint: "acme|analyst|remote",
  decision: "taken",
  result: "submitted",
  posting: { company: "Acme", title: "Analyst", location: "Remote" },
  ...over,
})

const APPLICATIONS = {
  since: "2026-07-26",
  unread: [],
  picks: [pick()],
  outcomes: [
    {
      id: "o-1",
      fingerprint: "acme|analyst|remote",
      event: "screen",
      on: "2026-12-05",
    },
  ],
  answers: [
    {
      id: "a-1",
      outcomeId: "mail-2",
      at: "2026-12-06T10:00:00Z",
      answer: "no-go",
      on: null,
    },
  ],
  takenBack: ["mail-1"],
  calibration: [],
}

/** Home's index; `d1` has left the mailbox, and only the index still says what it held. */
const INDEX = {
  schema: "some-ui.routine-index/1",
  routine: "jobs",
  day: "2026-12-23",
  from: { digests: [], decisions: ["d1", "d2"], scout: [] },
  applications: APPLICATIONS,
}

const file = (over: Partial<Decisions> = {}): Decisions => ({
  schema: "some-ui.job-decisions/1",
  day: "2026-12-23",
  digestDay: "2026-12-23",
  sharedAt: "2026-12-23T20:00:00Z",
  picks: [],
  notes: {},
  disagreements: [],
  outcomes: [],
  withdrawals: [],
  nextSteps: [],
  ...over,
})

const entry = (
  over: Partial<Decisions["picks"][number]> = {}
): Decisions["picks"][number] => ({
  day: "2026-12-01",
  pickId: "acme-1",
  fingerprint: "acme|analyst|remote",
  id: "e-1",
  decision: "taken",
  reasons: [],
  note: "",
  voice: [],
  debrief: null,
  fit: [],
  ...over,
})

const reply = (
  id: string,
  outcome: "rejected" | "screen",
  on = "2026-12-08"
): MailEvent => ({
  schema: "some-ui.job-outcome/1",
  id,
  fingerprint: "acme|analyst|remote",
  outcome,
  on,
  sent: `${on}T18:00:00Z`,
  note: "",
})

// JM1: what I took back is known whatever the age of the file that said so.
describe("what I applied to, once its files have left the mailbox (#4295)", () => {
  it("is all in home's index, so no file is needed", () => {
    const read = applicationsOf({
      index: INDEX,
      names: ["d1", "d2"],
      files: [],
    })
    if (!read.ok) throw new Error(read.problem)
    expect(read.value.since).toBe("2026-07-26")
    expect(read.value.picks).toEqual([pick()])
    const { recorded, since } = read.value
    expect(
      finishWork({
        mail: [reply("mail-1", "rejected"), reply("mail-3", "rejected")],
        recorded,
      })
    ).toEqual(["mail-3"])
    // mail-2 was answered; mail-4 wasn't.
    const mail = [reply("mail-2", "screen"), reply("mail-4", "screen")]
    expect(
      owed({ mail, recorded, since, held: [] }).now.map((o) => o.outcomeId)
    ).toEqual(["mail-4"])
  })

  it("reads a file home hasn't counted on top, newest share last", () => {
    expect(unnamedIn(INDEX, ["d1", "d2", "d3", "d4"])).toEqual(["d3", "d4"])
    const read = applicationsOf({
      index: INDEX,
      names: ["d1", "d2", "d3", "d4"],
      files: [
        {
          name: "d4",
          file: file({
            sharedAt: "2026-12-23T22:00:00Z",
            picks: [
              entry({ decision: "passed" }),
              entry({ day: "2026-12-20", pickId: "globex-1" }),
              entry({
                day: "2026-12-20",
                pickId: "never-1",
                decision: "passed",
              }),
            ],
          }),
        },
        {
          name: "d3",
          file: file({
            picks: [
              entry({ decision: "taken" }),
              entry({
                day: "2026-12-20",
                pickId: "globex-1",
                debrief: {
                  id: "b-1",
                  minutes: null,
                  friction: null,
                  frictionChips: [],
                  what: "",
                  voice: [],
                  result: "gave-up",
                },
              }),
            ],
            withdrawals: [{ id: "w-1", outcome: "mail-3" }],
          }),
        },
      ],
    })
    if (!read.ok) throw new Error(read.problem)
    expect(read.value.picks).toEqual([
      pick({ decision: "passed" }),
      pick({
        day: "2026-12-20",
        pickId: "globex-1",
        result: "gave-up",
        posting: null,
      }),
    ])
    expect(
      finishWork({
        mail: [reply("mail-1", "rejected"), reply("mail-3", "rejected")],
        recorded: read.value.recorded,
      })
    ).toEqual([])
  })

  it("reads of a newer file no word of mine, and no pick I passed", () => {
    const said = {
      id: "a-3",
      outcomeId: "mail-3",
      at: "2026-12-23T10:00:00Z",
      note: "SAID",
    }
    const whole = file({
      picks: [
        entry({ pickId: "passed-1", decision: "passed", note: "SAID" }),
        entry({
          note: "SAID",
          fit: [{ id: "f-1", note: "SAID", voice: [] }],
          debrief: {
            id: "b-1",
            minutes: null,
            friction: null,
            frictionChips: [],
            what: "SAID",
            voice: [],
            result: "submitted",
          },
        }),
      ],
      outcomes: [
        {
          id: "o-2",
          fingerprint: "acme|analyst|remote",
          event: "reply",
          on: "2026-12-22",
          note: "SAID",
        },
      ],
      withdrawals: [{ id: "w-1", outcome: "o-1" }],
      nextSteps: [
        { ...said, answer: "scheduled", on: "2026-12-30" },
        { ...said, id: "a-4", answer: "no-go", reason: "pay" },
      ],
    })
    const read = applicationsOf({
      index: INDEX,
      names: ["d3"],
      files: [{ name: "d3", file: whole }],
    })
    if (!read.ok) throw new Error(read.problem)
    expect(read.value.recorded[1]).toEqual({
      outcomes: [
        {
          id: "o-2",
          fingerprint: "acme|analyst|remote",
          event: "reply",
          on: "2026-12-22",
        },
      ],
      withdrawals: [{ outcome: "o-1" }],
      nextSteps: [
        {
          id: "a-3",
          outcomeId: "mail-3",
          at: "2026-12-23T10:00:00Z",
          answer: "scheduled",
          on: "2026-12-30",
        },
        {
          id: "a-4",
          outcomeId: "mail-3",
          at: "2026-12-23T10:00:00Z",
          answer: "no-go",
          on: null,
        },
      ],
    })
    expect(JSON.stringify(read.value)).not.toMatch(/SAID|passed-1|"pay"/)
  })

  it("holds JD1: a newer file's untouched decides nothing", () => {
    const untouched = entry({ id: null, decision: "untouched" })
    const read = applicationsOf({
      index: INDEX,
      names: ["d3"],
      files: [{ name: "d3", file: file({ picks: [untouched] }) }],
    })
    expect(read).toMatchObject({ ok: true, value: { picks: [pick()] } })
  })

  it("ends a wait with a rejection I recorded, as home lists it", () => {
    const outcomes = [
      { ...APPLICATIONS.outcomes[0], event: "rejected", on: "2026-12-09" },
    ]
    const index = { ...INDEX, applications: { ...APPLICATIONS, outcomes } }
    const read = applicationsOf({ index, names: [], files: [] })
    if (!read.ok) throw new Error(read.problem)
    const { recorded, since } = read.value
    const mail = [reply("mail-4", "screen")]
    expect(owed({ mail, recorded, since, held: [] }).now).toEqual([])
  })

  it("adds no pick a newer file only passed, archived or left", () => {
    const picks = (["passed", "archived", "untouched"] as const).map(
      (decision) => entry({ pickId: `new-${decision}`, decision })
    )
    const files = [{ name: "d3", file: file({ picks }) }]
    const read = applicationsOf({ index: INDEX, names: ["d3"], files })
    expect(read).toMatchObject({ ok: true, value: { picks: [pick()] } })
  })

  it("reads a step home lists with no day as scheduled, for no day", () => {
    const answer = {
      id: "a-2",
      outcomeId: "mail-2",
      at: "2026-12-06T10:00:00Z",
      answer: "scheduled",
      on: null,
    } as const
    expect(stepState(answer, null)).toEqual({
      state: "scheduled",
      on: null,
      by: "owner",
    })
  })

  it("doesn't read again a file the index counts", () => {
    const read = applicationsOf({
      index: INDEX,
      names: ["d2"],
      files: [
        { name: "d2", file: file({ picks: [entry({ decision: "passed" })] }) },
      ],
    })
    expect(read).toMatchObject({ ok: true, value: { picks: [pick()] } })
  })

  it.each([
    ["there is no index", null, ["d1"], /missing/],
    [
      "the index is from before it said so",
      { ...INDEX, applications: undefined },
      ["d1"],
      /doesn't say/,
    ],
    [
      "home couldn't count a file whole",
      { ...INDEX, applications: { ...APPLICATIONS, unread: ["d2"] } },
      ["d2"],
      /couldn't read all of d2/,
    ],
    [
      "a file listed is in neither the index nor the run",
      INDEX,
      ["d2", "d9"],
      /doesn't count d9/,
    ],
    [
      "an entry doesn't read",
      { ...INDEX, applications: { ...APPLICATIONS, picks: [{ day: "x" }] } },
      ["d1"],
      /missing/,
    ],
  ])("is not told when %s", (_why, index, names, problem) => {
    const read = applicationsOf({ index, names, files: [] })
    expect(read).toEqual({
      ok: false,
      problem: expect.stringMatching(problem),
    })
  })
})

/**
 * Home's list and the files' own, held to be the same. `home-index.json` is
 * what paulgsc/server's `jobs_index` made on 2026-12-23 of the three
 * decisions files beside it and one digest. The other side reads those files
 * here, on an index that counts none of them.
 */
describe("home's list is the one its files give (#4295)", () => {
  const FILES = ["2026-12-01", "2026-12-02", "2026-12-03"].map(
    (day) => `decisions-${day}.json`
  )
  const raw = (name: string): string =>
    readFileSync(
      fileURLToPath(
        new URL(`fixtures/applications/${name}`, import.meta.url).href
      ),
      "utf8"
    )
  const listed = (
    index: unknown,
    files: ReadonlyArray<string>
  ): Applications => {
    const read = applicationsOf({
      index,
      names: FILES,
      files: files.map((name) => {
        const parsed = parseDecisions(raw(name))
        if (!parsed.ok) throw new Error(parsed.problem)
        return { name, file: parsed.value }
      }),
    })
    if (!read.ok) throw new Error(read.problem)
    return read.value
  }
  /** What a run makes of them, whichever side they came from. */
  const told = ({ picks, recorded }: Applications): unknown => {
    const taken = new Set(
      recorded.flatMap((r) => r.withdrawals.map((w) => w.outcome))
    )
    const outcomes = recorded
      .flatMap((r) => r.outcomes)
      .filter((o) => !taken.has(o.id))
      .map((o) => [o.id, o.fingerprint, o.event, o.on].join(" "))
    const answers = standingAnswers(recorded.flatMap((r) => [...r.nextSteps]))
    return {
      picks: picks.map(({ posting: _posting, ...rest }) => rest),
      outcomes: [...new Set(outcomes)],
      answers: [...answers.values()].map((a) => [a.id, a.answer, a.on ?? null]),
      takenBack: [...taken].filter((id) => id.startsWith("mail-")),
    }
  }

  it("for every pick, outcome, answer and withdrawal", () => {
    const home: unknown = JSON.parse(raw("home-index.json"))
    const none = {
      ...INDEX,
      from: { decisions: [] },
      applications: {
        ...APPLICATIONS,
        picks: [],
        outcomes: [],
        answers: [],
        takenBack: [],
      },
    }
    const fromHome = told(listed(home, []))
    expect(fromHome).toEqual(told(listed(none, FILES)))
    expect(fromHome).toMatchObject({
      picks: [
        { pickId: "acme", decision: "taken", result: "submitted" },
        { pickId: "globex", decision: "passed", result: null },
        { pickId: "umbrella", decision: "taken", result: null },
      ],
      takenBack: ["mail-9"],
    })
  })
})
