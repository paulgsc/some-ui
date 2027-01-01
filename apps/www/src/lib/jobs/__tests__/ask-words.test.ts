/**
 * What an ask's slides say (JC4): a fact its email gives in the person's
 * terms, and by name each that matters and isn't there.
 */
import { requestOf, stepOf, type Request } from "@some-ui/job-desk"
import { sampleRequests } from "@some-ui/job-desk/sample"
import { describe, expect, it } from "vitest"

import { MACHINERY } from "@/lib/home-link/__tests__/machinery"
import {
  appliedFacts,
  appointmentLines,
  ASK_WORDS,
  factsOf,
  whenSaid,
} from "@/lib/jobs/ask-words"
import { BRIEF_WORDS } from "@/lib/jobs/brief-words"

const requests = sampleRequests().flatMap(({ message, brief }) => {
  const request = requestOf(brief)
  return request === null ? [] : [[message, request] as const]
})
const of = (message: string): (typeof requests)[number][1] => {
  const found = requests.find(([m]) => m === message)
  if (found === undefined) throw new Error(message)
  return found[1]
}

describe("whenSaid", () => {
  const at = (
    time: string | null,
    zone: string | null,
    until: string | null = null
  ): string =>
    whenSaid(
      time === null
        ? { day: "2026-12-30", time: null, until: null, zone: null }
        : { day: "2026-12-30", time, until, zone }
    )

  it("says a day as the email does, and when that is for me where it is another", () => {
    expect(at(null, null)).toBe("Wed, Dec 30")
    expect(at("17:00", null)).toBe("Wed, Dec 30, 5:00 PM (time zone not given)")
    expect(at("00:05", "America/Los_Angeles")).toBe(
      "Wed, Dec 30, 12:05 AM Pacific"
    )
    expect(at("13:00", "America/New_York", "16:30")).toBe(
      "Wed, Dec 30, 1:00 PM to 4:30 PM New York time (10:00 AM to 1:30 PM for you)"
    )
    expect(at("22:00", "UTC", "24:00")).toBe(
      "Wed, Dec 30, 10:00 PM to midnight UTC (2:00 PM to 4:00 PM for you)"
    )
    expect(at("09:00", "Etc/GMT+5")).toBe(
      "Wed, Dec 30, 9:00 AM UTC−5 (6:00 AM for you)"
    )
    expect(at("09:00", "Asia/Seoul")).toBe(
      "Wed, Dec 30, 9:00 AM Seoul time (Dec 29, 4:00 PM for you)"
    )
  })
})

describe("appointmentLines", () => {
  it("says when, how and where, each only as it was given", () => {
    const at = { day: "2026-12-30", time: null, until: null, zone: null }
    expect(
      appointmentLines({
        at,
        mode: "in-person",
        join: null,
        place: "12 Main St, Floor 3",
      })
    ).toEqual(["Wed, Dec 30", "In person", "12 Main St, Floor 3"])
    expect(
      appointmentLines({ at: null, mode: null, join: null, place: null })
    ).toEqual([])
  })
})

