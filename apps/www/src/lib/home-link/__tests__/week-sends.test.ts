/**
 * Two phones paired to one home answer the same week (WJ1, #4049), for each
 * kind of week, over a home in memory that keeps one draft of it (`./week-home`).
 */
import type {
  HomeAnswer,
  HomeExchanged,
  KeyedStorage,
} from "@some-ui/core-utils"
import {
  canonicalJson,
  fingerprintOf,
  inMemoryStorage,
} from "@some-ui/core-utils"
import type { WeekSent } from "@some-ui/rust-rounds"
import {
  keptGoing,
  keptWeeks,
  QUILLMOSS_WEEK,
  weeksSent,
} from "@some-ui/rust-rounds"
import { SERVER_CONTRACT_EPOCH } from "@some-ui/server-routes"
import { describe, expect, it } from "vitest"

import { sendInterviews } from "@/lib/home-link/interview"
import {
  holdsWeekSend,
  sendRustKept,
  settleRustWeeks,
} from "@/lib/home-link/rust-kept"
import { readSent, rememberSent, SENT_KEY } from "@/lib/home-link/sent"
import { weeksLate } from "@/lib/home-link/week-late"
import { OFFERS_PER_RUN, OVER_EPOCH } from "@/lib/home-link/week-sends"
import { interviewGoing } from "@/lib/interview-week/home"
import type { InterviewSent } from "@/lib/interview-week/spec"
import { interviewSent } from "@/lib/interview-week/store"

import type { WeekHome } from "./week-home"
import { weekHome } from "./week-home"

const NOW = Date.parse("2026-11-19T00:00:00.000Z")

/** `10:05` on the week's Wednesday. */
const t = (clock: string): string => `2026-11-18T${clock}:00.000Z`

/** What a phone says: each item's take, by when it was recorded. */
type Says = Readonly<Record<string, string>>

type Kind = {
  readonly route: string
  /** Where the phone keeps the kind's sends. */
  readonly key: string
  /** Three items, the last of the kind's other shape (a point, a read). */
  readonly items: readonly [string, string, string]
  /** Send pressed at `at`, holding `says`, each take named by its phone. */
  readonly press: (
    storage: KeyedStorage,
    phone: string,
    at: string,
    says: Says
  ) => void
  readonly run: (home: WeekHome, on: KeyedStorage) => Promise<HomeExchanged>
  /** Each item's take in home's draft. */
  readonly onHome: (home: WeekHome) => Readonly<Record<string, string>>
  /** How many sends the phone keeps. */
  readonly kept: (storage: KeyedStorage) => number
  /** Each item's take in the last send the phone keeps. */
  readonly last: (storage: KeyedStorage) => Readonly<Record<string, string>>
}

const takeName = (phone: string, recorded: string): string =>
  `${phone}-${recorded}`

const taken = (
  phone: string,
  recorded: string
): { take: string; recordedAt: string } => ({
  take: takeName(phone, recorded),
  recordedAt: t(recorded),
})

const rustTakes = (sent: WeekSent | undefined): Record<string, string> =>
  Object.fromEntries(
    (sent?.answers ?? []).map((answer): [string, string] => [
      answer.point === undefined
        ? answer.ticket
        : `${answer.ticket}:${answer.point}`,
      answer.take,
    ])
  )

const interviewTakes = (
  sent: InterviewSent | undefined
): Record<string, string> =>
  Object.fromEntries([
    ...(sent?.answers ?? []).map(({ question, take }): [string, string] => [
      question,
      take,
    ]),
    ...(sent?.reads ?? []).map(({ card, take }): [string, string] => [
      `read:${card}`,
      take,
    ]),
  ])

type Decided = NonNullable<WeekSent["verdicts"]>[number]["decision"]
type PickedOption = Extract<Decided, { kind: "option" }>

/** Home's draft of the week of Rust Rounds. */
const draftOf = (home: WeekHome): WeekSent => {
  const draft: WeekSent = JSON.parse(home.drafts.get(RUST.route) ?? "{}")
  return draft
}

/** Home's draft of the interview week. */
const interviewDraftOf = (home: WeekHome): InterviewSent => {
  const draft: InterviewSent = JSON.parse(
    home.drafts.get(INTERVIEW.route) ?? "{}"
  )
  return draft
}

const RUST: Kind = {
  route: "/rust-weeks/2026-w47",
  key: "some-ui:rust-rounds.week-sent",
  items: ["QM-311", "QM-312", "QM-313:2"],
  press: (storage, phone, at, says) => {
    const answers = Object.entries(says).map(([item, recorded]) => {
      const [ticket = "", ...points] = item.split(":")
      return {
        ticket,
        ...(points.length === 0 ? {} : { point: Number(points[0]) }),
        ...taken(phone, recorded),
      }
    })
    const said = new Set(answers.map(({ ticket }) => ticket))
    weeksSent(storage).keep((all) => [
      ...all,
      {
        week: "2026-w47",
        at: t(at),
        answers,
        passed: ["QM-311", "QM-312", "QM-313"].filter((id) => !said.has(id)),
      },
    ])
  },
  run: (home, on) =>
    sendRustKept(home.send, keptGoing(on, NOW, true), on, "p1", !home.older),
  onHome: (home) => rustTakes(draftOf(home)),
  kept: (storage) => weeksSent(storage).list()?.length ?? 0,
  last: (storage) => rustTakes(weeksSent(storage).list()?.at(-1)),
}

