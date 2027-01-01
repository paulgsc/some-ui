/**
 * The jobs boards suggested by email (#4721), read from the record: each
 * with the newest answer a digest gives it, for 30 days. Every one is made up.
 */
import type { Digest } from "@some-ui/job-desk"
import { describe, expect, it } from "vitest"

import { MACHINERY, strings } from "@/lib/home-link/__tests__/machinery"
import type { JobEvent, JobsState } from "@/lib/jobs/model"
import { EMPTY } from "@/lib/jobs/model"
import type { SuggestedEvent } from "@/lib/jobs/suggested"
import {
  boardSearch,
  lastDayOf,
  SUGGESTED_AT,
  suggestedJobs as jobsOf,
  suggestedPick,
  webSearch,
} from "@/lib/jobs/suggested"
import { SUGGESTED_WORDS } from "@/lib/jobs/suggested-words"

import { digest } from "./fixture"

const TODAY = "2026-10-31"

const suggestedJobs = (
  held: Pick<JobsState, "log" | "digests">,
  today: string
): ReturnType<typeof jobsOf> => jobsOf({ ...EMPTY, ...held }, today)

type End = NonNullable<Digest["scouts"][number]["suggested"]>["end"]

const suggestion = (
  id: string,
  rest: Partial<SuggestedEvent> = {}
): SuggestedEvent => ({
  id,
  at: "2026-10-30T15:00:00Z",
  type: "suggested",
  company: "Alder Freight",
  title: "Backend Engineer",
  location: "Tacoma, WA",
  pay: "$120,000 - $150,000 a year",
  board: "indeed",
  on: "2026-10-30",
  source: "mail",
  ...rest,
})

const answers = (
  day: string,
  ...ends: ReadonlyArray<readonly [string, End, string?]>
): Digest => ({
  ...digest(day),
  scouts: ends.map(([scoutId, end, pickId]) => ({
    scoutId,
    verdict:
      end === "picked" || end === "waits"
        ? "agree"
        : end === "unread"
          ? "not-found"
          : "disagree",
    note: `Said ${end}.`,
    pickId: pickId ?? null,
    rule:
      { had: "already yours", closed: "no longer open" }[String(end)] ?? null,
    review: null,
    suggested: {
      end,
      read:
        end === "picked"
          ? {
              link: "https://jobs.example.com/1",
              isCopy: true,
              isPlaceUnsure: false,
            }
          : null,
    },
  })),
})

const pasting = (suggestionId?: string): JobEvent => ({
  id: "s1",
  at: "2026-10-30T20:00:00Z",
  type: "scout",
  scout: {
    id: "sc1",
    url: "https://www.indeed.com/viewjob?jk=1",
    track: "software",
    family: null,
    title: "Backend Engineer · Alder Freight",
    why: "",
    postingText: "The posting.",
    ...(suggestionId === undefined ? {} : { suggestionId }),
  },
  voice: [],
})

