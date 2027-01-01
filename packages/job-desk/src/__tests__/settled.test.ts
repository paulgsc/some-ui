/**
 * TM2 (`src/trash.ts`): once every message is accounted for from a start day,
 * nothing no check has settled for good is trashed, by the rule and by the
 * commands that print what goes.
 */
import * as fs from "node:fs"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { finishWork } from "@job-desk/finish"
import type { MailEvent } from "@job-desk/mail"
import { OUTCOME_NOTES } from "@job-desk/outcome"
import { sampleDigest } from "@job-desk/sample"
import { parseSeen, type Seen, seenFileName } from "@job-desk/seen"
import { settledOnly } from "@job-desk/trash"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

const START = "2027-01-04"
const CLASSES = [
  "asks",
  "nothing-to-do",
  "unrelated",
  "unsure",
  "failed",
] as const
type Class = (typeof CLASSES)[number]

const list = (at: string, entries: Readonly<Record<string, Class>>): Seen => {
  const parsed = parseSeen(
    JSON.stringify({
      schema: "some-ui.routine-run/1",
      routine: "mailseen",
      startedAt: at,
      at,
      entries: Object.entries(entries).map(([id, is]) => ({
        id,
        is,
        by: "opened",
      })),
    })
  )
  if (!parsed.ok) throw new Error(parsed.problem)
  return parsed.value
}
const [FIRST, SECOND, THIRD] = [
  "2027-01-04T15:30:00Z",
  "2027-01-04T21:30:00Z",
  "2027-01-05T03:30:00Z",
] as const

/** A rejection of one job, which lets its message go when it is all there is. */
const rejected = (message: string, sent: string): MailEvent => ({
  schema: "some-ui.job-outcome/1",
  id: `mail-${message}`,
  fingerprint: "acme|data analyst|remote",
  outcome: "rejected",
  on: sent.slice(0, 10),
  sent,
  note: OUTCOME_NOTES.rejected,
})
/** Noon in Los Angeles that day. */
const noon = (day: string): string => `${day}T20:00:00Z`
const goes = (
  mail: ReadonlyArray<MailEvent>,
  lists: ReadonlyArray<Seen>
): ReadonlyArray<string> =>
  settledOnly(finishWork({ mail, recorded: [] }), { mail, start: START, lists })

describe("TM2: what no check has settled is never trashed", () => {
  it("goes by its newest entry, whatever came before, in any order", () => {
    const mail = [rejected("a1", noon(START))]
    for (const was of CLASSES)
      for (const is of CLASSES) {
        const lists = [list(FIRST, { a1: was }), list(SECOND, { a1: is })]
        const goesNow = is === "unsure" || is === "failed" ? [] : ["mail-a1"]
        expect([was, is, goes(mail, lists)]).toEqual([was, is, goesNow])
        expect(goes(mail, [...lists].reverse())).toEqual(goesNow)
      }
  })

  it("holds one in no list sent on the start day or after, by Los Angeles", () => {
    const from = (sent: string): ReadonlyArray<string> =>
      goes([rejected("a1", sent)], [list(FIRST, { b2: "unrelated" })])
    expect(from("2027-01-04T07:59:59Z")).toEqual(["mail-a1"])
    expect(from("2027-01-04T08:00:00Z")).toEqual([])
    expect(from(noon("2027-02-01"))).toEqual([])
  })

  // One email turns me down for one job and says more of another: the first
  // is kept, and then something goes wrong before the second is.
  it.each([
    ["the mailbox refused the second", "failed"],
    ["the second couldn't be made to pass", "unsure"],
    ["the run was cut off before it put a list", null],
  ] as const)("never trashes an email kept in part: %s", (_why, is) => {
    const mail = [rejected("a1", noon(START))]
    const lists = is === null ? [] : [list(FIRST, { a1: is })]
    expect(goes(mail, lists)).toEqual([])
    // The next run stops before it reads it again.
    lists.push(list(SECOND, { b2: "unrelated" }))
    expect(goes(mail, lists)).toEqual([])
    // One reads it whole and keeps the rest: a request holds it (TM1), and
    // with nothing more to keep, it goes.
    lists.push(list(THIRD, { a1: "nothing-to-do" }))
    const more: MailEvent = {
      schema: "some-ui.job-outcome/1",
      id: "mail-a1-a2",
      fingerprint: "acme|clerk|remote",
      outcome: "interview",
      on: START,
      sent: noon(START),
      note: OUTCOME_NOTES.interview,
    }
    expect(goes([...mail, more], lists)).toEqual([])
    expect(goes(mail, lists)).toEqual(["mail-a1"])
  })
})