const INTERVIEW: Kind = {
  route: "/interview-weeks/2026-w47",
  key: "some-ui:interview-week.sent",
  items: ["conflict", "why-now", "read:epic-2931"],
  press: (storage, phone, at, says) => {
    const entries = Object.entries(says)
    interviewSent(storage).keep((all) => [
      ...all,
      {
        week: "2026-w47",
        at: t(at),
        answers: entries.flatMap(([item, recorded]) =>
          item.startsWith("read:")
            ? []
            : [{ question: item, ...taken(phone, recorded) }]
        ),
        reads: entries.flatMap(([item, recorded]) =>
          item.startsWith("read:")
            ? [{ card: item.slice(5), ...taken(phone, recorded) }]
            : []
        ),
        passed: ["conflict", "why-now"].filter((id) => !(id in says)),
        passedReads: ["epic-2931", "rs1"].filter(
          (id) => !(`read:${id}` in says)
        ),
      },
    ])
  },
  run: (home, on) =>
    sendInterviews(home.send, interviewGoing(on, NOW), on, "p1", !home.older),
  onHome: (home) => interviewTakes(interviewDraftOf(home)),
  kept: (storage) => interviewSent(storage).list()?.length ?? 0,
  last: (storage) => interviewTakes(interviewSent(storage).list()?.at(-1)),
}

const puts = (home: WeekHome): number =>
  home.calls.filter((call) => call.startsWith("PUT")).length

/** A home in memory; `older`, one from before a send names its draft. */
const homeOf = (older: boolean): WeekHome => {
  const home = weekHome()
  home.older = older
  return home
}

// "Home serves this build" says it reads `over` only from there on.
it("WJ1: this build asks for a home that reads which draft a send names", () => {
  expect(SERVER_CONTRACT_EPOCH).toBeGreaterThanOrEqual(OVER_EPOCH)
})

describe.each([
  ["Rust Rounds", RUST, false],
  ["the interview", INTERVIEW, false],
  ["Rust Rounds, to an older home", RUST, true],
  ["the interview, to an older home", INTERVIEW, true],
])("WJ1: a week of %s answered on two phones", (_name, kind, older) => {
  const [one, two, three] = kind.items

  // Each phone answers its own item and both answer `two`; whichever's take
  // of `two` is newer stands, whoever sends first and whoever's clock leads.
  it.each([
    ["a", "10:05", "10:07"],
    ["a", "10:07", "10:05"],
    ["a", "10:05", "10:05"],
    ["b", "10:05", "10:07"],
    ["b", "10:07", "10:05"],
  ])(
    "keeps every answer when %s sends first, a at %s and b at %s",
    async (first, atA, atB) => {
      const home = homeOf(older)
      const phones = { a: inMemoryStorage(), b: inMemoryStorage() }
      kind.press(phones.a, "a", atA, { [one]: "09:00", [two]: "09:30" })
      kind.press(phones.b, "b", atB, { [two]: "09:40", [three]: "09:10" })
      const order = first === "a" ? [phones.a, phones.b] : [phones.b, phones.a]
      for (const phone of order) {
        expect(await kind.run(home, phone)).toEqual({ kind: "synced" })
      }
      const all = {
        [one]: "a-09:00",
        [two]: "b-09:40",
        [three]: "b-09:10",
      }
      expect(kind.onHome(home)).toEqual(all)

      // Run in turn with nothing new to say, they settle: each reads what
      // the other sent once, then nothing is sent, home's draft never
      // changes, both keep the whole week, and neither list grows further.
      const { writes } = home
      await kind.run(home, phones.a)
      await kind.run(home, phones.b)
      const sent = puts(home)
      expect(home.writes).toBe(writes)
      for (let i = 0; i < 4; i += 1) {
        await kind.run(home, phones.a)
        await kind.run(home, phones.b)
      }
      expect(puts(home)).toBe(sent)
      expect(kind.onHome(home)).toEqual(all)
      expect(kind.last(phones.a)).toEqual(all)
      expect(kind.last(phones.b)).toEqual(all)
      expect(kind.kept(phones.a)).toBeLessThanOrEqual(2)
      expect(kind.kept(phones.b)).toBeLessThanOrEqual(2)
    }
  )

  it("keeps what stands on home when two phones send at one moment", async () => {
    const home = homeOf(older)
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:30" })
    kind.press(b, "b", "10:05", { [one]: "09:00" })
    for (const phone of [a, b]) await kind.run(home, phone)
    expect(kind.last(b)).toEqual({ [one]: "a-09:30" })
    const calls = puts(home)
    for (const phone of [a, b, a, b]) await kind.run(home, phone)
    expect(puts(home)).toBe(calls)
    expect(home.writes).toBe(1)
    expect(kind.kept(b)).toBe(2)
  })

  it("keeps home's take of two made at one moment, and settles", async () => {
    const home = homeOf(older)
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    kind.press(b, "b", "10:07", { [one]: "09:00" })
    for (const phone of [a, b, a, b]) await kind.run(home, phone)
    expect(kind.onHome(home)).toEqual({ [one]: "a-09:00" })
    expect(home.writes).toBe(1)
  })

  // Both phones read an empty draft; a's send lands first.
  it("has every answer in the end though a send lands between its read and its own", async () => {
    const home = homeOf(older)
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    kind.press(b, "b", "10:07", { [two]: "09:10" })
    let landed: Promise<unknown> = Promise.resolve()
    home.onRead = (): void => {
      landed = kind.run(home, a)
    }
    await kind.run(home, b)
    await landed
    const all = { [one]: "a-09:00", [two]: "b-09:10" }
    // An older home's draft lacks a's until a runs again.
    expect(kind.onHome(home)).toEqual(older ? { [two]: "b-09:10" } : all)
    for (const phone of [a, b, a, b]) await kind.run(home, phone)
    expect(kind.onHome(home)).toEqual(all)
  })

  it("carries a later Send here though the other phone's clock is ahead", async () => {
    const home = homeOf(older)
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    kind.press(b, "b", "10:14", { [two]: "09:10" })
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    await kind.run(home, b)
    await kind.run(home, a)
    kind.press(a, "a", "10:10", { [one]: "09:00", [three]: "10:09" })
    await kind.run(home, a)
    expect(kind.onHome(home)).toEqual({
      [one]: "a-09:00",
      [two]: "b-09:10",
      [three]: "a-10:09",
    })
  })

  it.each([
    ["can't be read", { status: 200, body: '{"sent":7}' }],
    ["is refused", { status: 500, body: "{}" }],
  ])("sends nothing over a record that %s, and goes again", async (_, said) => {
    const home = homeOf(older)
    const a = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    home.answer = (method): typeof said | null =>
      method === "GET" ? said : null
    expect(await kind.run(home, a)).toEqual({ kind: "failed", why: "refused" })
    expect(puts(home)).toBe(0)
    home.answer = null
    expect(await kind.run(home, a)).toEqual({ kind: "synced" })
    expect(kind.onHome(home)).toEqual({ [one]: "a-09:00" })
  })
})

