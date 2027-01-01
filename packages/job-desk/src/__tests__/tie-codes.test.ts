/** JG3 (`tie-codes.ts`): which emails get codes, and what makes two links one. */
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import type { MailEvent } from "@job-desk/mail"
import { parseMailEvent } from "@job-desk/mail"
import { putFindings } from "@job-desk/put"
import type { Seen } from "@job-desk/seen"
import type { TieFacts } from "@job-desk/tie-codes"
import { parseTieFacts, tiesOf } from "@job-desk/tie-codes"
import { JobTiesSchema } from "@job-desk/ties"
import { describe, expect, it } from "vitest"

const M = "18f0000000000005"
const SENT = "2027-01-05T03:00:00Z"
const DAY = "2027-01-04"
const hash = (value: string): string =>
  createHash("sha256").update(value).digest("hex")
const codeOf = (value: string): string => hash(value).slice(0, 16)

const fact = (over: Partial<TieFacts> = {}): TieFacts => ({
  id: M,
  thread: "18f0000000000001",
  from: "talent@quillon.example",
  role: null,
  meeting: [],
  scheduling: [],
  posting: [],
  ...over,
})
const event = (file: unknown): MailEvent => {
  const read = parseMailEvent(JSON.stringify(file))
  if (!read.ok) throw new Error(read.problem)
  return read.value
}
const waiting = (id = `mail-${M}`, company = "Quillon"): MailEvent =>
  event({
    schema: "some-ui.job-waiting/1",
    id,
    company,
    outcome: "interview",
    on: DAY,
    sent: SENT,
    note: "An interview asked for by email",
  })
const outcome = (is: string, note: string, id = `mail-${M}`): MailEvent =>
  event({
    schema: "some-ui.job-outcome/1",
    id,
    fingerprint: "quillon|data analyst|remote",
    outcome: is,
    on: DAY,
    sent: SENT,
    note,
  })
const sample = (name: string): MailEvent =>
  event(
    JSON.parse(
      readFileSync(new URL(`../sample.${name}.json`, import.meta.url), "utf8")
    )
  )
const ON = "**Codes that tie emails: on.**"
type Is = Seen["entries"][number]["is"]
const listed = (is: Is, at = "2027-01-05T04:00:00Z"): Seen => ({
  schema: "some-ui.routine-run/1",
  routine: "mailseen",
  startedAt: "2027-01-05T03:30:00Z",
  at,
  entries: [{ id: M, is, by: "opened" }],
})
const from = (
  facts: ReadonlyArray<TieFacts>,
  mail: ReadonlyArray<MailEvent>,
  lists: ReadonlyArray<Seen> = [listed("asks")],
  text = ON
): ReturnType<typeof tiesOf> => tiesOf({ text, facts, mail, lists, hash })
/** The codes of an email but its thread's, each with its kind. */
const made = (over: Partial<TieFacts>): ReadonlyArray<string> =>
  from([fact(over)], [waiting()]).flatMap(({ file }) =>
    file.ties.filter((t) => t.is !== "thread").map((t) => `${t.is} ${t.code}`)
  )
const ties = event({
  schema: "some-ui.job-ties/1",
  id: `ties-${M}`,
  on: DAY,
  sent: SENT,
  role: null,
  cleaned: 1,
  sender: null,
  ties: [],
})