describe("factsOf", () => {
  it("gives each fact of a request, and names what matters and isn't there", () => {
    expect(factsOf(of("M05"))).toEqual({
      facts: [
        { name: "Answer by", says: ["Wed, Dec 30, 5:00 PM Pacific"] },
        {
          name: "Times they offer",
          says: [
            "Wed, Dec 30, 10:30 AM Pacific",
            "Wed, Dec 30, 2:00 PM Pacific",
            "Thu, Dec 31, 9:00 AM Pacific",
          ],
        },
        { name: "How long", says: ["Up to 30 minutes"] },
        { name: "Where", says: ["Video call"] },
      ],
      unsaid: null,
    })
    const bare = {
      ...of("M05"),
      replyBy: null,
      happens: null,
      minutes: null,
      mode: null,
    }
    expect(factsOf(bare)).toEqual({
      facts: [],
      unsaid:
        "The email doesn’t say a day to answer by, times to choose from, how long it takes or how you’d meet.",
    })
    expect(
      factsOf({ ...of("M05"), mode: "in-person", place: null }).unsaid
    ).toBe("The email doesn’t say where.")
    expect(factsOf({ ...bare, kind: "offer" }).unsaid).toBe(
      "The email doesn’t say a day to answer by."
    )
    const test = {
      ...bare,
      kind: "assessment",
      minutes: 150,
      attempts: 1,
      ai: "not-allowed",
      place: "12 Main St",
      happens: {
        is: "set",
        at: { day: "2026-12-30", time: null, until: null, zone: null },
      },
    } as const
    expect(factsOf(test).facts.map((f) => [f.name, ...f.says])).toEqual([
      ["Set for", "Wed, Dec 30"],
      ["How long", "Up to 2 hours 30 minutes"],
      ["Where", "12 Main St"],
      ["Attempts", "Only one"],
      ["Help from AI", "Not allowed"],
    ])
    expect(
      factsOf({ ...test, minutes: null, attempts: null, ai: null }).unsaid
    ).toBe(
      "The email doesn’t say a day to answer by, what time it starts, how long it takes, how many attempts or whether AI help is allowed."
    )
  })
})

describe("JT7: no line says otherwise than the email", () => {
  it("names a day given with no time as that, over each kind and each way it may be given", () => {
    const day = { day: "2027-01-03", time: null, until: null, zone: null }
    const timed = {
      day: "2027-01-03",
      time: "17:00",
      until: null,
      zone: "America/Los_Angeles",
    }
    const offered = { is: "offered", times: [timed, day] } as const
    const HAPPENS: ReadonlyArray<Request["happens"]> = [
      null,
      { is: "set", at: day },
      { is: "set", at: timed },
      { is: "offered", times: [timed] },
      { ...offered, times: [...offered.times] },
    ]
    const KINDS = [
      "phone-screen",
      "interview",
      "assessment",
      "form",
      "offer",
      "reply",
    ] as const
    for (const kind of KINDS)
      for (const replyBy of [null, day, timed])
        for (const happens of HAPPENS) {
          const unsaid =
            factsOf({ ...of("M05"), kind, replyBy, happens }).unsaid ?? ""
          const meets = kind === "phone-screen" || kind === "interview"
          expect(unsaid.includes("a day to answer by")).toBe(replyBy === null)
          expect(unsaid.includes("a time to answer by")).toBe(replyBy === day)
          expect(unsaid.includes("times to choose from")).toBe(
            meets && happens === null
          )
          expect(unsaid.includes("what time it starts")).toBe(
            happens?.is === "set" && happens.at === day
          )
          expect(unsaid.includes("what time on each day they offer")).toBe(
            happens?.is === "offered" && happens.times.includes(day)
          )
        }
  })

  it("says a length as the most it takes, since a range keeps its longer end alone", () => {
    expect(factsOf(of("M12")).facts).toContainEqual({
      name: "How long",
      says: ["Up to 1 hour 30 minutes"],
    })
  })

  it("says a time to answer by is given though its zone isn't", () => {
    const replyBy = {
      day: "2027-01-03",
      time: "17:00",
      until: null,
      zone: null,
    }
    expect(factsOf({ ...of("M05"), replyBy }).unsaid).toBeNull()
  })

  it("says a reply is written only when no blank is left, and what is left to attach", () => {
    const through = (body: string): string =>
      BRIEF_WORDS.through({
        via: "reply",
        to: "a@b.example",
        subject: "Re: [REQ 12] A time",
        body,
      })
    const written =
      "It opens your mail app with the reply written and addressed. Check it, send it, then say here what you did."
    const started =
      "It opens your mail app with a reply started and addressed. Fill in each [bracket], send it, then say here what you did."
    expect(
      [
        "Thursday suits me.",
        "About [REQ-12]: Thursday suits me.",
        "My work: [my site](https://a.example).",
        "Thursday [choose one].",
        "Days: [choose one: yes / no].",
        "At [first time] or [second time].",
      ].map(through)
    ).toEqual([written, written, written, started, started, started])
    expect(through("My proposal is attached.")).toBe(
      written.replace("send it", "attach the file, send it")
    )
    expect(through("I attach my form, [add the date].")).toBe(
      started.replace("send it", "attach the file, send it")
    )
    expect(BRIEF_WORDS.through({ via: "link", url: "https://a.example" })).toBe(
      "It opens their page. Then say here what you did."
    )
    // As the fictional inbox writes them: each blank is seen.
    const replies = sampleRequests().flatMap(({ message, brief }) => {
      const { act } = stepOf(brief)
      return act?.via === "reply"
        ? [[message, BRIEF_WORDS.through(act).includes("[bracket]")]]
        : []
    })
    expect(replies).toEqual([
      ["M06", true],
      ["M09", true],
      ["M10", true],
      ["M12", false],
      ["two clauses, one asks", true],
      ["two asks", true],
    ])
  })
})