describe.each([
  ["Rust Rounds", RUST, false],
  ["the interview", INTERVIEW, false],
  ["Rust Rounds, to an older home", RUST, true],
  ["the interview, to an older home", INTERVIEW, true],
])("WJ1: a phone that remembers or keeps less, %s", (_name, kind, older) => {
  const [one, two] = kind.items

  /** Two phones' answers on home, each phone having run once. */
  const joined = async (): Promise<{
    home: WeekHome
    a: KeyedStorage
    b: KeyedStorage
  }> => {
    const home = homeOf(older)
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    kind.press(b, "b", "10:07", { [two]: "09:10" })
    await kind.run(home, a)
    await kind.run(home, b)
    return { home, a, b }
  }
  const all = { [one]: "a-09:00", [two]: "b-09:10" }

  it("changes nothing on home when what it remembers of home is lost each run", async () => {
    const { home, a, b } = await joined()
    await kind.run(home, a)
    const draft = home.drafts.get(kind.route)
    for (let i = 0; i < 3; i += 1) {
      for (const phone of [a, b]) {
        phone.removeItem(SENT_KEY)
        expect(await kind.run(home, phone)).toEqual({ kind: "synced" })
      }
    }
    expect(home.drafts.get(kind.route)).toBe(draft)
    expect(kind.kept(a)).toBe(2)
    expect(kind.kept(b)).toBe(2)
  })

  it("changes nothing on home when it can't keep what stands there", async () => {
    const { home, a, b } = await joined()
    const full: KeyedStorage = {
      getItem: (of) => a.getItem(of),
      removeItem: (of) => a.removeItem(of),
      setItem: (of, value) => {
        if (of === kind.key)
          throw new DOMException("full", "QuotaExceededError")
        a.setItem(of, value)
      },
    }
    for (const phone of [full, b, full, b]) {
      expect(await kind.run(home, phone)).toEqual({ kind: "synced" })
    }
    expect(kind.onHome(home)).toEqual(all)
    expect(kind.last(a)).toEqual({ [one]: "a-09:00" })
  })

  it.each([
    ["no draft", false],
    ["an earlier one", true],
  ])(
    "goes to a home with %s though it names a take later than itself",
    async (_, earlier) => {
      const home = homeOf(older)
      if (earlier) {
        const b = inMemoryStorage()
        kind.press(b, "b", "09:30", { [two]: "08:00" })
        await kind.run(home, b)
        home.writes = 0
      }
      const a = inMemoryStorage()
      // As said on a phone whose clock is ahead, and carried here by a join.
      kind.press(a, "b", "10:05", { [one]: "11:00", [two]: "09:00" })
      expect(await kind.run(home, a)).toEqual({ kind: "synced" })
      expect(kind.onHome(home)).toEqual({ [one]: "b-11:00", [two]: "b-09:00" })
      await kind.run(home, a)
      expect(home.writes).toBe(1)
    }
  )

  it("sends nothing when home doesn't answer its read, or has closed the week", async () => {
    const home = homeOf(older)
    const a = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    home.answer = (): HomeAnswer => ({ status: 429, body: "{}" })
    await expect(kind.run(home, a)).rejects.toThrow("did not answer")
    home.answer = null
    home.closed = true
    await kind.run(home, a)
    expect(puts(home)).toBe(0)
  })
})