describe("which emails get codes (JG3)", () => {
  it("is one with another file kept of it that tells of my application, in the form the mailbox takes", () => {
    const [one, ...rest] = from([fact({ role: "Data Analyst" })], [waiting()])
    expect(rest).toEqual([])
    expect(one?.name).toBe(`ties-${M}.json`)
    expect(JobTiesSchema.parse(one?.file)).toEqual({
      schema: "some-ui.job-ties/1",
      id: `ties-${M}`,
      on: DAY,
      sent: SENT,
      role: "Data Analyst",
      cleaned: 1,
      sender: { site: codeOf("quillon.example"), isLikeName: true },
      ties: [{ is: "thread", code: codeOf("18f0000000000001") }],
    })
  })

  const reply = outcome("reply", "A reply that waits on me")
  const rejected = outcome("rejected", "Turned down by email", `mail-${M}-a2`)
  const viewed = outcome("viewed", "Viewed by the employer", `mail-${M}-a2`)
  const other = waiting("mail-18f0000000000009")
  const suggested = { ...sample("suggestion"), id: `mail-${M}` }

  it.each<readonly [string, number, ReadonlyArray<MailEvent>]>([
    ["nothing", 0, []],
    ["another email's file", 0, [other]],
    ["a suggested job", 0, [suggested]],
    ["codes alone", 0, [ties]],
    ["a request", 1, [waiting()]],
    ["a request of my application", 1, [reply]],
    ["a second request", 1, [waiting(`mail-${M}-a2`)]],
    ["a rejection", 0, [{ ...rejected, id: `mail-${M}` }]],
    ["a request and a rejection", 0, [waiting(), rejected]],
    ["a request and that it was seen", 0, [waiting(), viewed]],
    ["a request and codes", 0, [waiting(), ties]],
    ["a request and a suggested job", 1, [waiting(), suggested]],
  ])("with %s kept: %i", (_, many, mail) => {
    expect(from([fact()], mail)).toHaveLength(many)
  })

  it("is none while the switch is off", () => {
    for (const text of ["", "**Codes that tie emails: off.**", `x ${ON}`])
      expect(from([fact()], [waiting()], undefined, text)).toEqual([])
  })

  it.each<readonly [number, ReadonlyArray<Is>]>([
    [1, ["asks"]],
    [1, ["nothing-to-do"]],
    [1, ["failed", "asks"]],
    [0, []],
    [0, ["failed"]],
    [0, ["unsure"]],
    [0, ["unrelated"]],
    [0, ["asks", "unsure"]],
  ])("is %i when its lists say %j, the newest last", (many, said) => {
    const lists = said.map((is, i) =>
      listed(is, `2027-01-05T0${String(4 + i)}:00:00Z`)
    )
    expect(from([fact()], [waiting()], lists)).toHaveLength(many)
  })

  it("is refused by check where nothing else of it is kept, and no other file is", () => {
    const put = (
      file: MailEvent,
      name: string,
      mail: ReadonlyArray<MailEvent>
    ): ReadonlyArray<string> =>
      putFindings(file, name, JSON.stringify(file), {
        kept: new Map(mail.map((e, i) => [String(i), JSON.stringify(e)])),
        beside: new Map(),
      })
    const name = `ties-${M}.json`
    for (const mail of [[], [ties, other], [waiting(), rejected]])
      expect(put(ties, name, mail)).toEqual([
        expect.stringContaining("only beside another file"),
      ])
    expect(put(ties, name, [waiting()])).toEqual([])
    expect(put(ties, "x.json", [waiting()])).toHaveLength(1)
    const waits = `waiting-mail-${M}.json`
    expect(put(waiting(), waits, [])).toEqual([])
    // And each file is still held to what its id has kept (C3113).
    const used = putFindings(waiting(), waits, JSON.stringify(waiting()), {
      kept: new Map([[waits, JSON.stringify(waiting(undefined, "Veldt"))]]),
      beside: new Map(),
    })
    expect(used).toEqual([expect.stringContaining("is used already")])
  })

  it("keeps the surest when there are more than a file holds", () => {
    const five = (of: string): ReadonlyArray<string> =>
      Array.from({ length: 6 }, (_, i) => `https://${of}${String(i)}`)
    const [one] = from(
      [
        fact({
          meeting: [...five("zoom.us/j/8123456789")],
          scheduling: [...five("calendly.com/quillon/")],
          posting: [...five("quillon.example/job/")],
        }),
      ],
      [waiting()]
    )
    const kinds = one?.file.ties.map((t) => t.is) ?? []
    expect(kinds).toEqual([
      ...Array.from({ length: 5 }, () => "meeting"),
      ...Array.from({ length: 5 }, () => "posting"),
      "thread",
      "link",
    ])
  })

  it("knows a booking's company by the request it is of", () => {
    const booking = event({
      schema: "some-ui.job-booking/1",
      id: `booking-${other.schema === "some-ui.job-waiting/1" ? other.id : ""}-${M}`,
      outcomeId: "mail-18f0000000000009",
      sent: SENT,
      says: "cancelled",
    })
    const [one] = from([fact()], [booking, other])
    expect(one?.file.sender?.isLikeName).toBe(true)
  })
})