describe("appliedFacts", () => {
  it("says what was kept when I applied, and what wasn't", () => {
    expect(
      appliedFacts({
        on: "2026-12-06",
        board: "indeed",
        location: "Sacramento",
        pay: "$125–155k",
        saved: [],
      })
    ).toEqual({
      facts: [
        { name: "Applied", says: ["Sun, Dec 6"] },
        { name: "Through", says: ["Indeed"] },
        { name: "Location", says: ["Sacramento"] },
        { name: "Pay it named", says: ["$125–155k"] },
      ],
      unsaid: null,
    })
    expect(
      appliedFacts({
        on: null,
        board: null,
        location: null,
        pay: null,
        saved: [],
      })
    ).toEqual({
      facts: [],
      unsaid:
        "Not kept then: the day, where you applied, the location and the pay.",
    })
  })
})

it("says a look-up came after I applied only when it did", () => {
  const said = (applied: string | null): string =>
    ASK_WORDS.lookedUp("2026-12-29", applied)
  expect(said("2026-12-28")).toBe("Looked up Dec 29, after you applied.")
  expect(["2026-12-29", null].map(said)).toEqual([
    "Looked up Dec 29.",
    "Looked up Dec 29.",
  ])
})

it("says what they ask anew only of a call or an interview they asked for before (#4640)", () => {
  const { asks, step } = BRIEF_WORDS
  expect(asks("interview", { how: "moved" })).toBe(
    "They’ve changed the time of your interview."
  )
  expect(asks("phone-screen", { how: "moved" })).toBe(
    "They’ve changed the time of your call."
  )
  expect(asks("phone-screen", { how: "again" })).toBe(
    "They’ve written again about your call."
  )
  for (const instead of [null, { how: "other" }] as const)
    expect(asks("interview", instead)).toBe(step.interview.asks)
  expect(asks("assessment", { how: "moved" })).toBe(step.assessment.asks)
})

it("names no machinery", () => {
  const { tab, title } = ASK_WORDS
  const said = [
    ASK_WORDS.lookedUp("2026-12-29", "2026-12-01"),
    ASK_WORDS.writeTo("a@b.example"),
    ASK_WORDS.openOnBoard("indeed"),
    ASK_WORDS.onBoard("indeed"),
    ASK_WORDS.opened("2026-12-29"),
    ASK_WORDS.insteadOf(null),
    ...Object.values(tab),
    ...Object.values(title),
    ...Object.values(ASK_WORDS).flatMap((w) =>
      typeof w === "string" ? [w] : []
    ),
    ...requests.flatMap(([, r]) => {
      const { facts, unsaid } = factsOf(r)
      return [...facts.map((f) => f.name), unsaid ?? ""]
    }),
  ]
  expect(said.filter((text) => MACHINERY.test(text))).toEqual([])
})