describe.each([
  ["Rust Rounds", RUST],
  ["the interview", INTERVIEW],
])("WJ1: a send of %s over a draft that keeps moving", (_name, kind) => {
  const [one, two, three] = kind.items

  /** Before each `PUT` of the run, another phone's send lands, `times` times, each with a newer take of `three`. */
  const moving = (home: WeekHome, times: number): void => {
    let landed = 0
    const land = (): void => {
      if (landed === times) return
      landed += 1
      const at = new Date(Date.parse(t("10:10")) + landed).toISOString()
      const other = inMemoryStorage()
      kind.press(other, "b", "10:10", {
        [two]: "09:10",
        [three]: `09:2${landed}`,
      })
      const [sent] = JSON.parse(other.getItem(kind.key) ?? "[]")
      home.drafts.set(kind.route, canonicalJson({ ...sent, at }))
    }
    home.onPut = land
  }

  it("joins again over each one, within a run", async () => {
    const home = weekHome()
    const a = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    moving(home, OFFERS_PER_RUN - 1)
    expect(await kind.run(home, a)).toEqual({ kind: "synced" })
    expect(kind.onHome(home)).toEqual({
      [one]: "a-09:00",
      [two]: "b-09:10",
      [three]: `b-09:2${OFFERS_PER_RUN - 1}`,
    })
    expect(puts(home)).toBe(OFFERS_PER_RUN)
  })

  it("stops at the limit having written nothing, and goes at the next run", async () => {
    const home = weekHome()
    const a = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    moving(home, OFFERS_PER_RUN)
    expect(await kind.run(home, a)).toEqual({ kind: "failed", why: "refused" })
    expect(puts(home)).toBe(OFFERS_PER_RUN)
    expect(home.writes).toBe(0)
    const theirs = { [two]: "b-09:10", [three]: `b-09:2${OFFERS_PER_RUN}` }
    expect(kind.onHome(home)).toEqual(theirs)
    expect(kind.last(a)).toEqual({ [one]: "a-09:00" })
    home.onPut = null
    expect(await kind.run(home, a)).toEqual({ kind: "synced" })
    expect(kind.onHome(home)).toEqual({ [one]: "a-09:00", ...theirs })
  })

  it.each([
    ["can't be read", '{"sent":7}'],
    ["isn't there", "{}"],
  ])("sends nothing over a draft that %s", async (_, body) => {
    const home = weekHome()
    const a = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    home.answer = (method): HomeAnswer | null =>
      method === "PUT" ? { status: 412, body } : null
    expect(await kind.run(home, a)).toEqual({ kind: "failed", why: "refused" })
    expect(puts(home)).toBe(1)
  })

  it("goes over none again when home then holds none", async () => {
    const home = weekHome()
    const a = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    let refused = false
    home.answer = (method): HomeAnswer | null => {
      if (method !== "PUT" || refused) return null
      refused = true
      return { status: 412, body: '{"sent":null}' }
    }
    expect(await kind.run(home, a)).toEqual({ kind: "synced" })
    expect(kind.onHome(home)).toEqual({ [one]: "a-09:00" })
    const sent = home.calls.filter((call) => call.startsWith("PUT"))
    const offer = `PUT ${kind.route}/sent?over=none`
    expect(sent).toEqual([offer, offer])
  })

  it("keeps both phones' answers at a home put back to before it read `over`", async () => {
    const home = weekHome()
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    kind.press(b, "b", "10:07", { [two]: "09:10" })
    await kind.run(home, a)
    // The phone goes on naming drafts; home no longer reads them.
    const { send } = home
    home.send = (method, path, body): Promise<HomeAnswer> =>
      send(method, path.replace(/\?.*$/, ""), body)
    await kind.run(home, b)
    const all = { [one]: "a-09:00", [two]: "b-09:10" }
    expect(kind.onHome(home)).toEqual(all)
    // Nor do the two then trade it.
    const { writes } = home
    for (const phone of [a, b, a, b, a]) await kind.run(home, phone)
    expect(home.writes).toBe(writes)
    expect(kind.onHome(home)).toEqual(all)
  })
})