describe("what makes two links one (JG3)", () => {
  const one = (
    kind: "meeting" | "scheduling" | "posting",
    links: ReadonlyArray<string>
  ): number => new Set(links.flatMap((link) => made({ [kind]: [link] }))).size

  it.each([
    [
      "meeting",
      [
        "https://us02web.zoom.us/j/81234567890?pwd=abc",
        "https://zoom.us/j/81234567890#success",
        "https://quillon.zoom.us/wc/join/81234567890",
        "https://www.google.com/url?q=https://zoom.us/j/81234567890&sa=D",
      ],
    ],
    [
      "meeting",
      [
        "https://teams.microsoft.com/l/meetup-join/19%3ameeting_AbC1%40thread.v2/0?context=%7b%7d",
        "https://teams.microsoft.com/l/meetup-join/19:meeting_AbC1@thread.v2/0",
      ],
    ],
    [
      "meeting",
      [
        "https://teams.microsoft.com/meet/2345678901234?p=abc",
        "https://teams.live.com/meet/2345678901234",
      ],
    ],
    [
      "meeting",
      [
        "https://meet.google.com/abc-defg-hij",
        "https://meet.google.com/ABC-DEFG-HIJ?authuser=0",
      ],
    ],
    [
      "meeting",
      [
        "https://quillon.webex.com/quillon/j.php?MTID=mABC1",
        "https://quillon.webex.com/quillon/j.php?MTID=mabc1&x=1",
      ],
    ],
    [
      "scheduling",
      [
        "https://calendly.com/Quillon/interview?month=2027-01&email=a%40b.example",
        "https://calendly.com/quillon/interview/",
      ],
    ],
    [
      "scheduling",
      [
        "https://app.cal.com/quillon/talk?date=2027-01-05",
        "https://cal.com/quillon/talk",
      ],
    ],
    [
      "posting",
      [
        "https://boards.greenhouse.io/Quillon/jobs/123456",
        "https://job-boards.greenhouse.io/quillon/jobs/123456?gh_src=x",
        "https://www.google.com/url?q=https://boards.greenhouse.io/quillon/jobs/123456",
      ],
    ],
    [
      "posting",
      [
        "https://www.linkedin.com/jobs/view/data-analyst-at-quillon-4012345678/?trk=a",
        "https://linkedin.com/jobs/view/4012345678",
        "https://www.linkedin.com/comm/jobs/view/4012345678/?trackingId=x",
        "https://www.linkedin.com/jobs/search/?currentJobId=4012345678",
      ],
    ],
    [
      "posting",
      [
        "https://www.indeed.com/viewjob?jk=ABC123&from=mail",
        "https://indeed.com/viewjob?vjk=abc123",
      ],
    ],
    [
      "posting",
      [
        "https://quillon.wd5.myworkdayjobs.com/en-US/careers/job/R-42",
        "https://quillon.wd5.myworkdayjobs.com/careers/job/R-42",
      ],
    ],
    [
      "posting",
      [
        "https://www.quillon.example/careers/42?utm_source=mail&a=1&b=2",
        "https://quillon.example/careers/42/?b=2&a=1&gclid=x&mc_cid=y&_hsenc=z&fbclid=1&trk=2&trackingId=3&gh_src=4",
      ],
    ],
  ] as const)("one %s, written each way", (kind, links) => {
    expect(one(kind, links)).toBe(1)
  })

  it.each([
    [
      "meeting",
      ["https://zoom.us/j/81234567890", "https://zoom.us/j/81234567891"],
    ],
    [
      "meeting",
      [
        "https://call.example/join?source=a",
        "https://call.example/join?source=b",
      ],
    ],
    [
      "meeting",
      ["https://call.example/app#/room/1", "https://call.example/app#/room/2"],
    ],
    [
      "scheduling",
      ["https://calendly.com/a/talk", "https://calendly.com/b/talk"],
    ],
    [
      "scheduling",
      ["https://quillon.cal.com/jane/talk", "https://marrow.cal.com/jane/talk"],
    ],
    [
      "scheduling",
      [
        "https://app.cal.com/router?form=a",
        "https://app.cal.com/router?form=b",
      ],
    ],
    [
      "posting",
      [
        "https://quillon.example/job?ref=1",
        "https://quillon.example/job?ref=2",
      ],
    ],
  ] as const)("two %ss told apart", (kind, links) => {
    expect(one(kind, links)).toBe(2)
  })

  it("takes a person's room, or a site it doesn't know, for no one meeting", () => {
    for (const link of [
      "https://zoom.us/my/jane",
      "https://zoom.us/j/1234567890",
      "https://support.zoom.us/hc/articles/201362233",
      "https://quillon.webex.com/meet/jane",
      "https://whereby.example/jane",
    ])
      expect(made({ meeting: [link] })).toEqual([
        expect.stringMatching(/^link /),
      ])
  })

  it("makes no code of a link that names nothing", () => {
    expect(
      made({
        meeting: [
          "https://meet.google.com/",
          "https://zoom.us/join",
          "https://aka.ms/JoinTeamsMeeting?omkt=en-US",
          "https://www.microsoft.com/en-us/microsoft-teams/join-a-meeting",
          "a room",
          "",
        ],
        scheduling: ["https://calendly.com/", "ftp://a.example/b"],
        posting: [
          "https://www.linkedin.com/jobs/",
          "https://www.indeed.com/",
          "https://quillon.example",
        ],
      })
    ).toEqual([])
  })

  it("gives a link twice one tie", () => {
    const link = "https://zoom.us/j/81234567890"
    expect(made({ meeting: [link, `${link}?pwd=x`] })).toHaveLength(1)
  })
})