/** The package's own command, run in `at` as a pass runs it; what it prints. */
const run = async (
  command: string,
  ...args: ReadonlyArray<string>
): Promise<unknown> => {
  const said: Array<string> = []
  const out = vi.spyOn(process.stdout, "write").mockImplementation((text) => {
    said.push(String(text))
    return true
  })
  const { argv } = process
  process.argv = ["node", command, ...args]
  vi.resetModules()
  try {
    await import(
      new URL(`../../scripts/${command}.mjs`, import.meta.url).pathname
    )
  } finally {
    process.argv = argv
    out.mockRestore()
  }
  return JSON.parse(said.join(""))
}
const TrashSchema = z.object({ trash: z.array(z.string()) })
const FileSchema = z.record(z.string(), z.unknown())

// In the index, `mail-1` is a request I let pass; `mail-2` is a rejection.
describe.each([
  ["finish", [], "mail-2", (out: unknown): unknown => out],
  [
    "steps",
    ["2027-01-06"],
    "mail-1",
    (out: unknown): unknown => TrashSchema.parse(out).trash,
  ],
] as const)("what `%s` prints for the trash (TM2)", (command, args, id, of) => {
  let at: string
  const put = (name: string, raw: string): void =>
    writeFileSync(join(at, name), raw)
  const settle = (seen: Seen): void =>
    put(`run/${seenFileName(seen.at)}`, JSON.stringify(seen))
  const printed = async (...more: ReadonlyArray<string>): Promise<unknown> =>
    of(await run(command, at, ...args, ...more))

  beforeEach(() => {
    at = mkdtempSync(join(tmpdir(), "job-desk-trash-"))
    const source = (name: string): string =>
      readFileSync(new URL(name, import.meta.url), "utf8")
    const kept = (sample: string, as: string): string =>
      JSON.stringify({
        ...FileSchema.parse(JSON.parse(source(`../sample.${sample}.json`))),
        id: as,
        on: START,
        sent: noon(START),
      })
    for (const folder of ["run", "outcome", "decisions", "brief"])
      mkdirSync(join(at, folder))
    put("index.json", source("fixtures/applications/home-index.json"))
    put(
      "decisions.json",
      JSON.stringify(
        [1, 2, 3].map((day) => `decisions-2026-12-0${String(day)}.json`)
      )
    )
    put("brief.json", "[]")
    put("outcome/waiting-mail-1.json", kept("waiting", "mail-1"))
    put("outcome/outcome-mail-2.json", kept("outcome", "mail-2"))
  })
  afterEach(() => {
    rmSync(at, { recursive: true })
  })

  it("holds what no list has, needs no listing, and reads every list", async () => {
    // As the older pass asks.
    expect(await printed()).toEqual([id])
    expect(await printed(START)).toEqual([])
    settle(list(FIRST, { "1": "asks", "2": "nothing-to-do" }))
    expect(await printed(START)).toEqual([id])
    settle(list(SECOND, { "1": "failed", "2": "failed" }))
    expect(await printed(START)).toEqual([])
    settle(list(THIRD, { b2: "unrelated" }))
    expect(await printed(START)).toEqual([])
  })

  it.runIf(command === "steps")(
    "an ask left in the inbox is printed for the record, which `check` takes, only while it is told of (C3221)",
    async () => {
      const startedAt = "2027-01-05T15:30:00Z"
      put(
        "listing.json",
        JSON.stringify({
          from: START,
          pages: [
            {
              asked: null,
              next: null,
              threads: [
                {
                  id: "t",
                  count: 1,
                  messages: [{ id: "9", on: START, inbox: true }],
                },
              ],
            },
          ],
        })
      )
      const left = list(FIRST, { "9": "unsure" })
      settle({
        ...left,
        entries: left.entries.map((e) => ({ ...e, asks: { until: null } })),
      })
      const name = "run-mail-20270105T153000Z.json"
      put(
        name,
        JSON.stringify({
          schema: "some-ui.routine-run/1",
          routine: "mail",
          startedAt,
          finishedAt: "2027-01-05T15:40:00Z",
          outcome: "done",
          why: null,
          found: 0,
          reached: 0,
          classes: { waits: 0, "nothing-to-do": 0 },
          unsettled: 0,
          unreadSince: null,
          trash: {
            planned: 0,
            held: 0,
            tried: 0,
            seen: 0,
            refused: 0,
            unknown: 0,
          },
          asksLeft: true,
        })
      )
      const unread = (): Promise<unknown> => run("unread", at, START, startedAt)
      const check = async (of = name): Promise<unknown> => {
        try {
          return await run("check", join(at, of))
        } finally {
          process.exitCode = undefined
        }
      }
      expect(await unread()).not.toHaveProperty("asksLeft")
      const seen = `run/${seenFileName(FIRST)}`
      expect(await check()).toEqual([expect.stringContaining("asksLeft")])
      expect(await check(seen)).toEqual([expect.stringContaining("asks")])
      expect(await run("unread", at, START)).not.toHaveProperty("again")
      vi.doMock("node:fs", () => ({
        ...fs,
        readFileSync: (path: string, as: "utf8"): string =>
          path.endsWith("MAIL-EVERY.md")
            ? "**Tell of an ask left in my inbox: on.**"
            : readFileSync(path, as),
      }))
      vi.useFakeTimers({ now: new Date(startedAt), toFake: ["Date"] })
      try {
        // Not before this check has read it again itself.
        expect(await unread()).toMatchObject({ asksLeft: false, triedAgain: 0 })
        const again = list("2027-01-05T15:29:00Z", { "9": "unsure" })
        settle({
          ...again,
          startedAt,
          at: startedAt,
          entries: again.entries.map((e) => ({ ...e, asks: { until: null } })),
        })
        expect(await unread()).toMatchObject({ asksLeft: true, triedAgain: 1 })
        // Nor while something new is unread.
        const whole = readFileSync(join(at, "listing.json"), "utf8")
        put(
          "listing.json",
          whole.replace(
            '"threads":[',
            `"threads":[{"id":"u","count":1,"messages":[{"id":"8","on":"${START}","inbox":true}]},`
          )
        )
        expect(await unread()).toMatchObject({ unread: ["8"], asksLeft: false })
        put("listing.json", whole)
        expect(await unread()).not.toHaveProperty("again")
        expect(await run("unread", at, START)).toMatchObject({
          unread: [],
          again: ["9"],
        })
        expect(await check()).toEqual([])
        expect(await check(seen)).toEqual([])
        vi.setSystemTime(new Date("2027-01-05T15:29:59Z"))
        expect(await unread()).toMatchObject({ asksLeft: false })
        // Before the inbox is listed, it says only the day to list from.
        rmSync(join(at, "listing.json"))
        expect(await run("unread", at, START)).toEqual({ from: START })
      } finally {
        vi.useRealTimers()
        vi.doUnmock("node:fs")
      }
    }
  )

  it("holds older mail until it is read the new way, and `older` lists it after the new (C3220)", async () => {
    const day = "2026-12-20"
    for (const name of ["waiting-mail-1", "outcome-mail-2"])
      put(
        `outcome/${name}.json`,
        JSON.stringify({
          ...FileSchema.parse(
            JSON.parse(readFileSync(join(at, `outcome/${name}.json`), "utf8"))
          ),
          on: day,
          sent: noon(day),
        })
      )
    const listed = (
      name: string,
      from: string,
      messages: ReadonlyArray<readonly [string, string]>
    ): void =>
      put(
        name,
        JSON.stringify({
          from,
          pages: [
            {
              asked: null,
              next: null,
              threads: messages.map(([m, on]) => ({
                id: m,
                count: 1,
                messages: [{ id: m, on, inbox: true }],
              })),
            },
          ],
        })
      )
    const older = (...more: ReadonlyArray<string>): Promise<unknown> =>
      run("older", at, START, ...more)
    // Off: what the older pass kept goes by its own rules, and none is read.
    listed("older.json", day, [
      ["1", day],
      ["2", day],
    ])
    expect(await printed(START)).toEqual([id])
    expect(await older(FIRST)).toEqual({ from: null })
    vi.doMock("node:fs", () => ({
      ...fs,
      readFileSync: (path: string, as: "utf8"): string =>
        path.endsWith("MAIL-EVERY.md")
          ? `**Older mail from: ${day}.**`
          : readFileSync(path, as),
    }))
    try {
      expect(await printed(START)).toEqual([])
      // New mail comes first: not listed yet, then not settled.
      const waits = { from: day, problems: [], older: [], olderLeft: 2 }
      expect(await older()).toEqual(waits)
      listed("listing.json", START, [["9", START]])
      expect(await older()).toEqual(waits)
      settle(list(FIRST, { "9": "unrelated" }))
      expect(await older(FIRST)).toEqual({
        ...waits,
        older: ["1", "2"],
        olderReached: 0,
      })
      settle(list(SECOND, { "1": "asks", "2": "nothing-to-do" }))
      expect(await printed(START)).toEqual([id])
      expect(await older(SECOND)).toEqual({
        ...waits,
        olderLeft: 0,
        olderReached: 2,
      })
      // New mail is listed from where the last check says, not whole from the
      // start: a listing of it from another day is no whole one.
      put(
        "run/run-mail-20270125T153000Z.json",
        JSON.stringify({
          schema: "some-ui.routine-run/1",
          routine: "mail",
          startedAt: "2027-01-25T15:30:00Z",
          finishedAt: "2027-01-25T15:40:00Z",
          outcome: "done",
          why: null,
          found: 0,
          reached: 0,
          classes: { waits: 0, "nothing-to-do": 0 },
          unsettled: 0,
          unreadSince: null,
          trash: {
            planned: 0,
            held: 0,
            tried: 0,
            seen: 0,
            refused: 0,
            unknown: 0,
          },
        })
      )
      const late = "2027-01-11"
      listed("older.json", day, [["3", day]])
      expect(await older()).toMatchObject({ older: [], olderLeft: 1 })
      expect(await run("unread", at, START)).toMatchObject({
        from: late,
        unread: [],
        unreadSince: late,
      })
      listed("listing.json", late, [])
      expect(await older()).toMatchObject({ older: ["3"], olderLeft: 1 })
      rmSync(join(at, "run/run-mail-20270125T153000Z.json"))
      listed("listing.json", START, [["9", START]])
      // What `unread` says of new mail is no other for it.
      expect(await run("unread", at, START, SECOND)).toMatchObject({
        from: START,
        unread: [],
        unreadSince: null,
        reached: 2,
      })
    } finally {
      vi.doUnmock("node:fs")
    }
  })

  /** A suggested job, as the message `id` names it, sent at `sent`. */
  const suggest = (jobId: string, on: string): void => {
    const sample = new URL("../sample.suggestion.json", import.meta.url)
    put(
      `outcome/suggestion-${jobId}.json`,
      JSON.stringify({
        ...FileSchema.parse(JSON.parse(readFileSync(sample, "utf8"))),
        id: jobId,
        on,
        sent: noon(on),
      })
    )
  }

  it("gives an email with a suggested job once a digest settles it, and holds it without one (#4721)", async () => {
    const digest = (end: string): string =>
      JSON.stringify({
        ...sampleDigest(),
        scouts: [
          {
            scoutId: `${id}-a2`,
            verdict: "disagree",
            note: "Yours.",
            pickId: null,
            rule: "already yours",
            suggested: { end, read: null },
          },
        ],
      })
    settle(list(FIRST, { "1": "asks", "2": "nothing-to-do" }))
    const warned = vi.spyOn(process.stderr, "write").mockReturnValue(true)
    // With no suggested job kept, no digest is so much as looked at.
    mkdirSync(join(at, "digest"))
    put("digest/digest-2027-01-04.json", "{")
    expect(await printed(START)).toEqual([id])
    expect(warned).not.toHaveBeenCalled()
    rmSync(join(at, "digest"), { recursive: true })
    suggest(`${id}-a2`, START)
    vi.useFakeTimers({
      now: new Date("2027-01-06T20:00:00Z"),
      toFake: ["Date"],
    })
    try {
      expect(await printed(START)).toEqual([])
      expect(warned).toHaveBeenCalledWith(expect.stringContaining("digest"))
      mkdirSync(join(at, "digest"))
      put("digest/digest-2027-01-05.json", digest("waits"))
      expect(await printed(START)).toEqual([])
      put("digest/digest-2027-01-05.json", digest("had"))
      expect(await printed(START)).toEqual([id])
      // One it can't read settles none, and holds no other mail.
      put("digest/digest-2027-01-06.json", "{")
      suggest("mail-9", START)
      settle(
        list(SECOND, {
          "1": "asks",
          "2": "nothing-to-do",
          "9": "nothing-to-do",
        })
      )
      rmSync(join(at, `outcome/suggestion-${id}-a2.json`))
      expect(await printed(START)).toEqual([id])
      expect(warned).toHaveBeenLastCalledWith(
        expect.stringContaining("digest-2027-01-06.json")
      )
      rmSync(join(at, "digest/digest-2027-01-06.json"))
      rmSync(join(at, "outcome/suggestion-mail-9.json"))
      suggest(`${id}-a2`, START)
      // Unanswered, it goes the day after its thirtieth, by my own clock.
      rmSync(join(at, "digest/digest-2027-01-05.json"))
      vi.setSystemTime(new Date("2027-02-04T07:59:00Z"))
      expect(await printed(START)).toEqual([])
      vi.setSystemTime(new Date("2027-02-04T08:01:00Z"))
      expect(await printed(START)).toEqual([id])
    } finally {
      vi.useRealTimers()
      warned.mockRestore()
    }
  })

  it.runIf(command === "steps")(
    "goes by the picks I took and by today, as it is given them",
    async () => {
      const ask = (
        id: string,
        outcome: "interview" | "rejected",
        on: string
      ): void =>
        put(
          `outcome/outcome-${id}.json`,
          JSON.stringify({
            schema: "some-ui.job-outcome/1",
            id,
            fingerprint: "acme|analyst|remote",
            outcome,
            on,
            sent: noon(on),
            note: OUTCOME_NOTES[outcome],
          })
        )
      // The index has that job picked on Dec 1, before this request.
      ask("mail-3", "interview", "2026-12-02")
      ask("mail-4", "rejected", "2026-12-05")
      const step = {
        schema: "some-ui.job-step/1",
        id: "step-mail-3",
        outcomeId: "mail-3",
        due: "2026-12-04",
      }
      expect(await printed()).toEqual(["mail-1", "mail-3"])
      // Picked again the day of the request, it may be of the later sending.
      ask("mail-3", "interview", "2026-12-01")
      expect(await printed()).toEqual(["mail-1"])
      rmSync(join(at, "outcome/outcome-mail-4.json"))
      for (const [on, goes] of [
        ["2027-01-05", true],
        ["2027-01-06", false],
      ] as const) {
        put(
          "outcome/step-mail-3.json",
          JSON.stringify({
            ...step,
            settled: "scheduled",
            on,
            evidence: "invite",
          })
        )
        expect(await printed()).toEqual(
          goes ? ["mail-1", "mail-3"] : ["mail-1"]
        )
      }
    }
  )

  it.runIf(command === "steps")(
    "`owed` puts new mail's decks first, by the text's own start day (C3220)",
    async () => {
      for (const [i, on] of [
        ...Array.from({ length: 5 }, () => "2026-12-30"),
        "2026-12-31",
      ].entries())
        put(
          `outcome/outcome-mail-c${String(i)}.json`,
          JSON.stringify({
            schema: "some-ui.job-outcome/1",
            id: `mail-c${String(i)}`,
            fingerprint: `acme|job ${String(i)}|remote`,
            outcome: "interview",
            on,
            sent: noon(on),
            note: OUTCOME_NOTES.interview,
          })
        )
      expect(await run("owed", at)).toMatchObject({
        now: [{ outcomeId: "mail-c5" }, {}, {}, {}, {}],
        later: 1,
      })
    }
  )

  it.runIf(command === "steps")(
    "`flush` reads the label's listing beside the same folder",
    async () => {
      const kept = (id: string): unknown => ({
        id,
        day: "2026-07-01",
        kept: true,
        inbox: false,
        starred: false,
      })
      const flush = (...args: ReadonlyArray<string>): Promise<unknown> =>
        run("flush", at, ...args)
      await expect(flush("2027-01-06")).rejects.toThrow("kept.json")
      put("kept.json", JSON.stringify({ messages: [kept("f1")] }))
      const none = { flush: [], later: 0 }
      // Switched off, as MAIL-EVERY.md has it.
      expect(await flush("2027-01-06")).toEqual(none)
      vi.doMock("node:fs", () => ({
        ...fs,
        readFileSync: (path: string, as: "utf8"): string =>
          path.endsWith("MAIL-EVERY.md")
            ? "**Empty the kept label: on.**"
            : readFileSync(path, as),
      }))
      try {
        const gone = { flush: ["mail-f1"], later: 0 }
        expect(await flush("2027-01-06")).toEqual(gone)
        expect(await flush("2026-12-27")).toEqual(none)
        // Each thing it reads beside the listing can hold it.
        const booked = "outcome/booking-mail-f1-f2.json"
        put(
          booked,
          JSON.stringify({
            schema: "some-ui.job-booking/1",
            id: "booking-mail-f1-f2",
            outcomeId: "mail-f1",
            sent: "2027-01-02T18:00:00Z",
            says: "cancelled",
          })
        )
        expect(await flush("2027-01-06")).toEqual(none)
        rmSync(join(at, booked))
        put(
          "brief/job-brief-mail-f1.json",
          JSON.stringify({
            ...FileSchema.parse(
              JSON.parse(
                readFileSync(
                  new URL("../sample.brief.json", import.meta.url),
                  "utf8"
                )
              )
            ),
            outcomeId: "mail-f1",
          })
        )
        put("kept.json", JSON.stringify({ messages: [kept("f1"), kept("1")] }))
        rmSync(join(at, "outcome/waiting-mail-1.json"))
        // The deck's day is Dec 12, and the index has my answer of Dec 2.
        expect(await flush("2026-12-30")).toEqual(none)
        expect(await flush("2027-01-06")).toEqual({
          flush: ["mail-1"],
          later: 0,
        })
        expect(await flush("2027-02-01")).toEqual({
          flush: ["mail-1", "mail-f1"],
          later: 0,
        })
      } finally {
        vi.doUnmock("node:fs")
      }
      await expect(flush("2027-01-06", START)).rejects.toThrow("usage:")
    }
  )

  it("stops, printing nothing, rather than guess", async () => {
    settle(list(FIRST, { "1": "asks", "2": "nothing-to-do" }))
    await expect(printed()).rejects.toThrow("give the start day too")
    await expect(printed("today")).rejects.toThrow("is not a start day")
    await expect(printed(START, "more")).rejects.toThrow("usage:")
    put("run/run-mailseen-20270105T000000Z.json", "{")
    await expect(printed(START)).rejects.toThrow("run/run-mailseen-")
    rmSync(join(at, "run"), { recursive: true })
    await expect(printed(START)).rejects.toThrow("run is missing")
  })
})

it("`unread` stops on a listing it can't read, rather than call it missing", async () => {
  const at = mkdtempSync(join(tmpdir(), "job-desk-unread-"))
  try {
    mkdirSync(join(at, "run"))
    expect(await run("unread", at, START)).toEqual({ from: START })
    writeFileSync(join(at, "listing.json"), "{")
    await expect(run("unread", at, START)).rejects.toThrow()
  } finally {
    rmSync(at, { recursive: true })
  }
})