describe("WJ1: a week of Rust Rounds' own fields", () => {
  // A home that reads `over` is never offered the phone's own send alone.
  it("joins over the record when an older home refuses the phone's own send", async () => {
    const home = homeOf(true)
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    RUST.press(a, "a", "10:05", { "QM-311": "09:00" })
    RUST.press(b, "b", "10:07", { "QM-312": "09:10" })
    await RUST.run(home, b)
    let refusals = 0
    home.answer = (method): HomeAnswer | null => {
      if (method !== "PUT" || refusals > 0) return null
      refusals += 1
      return { status: 422, body: "{}" }
    }
    expect(await RUST.run(home, a)).toEqual({ kind: "synced" })
    expect(refusals).toBe(1)
    expect(RUST.onHome(home)).toEqual({
      "QM-311": "a-09:00",
      "QM-312": "b-09:10",
    })
  })

  // Home's record names only the newest opening take of each question.
  it.each([
    ["never leaves", "home's draft", false],
    ["comes back to", "an older home's draft", true],
  ])("an older opening take %s %s", async (_verb, _where, older) => {
    const home = homeOf(older)
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    const opened = (
      phone: string,
      ...at: ReadonlyArray<string>
    ): NonNullable<WeekSent["opening"]> =>
      at.map((clock) => ({
        n: 1,
        ...taken(phone, clock),
        version: 2,
        ms: 1_000,
      }))
    RUST.press(a, "a", "10:05", { "QM-311": "09:00" })
    RUST.press(b, "b", "10:07", { "QM-312": "09:10" })
    const withOpening = (
      storage: KeyedStorage,
      opening: NonNullable<WeekSent["opening"]>
    ): void => {
      const [sent] = weeksSent(storage).list() ?? []
      storage.setItem(RUST.key, JSON.stringify([{ ...sent, opening }]))
    }
    withOpening(a, opened("a", "08:00", "08:10"))
    withOpening(b, opened("b", "08:05", "08:20"))
    const all = ["a-08:00", "b-08:05", "a-08:10", "b-08:20"]
    const opening = (): ReadonlyArray<string> | undefined =>
      draftOf(home).opening?.map(({ take }) => take)
    await RUST.run(home, a)
    await RUST.run(home, b)
    expect(opening()).toEqual(
      older ? all.filter((take) => take !== "a-08:00") : all
    )
    for (const phone of [a, b]) await RUST.run(home, phone)
    const settled = home.drafts.get(RUST.route)
    expect(opening()).toEqual(all)
    for (const phone of [a, b, a]) await RUST.run(home, phone)
    expect(home.drafts.get(RUST.route)).toBe(settled)
  })

  it("settles at a home put back to an older version whose record leaves a take out", async () => {
    const home = weekHome()
    const opened = (
      clock: string
    ): NonNullable<WeekSent["opening"]>[number] => ({
      n: 1,
      ...taken("a", clock),
      version: 2,
      ms: 1_000,
    })
    const a = inMemoryStorage()
    RUST.press(a, "a", "10:05", { "QM-311": "09:00" })
    const [sent] = weeksSent(a).list() ?? []
    a.setItem(
      RUST.key,
      JSON.stringify([{ ...sent, opening: [opened("08:00"), opened("08:10")] }])
    )
    await RUST.run(home, a)
    const { send } = home
    home.send = (method, path, body): Promise<HomeAnswer> =>
      send(method, path.replace(/\?.*$/, ""), body)
    const b = inMemoryStorage()
    RUST.press(b, "a", "10:04", { "QM-311": "09:00" })
    expect(await RUST.run(home, b)).toEqual({ kind: "synced" })
    expect(home.writes).toBe(1)
    const sends = puts(home)
    await RUST.run(home, b)
    expect(puts(home)).toBe(sends)
  })

  it("keeps a decision though another send lands between a phone's read and its own", async () => {
    const home = weekHome()
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    const ref = "2026-w47:QM-311:1:verdict"
    const decided = (
      storage: KeyedStorage,
      phone: string,
      at: string,
      decision: Decided
    ): void => {
      RUST.press(storage, phone, at, { "QM-311": "09:00" })
      const [sent] = weeksSent(storage).list() ?? []
      storage.setItem(
        RUST.key,
        JSON.stringify([{ ...sent, verdicts: [{ ref, decision }] }])
      )
    }
    decided(a, "a", "10:05", { kind: "own" })
    decided(b, "b", "10:07", { kind: "option", option: "B" })
    let landed: Promise<unknown> = Promise.resolve()
    home.onRead = (): void => {
      landed = RUST.run(home, a)
    }
    await RUST.run(home, b)
    await landed
    for (const phone of [a, b, a, b]) await RUST.run(home, phone)
    expect(draftOf(home).verdicts).toEqual([{ ref, decision: { kind: "own" } }])
  })

  it("never trades a fork's decision between two phones: the pick made last stands", async () => {
    const home = weekHome()
    const phones = { a: inMemoryStorage(), b: inMemoryStorage() }
    const ref = "2026-w47:QM-311:1:verdict"
    const repick = (on: "a" | "b", at: string, option: string): void => {
      const storage = phones[on]
      const key = "some-ui:rust-rounds.week-picks"
      const before: Array<unknown> = JSON.parse(storage.getItem(key) ?? "[]")
      const pick: PickedOption = { kind: "option", option }
      const made = { week: "2026-w47", ticket: "QM-311", fork: 1, pick }
      storage.setItem(key, JSON.stringify([...before, { ...made, at: t(at) }]))
    }
    const decide = (on: "a" | "b", at: string, option: string): void => {
      repick(on, at, option)
      const storage = phones[on]
      const pick: PickedOption = { kind: "option", option }
      weeksSent(storage).keep((all) => [
        ...all,
        {
          week: "2026-w47",
          at: t(at),
          answers: [{ ticket: "QM-311", ...taken("a", "09:00") }],
          passed: ["QM-312", "QM-313"],
          verdicts: [{ ref, decision: pick }],
        },
      ])
    }
    const stands = async (): Promise<unknown> => {
      for (let i = 0; i < 3; i += 1) {
        await RUST.run(home, phones.a)
        await RUST.run(home, phones.b)
      }
      const sent = puts(home)
      await RUST.run(home, phones.a)
      await RUST.run(home, phones.b)
      expect(puts(home)).toBe(sent)
      const draft = draftOf(home)
      return draft.verdicts?.[0]?.decision
    }
    decide("a", "10:00", "A")
    expect(await stands()).toEqual({ kind: "option", option: "A" })
    decide("b", "10:10", "B")
    expect(await stands()).toEqual({ kind: "option", option: "B" })
    decide("a", "10:20", "A")
    expect(await stands()).toEqual({ kind: "option", option: "A" })
    decide("b", "10:30", "C")
    decide("a", "10:29", "D")
    expect(await stands()).toEqual({ kind: "option", option: "C" })

    // Each owner taps another option and back, and presses nothing: no send
    // carries it, so nothing is traded.
    repick("a", "11:00", "D")
    repick("b", "11:01", "C")
    const { writes } = home
    expect(await stands()).toEqual({ kind: "option", option: "C" })
    expect(home.writes).toBe(writes)
  })

  it("keeps the later decision when the week gains a ticket after a phone's own send", async () => {
    const home = weekHome()
    const phones = { a: inMemoryStorage(), b: inMemoryStorage() }
    const decide = async (
      on: "a" | "b",
      at: string,
      option: string
    ): Promise<void> => {
      const pick: PickedOption = { kind: "option", option }
      const made = { week: "2026-w47", ticket: "QM-311", fork: 1, pick }
      const key = "some-ui:rust-rounds.week-picks"
      const before: Array<unknown> = JSON.parse(phones[on].getItem(key) ?? "[]")
      phones[on].setItem(
        key,
        JSON.stringify([...before, { ...made, at: t(at) }])
      )
      weeksSent(phones[on]).keep((all) => [
        ...all,
        {
          week: "2026-w47",
          at: t(at),
          answers: [{ ticket: "QM-311", ...taken("a", "09:00") }],
          passed: home.tickets.filter((ticket) => ticket !== "QM-311"),
          verdicts: [{ ref: "2026-w47:QM-311:1:verdict", decision: pick }],
        },
      ])
      await RUST.run(home, phones[on])
    }
    await decide("a", "10:00", "B")
    await decide("a", "10:10", "A")
    home.tickets = [...home.tickets, "QM-314"]
    await decide("b", "10:30", "B")
    for (const phone of [phones.a, phones.b, phones.a]) {
      await RUST.run(home, phone)
    }
    expect(draftOf(home).verdicts?.[0]?.decision).toEqual({
      kind: "option",
      option: "B",
    })
  })

  // The take beside it came from a phone whose clock was ahead, so the send
  // goes under a later moment than it was made at.
  it.each([
    ["a home", false],
    ["an older home", true],
  ])(
    "keeps a newer decision sent with a take ahead of it, to %s",
    async (_, older) => {
      const home = homeOf(older)
      const a = inMemoryStorage()
      const ref = "2026-w47:QM-311:1:verdict"
      const pick = (option: string): PickedOption => ({
        kind: "option",
        option,
      })
      const sent = (
        at: string,
        recorded: string,
        option: string
      ): WeekSent => ({
        week: "2026-w47",
        at: t(at),
        answers: [{ ticket: "QM-311", ...taken("b", recorded) }],
        passed: ["QM-312", "QM-313"],
        verdicts: [{ ref, decision: pick(option) }],
      })
      home.drafts.set(RUST.route, canonicalJson(sent("10:20", "10:17", "B")))
      weeksSent(a).keep(() => [
        sent("10:10", "09:00", "B"),
        sent("10:14", "10:17", "A"),
      ])
      a.setItem(
        "some-ui:rust-rounds.week-picks",
        JSON.stringify([
          {
            week: "2026-w47",
            ticket: "QM-311",
            fork: 1,
            pick: pick("A"),
            at: t("10:12"),
          },
        ])
      )
      expect(await RUST.run(home, a)).toEqual({ kind: "synced" })
      expect(draftOf(home).verdicts).toEqual([{ ref, decision: pick("A") }])
    }
  )

  it("never trades a decision each phone sent before, picked again since", async () => {
    const home = weekHome()
    const phones = { a: inMemoryStorage(), b: inMemoryStorage() }
    for (const [on, at, option] of [
      ["a", "10:00", "A"],
      ["b", "10:01", "B"],
    ] as const) {
      const decision: PickedOption = { kind: "option", option }
      RUST.press(phones[on], on, at, { "QM-311": "09:00" })
      const [sent] = weeksSent(phones[on]).list() ?? []
      const ref = "2026-w47:QM-311:1:verdict"
      phones[on].setItem(
        RUST.key,
        JSON.stringify([{ ...sent, verdicts: [{ ref, decision }] }])
      )
      phones[on].setItem(
        "some-ui:rust-rounds.week-picks",
        JSON.stringify(
          ["09:00", "12:00"].map((clock) => ({
            week: "2026-w47",
            ticket: "QM-311",
            fork: 1,
            pick: decision,
            at: t(clock),
          }))
        )
      )
    }
    for (let i = 0; i < 5; i += 1) {
      await RUST.run(home, phones.a)
      await RUST.run(home, phones.b)
    }
    expect(home.writes).toBeLessThanOrEqual(2)
    expect(RUST.kept(phones.a)).toBeLessThanOrEqual(2)
    expect(RUST.kept(phones.b)).toBeLessThanOrEqual(2)
  })

  it.each([
    ["another phone's draft", true],
    ["none", false],
  ])(
    "takes home a send made before the week gained a ticket, over %s",
    async (_, theirs) => {
      const home = weekHome()
      const a = inMemoryStorage()
      const b = inMemoryStorage()
      RUST.press(a, "a", "10:00", { "QM-311": "09:00" })
      home.tickets = [...home.tickets, "QM-314"]
      if (theirs) {
        weeksSent(b).keep(() => [
          {
            week: "2026-w47",
            at: t("10:30"),
            answers: [{ ticket: "QM-314", ...taken("b", "10:20") }],
            passed: ["QM-311", "QM-312", "QM-313"],
          },
        ])
        await RUST.run(home, b)
      }
      expect(await RUST.run(home, a)).toEqual({ kind: "synced" })
      expect(RUST.onHome(home)).toEqual({
        "QM-311": "a-09:00",
        ...(theirs ? { "QM-314": "b-10:20" } : {}),
      })
      const { writes } = home
      for (const phone of [b, a, b, a]) await RUST.run(home, phone)
      expect(home.writes).toBe(writes)
    }
  )

  it("keeps both phones' decisions, hand-offs and opening takes, and settles", async () => {
    const home = weekHome()
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    const base = (phone: string, at: string): WeekSent => ({
      week: "2026-w47",
      at: t(at),
      answers: [{ ticket: "QM-311", ...taken(phone, "09:00") }],
      passed: ["QM-312", "QM-313"],
    })
    const own: Decided = { kind: "own" }
    const byDefault: Decided = { kind: "recommended-by-default" }
    const ref = (fork: number): string => `2026-w47:QM-311:${fork}:verdict`
    const opened = (
      take: string,
      at: string
    ): NonNullable<WeekSent["opening"]>[number] => ({
      n: 1,
      take,
      recordedAt: t(at),
      version: 2,
      ms: 1_000,
    })
    weeksSent(a).keep(() => [
      {
        ...base("a", "10:05"),
        verdicts: [
          { ref: ref(1), decision: own },
          { ref: ref(2), decision: byDefault },
        ],
        opening: [opened("a-open", "08:00")],
        handOffs: [{ ticket: "QM-311", purpose: "partner", at: t("08:10") }],
      },
    ])
    weeksSent(b).keep(() => [
      {
        ...base("b", "10:07"),
        verdicts: [
          { ref: ref(1), decision: byDefault },
          { ref: ref(2), decision: own },
        ],
        opening: [opened("b-open", "08:05")],
        handOffs: [{ ticket: "QM-312", purpose: "partner", at: t("08:20") }],
      },
    ])
    for (const phone of [a, b, a, b, a]) await RUST.run(home, phone)
    const stands = draftOf(home)
    expect(stands.verdicts).toEqual([
      { ref: ref(1), decision: own },
      { ref: ref(2), decision: own },
    ])
    expect(stands.handOffs?.map(({ ticket }) => ticket)).toEqual([
      "QM-311",
      "QM-312",
    ])
    expect(stands.opening?.map(({ take }) => take)).toEqual([
      "a-open",
      "b-open",
    ])
    expect(home.writes).toBe(2)
    const memory = readSent(a, "p1")
    const kept = weeksSent(a).list() ?? []
    expect(kept.map((sent) => holdsWeekSend(memory, sent))).toEqual([
      true,
      true,
    ])
  })
})