describe("the sender's site", () => {
  const senderOf = (address: string, mail = [waiting()]): unknown =>
    from([fact({ from: address })], mail)[0]?.file.sender

  it("is the company's own, without what stands before its name", () => {
    const own = { site: codeOf("quillon.co.uk"), isLikeName: true }
    expect(senderOf("a@quillon.co.uk")).toEqual(own)
    expect(senderOf("no-reply@mail.Quillon.co.uk")).toEqual(own)
    expect(senderOf("jobs&careers@quillon.co.uk")).toEqual(own)
    expect(
      senderOf("a@quillon.co.uk", [waiting(undefined, "Marrow Lane")])
    ).toEqual({ ...own, isLikeName: false })
    // By my application's name, where the email's file has only that.
    expect(
      senderOf("a@quillon.co.uk", [
        outcome("reply", "A reply that waits on me"),
      ])
    ).toEqual(own)
    expect(senderOf("a@hr.kai.or.jp")).toMatchObject({
      site: codeOf("kai.or.jp"),
    })
  })

  it.each([
    "no-reply@us.greenhouse-mail.io",
    "quillon@myworkday.com",
    "jobs-noreply@linkedin.com",
    "someone@gmail.com",
    "someone@yahoo.co.uk",
    "someone@[192.0.2.1]",
    "someone@192.0.2.1",
    "someone@qui llon.example",
    "no address",
  ])("is none for %s", (address) => {
    expect(senderOf(address)).toBeNull()
  })
})

it("reads facts that are only odd, and none with words of the email", () => {
  const read = (over: object): unknown => {
    const facts = parseTieFacts(JSON.stringify({ ...fact(), ...over }))
    return facts.ok ? facts.value.role : "unread"
  }
  expect(read({ role: " Data Analyst " })).toBe("Data Analyst")
  expect(read({ role: "" })).toBeNull()
  expect(read({ role: "one\ntwo" })).toBeNull()
  expect(read({ text: "a line of the email" })).toBe("unread")
  expect(read({ id: "../x" })).toBe("unread")
})