describe("a job a board suggested", () => {
  it("stands as the newest digest says, whichever was read first", () => {
    const log = [suggestion("mail-a"), suggestion("mail-b")]
    const digests = [
      answers("2026-10-31", ["mail-a", "picked", "nor-0b77"]),
      answers("2026-10-30", ["mail-a", "waits"]),
    ]
    expect(
      suggestedJobs({ log, digests }, TODAY).map(({ job, at }) => [job.id, at])
    ).toEqual([
      ["mail-a", "picked"],
      ["mail-b", "new"],
    ])
  })

  it("still waits after a day it couldn't be read", () => {
    const digests = [
      answers("2026-10-30", ["mail-a", "waits"]),
      answers("2026-10-31", ["mail-a", "unread"]),
    ]
    const [job] = suggestedJobs({ log: [suggestion("mail-a")], digests }, TODAY)
    expect([job.at, job.answer?.day]).toEqual(["waits", "2026-10-30"])
  })

  it("drops off once its email is more than 30 days old", () => {
    const log = [
      suggestion("mail-a", { on: "2026-10-01" }),
      suggestion("mail-b", { on: "2026-09-30" }),
    ]
    expect(
      suggestedJobs({ log, digests: [] }, TODAY).map(({ job }) => job.id)
    ).toEqual(["mail-a"])
  })

  it("counts as pasted once a scout names it, never its twin, and only an unread one", () => {
    const log = [
      suggestion("mail-a"),
      suggestion("mail-b", { location: "Portland, OR" }),
      suggestion("mail-c"),
    ]
    const digests = [
      answers(
        "2026-10-31",
        ["mail-a", "unread"],
        ["mail-b", "unread"],
        ["mail-c", "poor"]
      ),
    ]
    const ends = (id?: string): ReadonlyArray<string> =>
      suggestedJobs({ log: [...log, pasting(id)], digests }, TODAY).map(
        ({ at }) => at
      )
    expect(ends("mail-a")).toEqual(["pasted", "unread", "poor"])
    expect(ends("mail-c")).toEqual(["unread", "unread", "poor"])
    // One I scouted myself, though it reads the same.
    expect(ends()).toEqual(["unread", "unread", "poor"])
  })

  it("stays, good and waiting, past its month, and says until when it waits", () => {
    const log = [suggestion("mail-a", { on: "2026-10-01" })]
    const at = (today: string, end: End = "waits"): ReadonlyArray<string> =>
      suggestedJobs(
        { log, digests: [answers("2026-10-20", ["mail-a", end])] },
        today
      ).map((j) => j.at)
    expect(lastDayOf(log[0])).toBe("2026-10-31")
    expect(at("2026-10-31")).toEqual(["waits"])
    expect(at("2026-11-01")).toEqual(["late"])
    expect(at("2026-11-01", "unread")).toEqual([])
    expect(at("2026-11-30")).toEqual(["late"])
    expect(at("2026-12-01")).toEqual([])
    const digests = [answers("2026-10-20", ["mail-a", "waits"])]
    const withScout = { log: [...log, pasting("mail-a")], digests }
    // Once I paste it, it is a scout of mine, and is no longer asked for.
    expect(suggestedJobs(withScout, "2026-11-01")).toEqual([])
    expect(suggestedJobs(withScout, TODAY)[0].at).toBe("waits")
    expect(SUGGESTED_WORDS.until("2026-10-31")).toBe("Waits until Oct 31.")
  })

  it("is told the same from an answer an older app kept without its end", () => {
    const ends = [
      ["a", "picked", "nor-0b77"],
      ["b", "waits"],
      ["c", "unread"],
      ["d", "closed"],
      ["e", "had"],
      ["f", "poor"],
    ] as const
    const full = answers("2026-10-31", ...ends)
    const old = {
      ...full,
      scouts: full.scouts.map((s) => ({ ...s, suggested: null })),
    }
    const log = ends.map(([id]) => suggestion(id))
    expect(
      suggestedJobs({ log, digests: [old] }, TODAY).map(({ at }) => at)
    ).toEqual(ends.map(([, end]) => end))
  })

  it("is new only where the digests go back to its email, and not known here otherwise", () => {
    const log = [suggestion("mail-a")]
    const at = (...days: ReadonlyArray<string>): ReadonlyArray<string> =>
      suggestedJobs({ log, digests: days.map(digest) }, TODAY).map((j) => j.at)
    expect(at("2026-10-30", "2026-10-31")).toEqual(["new"])
    expect(at("2026-10-31")).toEqual(["unknown"])
    expect(at()).toEqual(["unknown"])
  })

  it("is a pick of mine only while that pick is open, and never by name once it was turned down", () => {
    const digests = [answers("2026-10-31", ["mail-a", "picked", "nor-0b77"])]
    const print = digests[0].picks[0].fingerprint
    const pick = { day: "2026-10-31", pickId: "nor-0b77", fingerprint: print }
    const since = { id: "e", at: "2026-10-31T20:00:00Z" }
    const at = (events: ReadonlyArray<JobEvent>, today = TODAY): unknown =>
      suggestedJobs(
        { log: [suggestion("mail-a"), ...events], digests },
        today
      )[0].at
    expect(at([])).toBe("picked")
    expect(at([{ ...since, type: "taken", ...pick }])).toBe("picked")
    expect(at([], "2026-11-20")).toBe("had")
    const turnedDown: JobEvent = {
      ...since,
      type: "outcome",
      fingerprint: print,
      event: "rejected",
      on: TODAY,
      note: "",
    }
    expect(at([turnedDown])).toBe("had")
    const withdrawn: JobEvent = {
      ...since,
      id: "w",
      type: "outcome-withdrawn",
      outcomeId: "e",
    }
    expect(at([turnedDown, withdrawn])).toBe("picked")
    const other = { ...turnedDown, fingerprint: "tern works|porter|remote" }
    expect(at([other])).toBe("picked")
  })

  it("is dealt with once I applied to it or heard of it, however the run left it", () => {
    const company = "Alder Freight, Inc."
    const title = "Backend Engineer (Remote)"
    const of = { id: "e", at: "2026-10-31T20:00:00Z", on: TODAY } as const
    const fingerprint = "alder freight|backend engineer|remote"
    const heard: ReadonlyArray<JobEvent> = [
      {
        ...of,
        type: "applied",
        fingerprint,
        company: "Alder Freight",
        title: "Backend Engineer",
        location: "Remote",
        board: "indeed",
        note: "Applied, by email",
        source: "mail",
      },
      { ...of, type: "going-on", fingerprint, source: "mail" },
      { ...of, type: "outcome", fingerprint, event: "rejected", note: "" },
    ]
    for (const end of ["waits", "unread", "poor", "closed"] as const)
      for (const event of heard) {
        const digests = [answers("2026-10-31", ["mail-a", end])]
        const log = [suggestion("mail-a", { company, title })]
        expect(suggestedJobs({ log, digests }, TODAY)[0].at).toBe(end)
        expect(
          suggestedJobs({ log: [...log, event], digests }, TODAY)[0].at
        ).toBe("had")
      }
  })

  it("is hidden once its role turned me down, however that is written, and another role there never is", () => {
    const rejected = (title: string): JobEvent => ({
      id: "e",
      at: "2026-10-31T20:00:00Z",
      on: TODAY,
      type: "outcome",
      fingerprint: `alder freight inc|${title}|remote`,
      event: "rejected",
      note: "",
    })
    const at = (title: string): string =>
      suggestedJobs(
        {
          log: [
            suggestion("mail-a", { title: "Senior Engineer" }),
            rejected(title),
          ],
          digests: [answers("2026-10-31", ["mail-a", "waits"])],
        },
        TODAY
      )[0].at
    for (const same of [
      "senior engineer",
      "sr engineer",
      "senior engineer remote",
      "sr engineer hybrid tacoma wa",
    ])
      expect(at(same)).toBe("had")
    for (const other of ["senior engineer in test", "senior platform engineer"])
      expect(at(other)).toBe("waits")
    expect(SUGGESTED_WORDS.at("had")).toBe("Already answered")
  })

  it("is hidden by an answer that names no title only where nothing came of it, and never by an application that names none", () => {
    const of = { id: "e", at: "2026-10-31T20:00:00Z", on: TODAY } as const
    const { company } = digest("2026-10-30").picks[0].posting
    const fingerprint = `${company.toLowerCase()}|not stated|not stated`
    const rejected: JobEvent = {
      ...of,
      type: "outcome",
      fingerprint,
      event: "rejected",
      note: "",
    }
    const goingOn: JobEvent = {
      ...of,
      type: "going-on",
      fingerprint,
      source: "mail",
    }
    const at = (event: JobEvent, end: End | null, today = TODAY): string => {
      const said = end === null ? [] : [["mail-a", end, "nor-0b77"] as const]
      return suggestedJobs(
        {
          log: [suggestion("mail-a", { company }), event],
          digests: [answers("2026-10-30", ...said)],
        },
        today
      )[0].at
    }
    for (const end of ["picked", "waits"] as const)
      expect(at(rejected, end)).toBe(end)
    expect(at(rejected, null)).toBe("new")
    expect(at(rejected, "waits", "2026-12-05")).toBe("late")
    for (const end of ["poor", "unread", "closed"] as const) {
      expect(at(rejected, end)).toBe("had")
      expect(at(goingOn, end)).toBe(end)
    }
  })

  it("isn't taken for new by an old digest kept for a pick of mine", () => {
    const days = Array.from({ length: 30 }, (_, i) =>
      digest(`2026-10-${String(i + 2).padStart(2, "0")}`)
    )
    const log = [suggestion("mail-a", { on: "2026-10-01" })]
    const at = (digests: ReadonlyArray<Digest>): string =>
      suggestedJobs({ log, digests: [...digests] }, TODAY)[0].at
    expect(at([digest("2026-09-25"), ...days])).toBe("unknown")
    expect(at([digest("2026-10-01"), ...days.slice(1)])).toBe("new")
  })

  it("is searched on its board by what the email named", () => {
    expect(boardSearch(suggestion("a", { title: "R&D Engineer" }))).toBe(
      "https://www.indeed.com/jobs?q=R%26D+Engineer+Alder+Freight&l=Tacoma%2C+WA"
    )
    expect(
      boardSearch(
        suggestion("a", { board: "linkedin", location: "Not stated" })
      )
    ).toBe(
      "https://www.linkedin.com/jobs/search/?keywords=Backend+Engineer+Alder+Freight"
    )
    const other = suggestion("a", { board: "other" })
    expect(boardSearch(other)).toBeNull()
    expect(webSearch(other)).toBe(
      "https://www.google.com/search?q=Backend+Engineer+Alder+Freight+job"
    )
  })

  it("says on its pick which board, and that it was read on another site", () => {
    const state = {
      ...EMPTY,
      log: [suggestion("mail-a")],
      digests: [answers("2026-10-31", ["mail-a", "picked", "nor-0b77"])],
    }
    expect(suggestedPick(state, "2026-10-31", "nor-0b77")).toEqual({
      board: "indeed",
      isCopy: true,
      isPlaceUnsure: false,
    })
    expect(suggestedPick(state, "2026-10-31", "tid-7f2a")).toBeNull()
    expect(suggestedPick(state, "2026-10-30", "nor-0b77")).toBeNull()
  })
})

describe("what is said of them", () => {
  it("never names the machinery", () => {
    const { at, says, line, lookOn, pick, until, ...fixed } = SUGGESTED_WORDS
    const said = [
      ...strings(fixed),
      ...SUGGESTED_AT.flatMap((a) => [at(a), says(a)]),
      line(suggestion("a", { pay: null })),
      lookOn("other"),
      until("2026-10-31"),
      pick({ board: "indeed", isCopy: true, isPlaceUnsure: true }),
    ]
    expect(said.filter((text) => MACHINERY.test(text))).toEqual([])
  })

  it("leaves out a place and a pay the email didn't give", () => {
    expect(
      SUGGESTED_WORDS.line(
        suggestion("a", { location: "Not stated", pay: null })
      )
    ).toBe("Indeed, Oct 30")
    expect(SUGGESTED_WORDS.line(suggestion("a"))).toBe(
      "Tacoma, WA · $120,000 - $150,000 a year · Indeed, Oct 30"
    )
  })
})