/** The next week's Monday. */
const AFTER = Date.parse("2026-11-24T00:00:00.000Z")

/** The phone holds the file of each of `weeks` of Rust Rounds, closed by then. */
const holds = (on: KeyedStorage, ...weeks: ReadonlyArray<string>): void => {
  const store = keptWeeks(on)
  const held = store.hold({
    ...store.held(),
    weeks: weeks.map((id) => ({
      week: { ...QUILLMOSS_WEEK, id },
      sha256: "a".repeat(64),
      runs: {},
      ended: [],
    })),
  })
  expect(held).toBe(true)
}

describe.each([
  ["Rust Rounds", RUST, "rustWeeks"],
  ["the interview", INTERVIEW, "interviewWeeks"],
] as const)("WL1: a closed week of %s", (_name, kind, of) => {
  const [one, two] = kind.items
  /** The lane's run with the week closed, this phone no longer sending it. */
  const settle = (
    home: WeekHome,
    on: KeyedStorage,
    pairing = "p1"
  ): Promise<HomeExchanged> => {
    if (of === "interviewWeeks")
      return sendInterviews(home.send, [], on, pairing, true)
    holds(on, "2026-w47")
    return settleRustWeeks(home.send, on, pairing, AFTER)
  }
  const late = (on: KeyedStorage, id = "p1"): number =>
    weeksLate(of, on, { kind: "paired", id }).length
  const words = (on: KeyedStorage): ReadonlyArray<string> =>
    Object.values(readSent(on, "p1")[of]).map((word) => word.split(" ")[0])

  it("is late where home has no send of it, whether refused or never sent, and is asked once", async () => {
    for (const refused of [true, false]) {
      const home = homeOf(false)
      const a = inMemoryStorage()
      kind.press(a, "a", "10:05", { [one]: "09:00" })
      if (refused) {
        home.answer = (method): HomeAnswer | null =>
          method === "PUT" ? { status: 422, body: "{}" } : null
        await kind.run(home, a)
        home.answer = null
        expect(late(a)).toBe(0)
      }
      home.closed = true
      const before = a.getItem(kind.key)
      expect(await settle(home, a)).toEqual({ kind: "synced" })
      expect(late(a)).toBe(1)
      const asked = home.calls.length
      await settle(home, a)
      expect(home.calls).toHaveLength(asked)
      // The send is as it was, and nothing is offered to home.
      expect(a.getItem(kind.key)).toBe(before)
      if (!refused) expect(puts(home)).toBe(0)
    }
  })

  it("is late where home's send lacks some of it, and held where it has all", async () => {
    const home = homeOf(false)
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    kind.press(b, "b", "10:05", { [one]: "09:30", [two]: "09:40" })
    await kind.run(home, b)
    home.closed = true
    // Another phone's newer takes stand over this one's: nothing is missing.
    kind.press(a, "a", "10:00", { [one]: "09:00" })
    await settle(home, a)
    expect([late(a), words(a).includes("late")]).toEqual([0, false])
    const c = inMemoryStorage()
    kind.press(c, "c", "10:10", { [one]: "10:00" })
    await settle(home, c)
    expect(late(c)).toBe(1)
  })

  it("is held, never late, where home's send is this very one and this phone forgot", async () => {
    const home = homeOf(false)
    const a = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    await kind.run(home, a)
    a.removeItem(SENT_KEY)
    home.closed = true
    await settle(home, a)
    expect(late(a)).toBe(0)
    const asked = home.calls.length
    await settle(home, a)
    expect(home.calls).toHaveLength(asked)
  })

  it("is late where another phone's send, made at the same moment, is home's", async () => {
    const home = homeOf(false)
    const a = inMemoryStorage()
    const b = inMemoryStorage()
    kind.press(b, "b", "10:05", { [one]: "09:00" })
    await kind.run(home, b)
    kind.press(a, "a", "10:05", { [two]: "09:00" })
    home.closed = true
    await settle(home, a)
    expect(late(a)).toBe(1)
  })

  it("is unknown until home's record could be read, or while home has it open", async () => {
    const home = homeOf(false)
    const a = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    // Still open by home's clock: neither late nor sent.
    await settle(home, a)
    expect([late(a), puts(home)]).toEqual([0, 0])
    home.closed = true
    home.answer = (): HomeAnswer => ({ status: 429, body: "{}" })
    await expect(settle(home, a)).rejects.toThrow("did not answer")
    expect(late(a)).toBe(0)
    // One it can't read, or a home without the week, fails no run and isn't
    // asked again by this launch.
    for (const [pairing, answer] of [
      ["p2", { status: 404, body: "{}" }],
      ["p3", { status: 200, body: "[]" }],
    ] as const) {
      home.answer = (): HomeAnswer => answer
      expect(await settle(home, a, pairing)).toEqual({ kind: "synced" })
      expect(late(a, pairing)).toBe(0)
      const asked = home.calls.length
      await settle(home, a, pairing)
      expect(home.calls).toHaveLength(asked)
    }
    home.answer = null
    await settle(home, a)
    expect(late(a)).toBe(1)
  })

  it("is late too where the phone no longer holds the week, and is offered no more", async () => {
    const home = homeOf(false)
    const a = inMemoryStorage()
    kind.press(a, "a", "10:05", { [one]: "09:00" })
    home.closed = true
    // The phone, without the week's file, takes it for open.
    await kind.run(home, a)
    expect(late(a)).toBe(1)
    const asked = home.calls.length
    await kind.run(home, a)
    expect(home.calls).toHaveLength(asked)
  })
})

describe.each([
  ["newer than all home's send names, is late", "10:10", 1],
  ["home's record leaves out, made before, is not looked for", "10:00", 0],
] as const)("WL1", (what, recorded, lates) => {
  it(`a take of the opening, ${what}`, async () => {
    const home = homeOf(false)
    const a = inMemoryStorage()
    RUST.press(a, "a", "10:05", { "QM-311": "09:00" })
    await RUST.run(home, a)
    home.closed = true
    weeksSent(a).keep((all) => [
      ...all,
      ...all.map((sent) => ({
        ...sent,
        at: t("10:20"),
        opening: [{ n: 1, ...taken("a", recorded), version: 1 }],
      })),
    ])
    holds(a, "2026-w47")
    await settleRustWeeks(home.send, a, "p1", AFTER)
    expect(
      weeksLate("rustWeeks", a, { kind: "paired", id: "p1" })
    ).toHaveLength(lates)
  })
})

it("WL1: a send home has whole, forgotten here, is held whatever it says", async () => {
  const home = homeOf(false)
  const a = inMemoryStorage()
  weeksSent(a).keep(() => [
    {
      week: "2026-w47",
      at: t("10:05"),
      answers: [
        { ticket: "QM-311", ...taken("a", "09:00") },
        { ticket: "QM-313", point: 2, ...taken("a", "09:10") },
      ],
      passed: ["QM-312"],
      verdicts: [
        {
          ref: "2026-w47:QM-311:1:verdict",
          decision: { kind: "option", option: "B" },
        },
      ],
      opening: [{ n: 1, ...taken("a", "09:20"), version: 1 }],
      handOffs: [{ ticket: "QM-311", purpose: "partner", at: t("09:30") }],
    },
  ])
  await RUST.run(home, a)
  expect(home.writes).toBe(1)
  a.removeItem(SENT_KEY)
  home.closed = true
  holds(a, "2026-w47")
  await settleRustWeeks(home.send, a, "p1", AFTER)
  const memory = readSent(a, "p1")
  expect(
    weeksSent(a)
      .list()
      ?.map((sent) => holdsWeekSend(memory, sent))
  ).toEqual([true])
})

describe("WL1: among other weeks", () => {
  /** A send of each of `weeks`, one after another. */
  const said = (on: KeyedStorage, weeks: ReadonlyArray<string>): void => {
    weeksSent(on).keep(() =>
      weeks.map((week) => ({
        week,
        at: t("10:05"),
        answers: [{ ticket: "QM-311", ...taken("a", "09:00") }],
        passed: ["QM-312", "QM-313"],
      }))
    )
  }
  const p1 = { kind: "paired", id: "p1" } as const

  it("asks of four in a run, the rest in the next, and of the last send of each alone", async () => {
    const home = homeOf(false)
    const a = inMemoryStorage()
    const weeks = [31, 32, 33, 34, 35].map((n) => `2026-w${String(n)}`)
    holds(a, ...weeks)
    said(a, [...weeks, "2026-w35"])
    home.closed = true
    const run = (): Promise<HomeExchanged> =>
      settleRustWeeks(home.send, a, "p1", AFTER)
    await run()
    expect(weeksLate("rustWeeks", a, p1)).toHaveLength(4)
    await run()
    expect(weeksLate("rustWeeks", a, p1)).toHaveLength(5)
    expect(home.calls).toHaveLength(5)
  })

  it("asks nothing of one remembered as held by its week alone, as before RR22", async () => {
    const home = homeOf(false)
    const a = inMemoryStorage()
    holds(a, "2026-w40")
    said(a, ["2026-w40"])
    const [print = ""] = (weeksSent(a).list() ?? []).map(fingerprintOf)
    rememberSent(a, readSent(a, "p1"), { rustWeeks: { "2026-w40": print } })
    await settleRustWeeks(home.send, a, "p1", AFTER)
    expect(home.calls).toEqual([])
  })
})
