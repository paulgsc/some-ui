/** JT10 (`last-day.ts`, #4769): what has passed leaves every list of what to do, by itself, and is kept. */
import type { JobBrief, Request, When } from "@some-ui/job-desk"
import { JobBriefSchema, requestOf } from "@some-ui/job-desk"
import { sampleBrief, sampleRequests } from "@some-ui/job-desk/sample"
import { describe, expect, it } from "vitest"

import { booked, briefView, earlierAsks } from "@/lib/jobs/briefs"
import type { CompanyPage } from "@/lib/jobs/companies"
import { companyPage } from "@/lib/jobs/companies"
import { asksOf } from "@/lib/jobs/concerns"
import { applicationsOf, courseOf } from "@/lib/jobs/course"
import type { JobEvent, JobsState } from "@/lib/jobs/model"
import { EMPTY } from "@/lib/jobs/model"

const ID = "mail-a1"
const JOB = "quillon|data analyst|remote"
const TODAY = "2027-01-10"
/** The day before today, today, and two after it. */
const [PAST, NOW, NEXT, FAR] = ["2027-01-09", TODAY, "2027-01-11", "2027-01-14"]

const on = (day: string): When => ({ day, time: null, until: null, zone: null })

/** One thing that happens after the email that asked, in turn. */
type Turn =
  | { readonly booked: string | null }
  | { readonly mine: string | null }
  | { readonly settled: string | null }
  | "called-off"
  | "later"
  | "done"
  | "no-go"

type Asked = {
  readonly kind: "interview" | "assessment" | "reply"
  readonly replyBy?: string
  readonly set?: string
  readonly offered?: ReadonlyArray<string>
  /** Whether it matched an application of mine. */
  readonly isMatched?: boolean
  /** Whether its deck is from before the exact request, with one day: to answer by, or its own. */
  readonly isOlder?: boolean
}

/** When the first thing after the email happens: before every day named, or once the past one has gone. */
type From = 3 | 10

function eventOf(turn: Turn, i: number, from: From = 3): JobEvent {
  // A day apart from the 3rd, an hour apart on the 10th.
  const at =
    from === 3
      ? `2027-01-0${String(3 + i)}T18:00:00Z`
      : `2027-01-10T${String(18 + i)}:00:00Z`
  const mail = {
    id: `booking-${ID}-f${String(i)}`,
    at,
    type: "step-booking",
    outcomeId: ID,
    source: "mail",
  } as const
  const mine = {
    id: `a${String(i)}`,
    at,
    type: "answered",
    outcomeId: ID,
  } as const
  if (turn === "called-off") return { ...mail, says: "cancelled" }
  if (typeof turn === "object" && "settled" in turn)
    return {
      id: `settled-${String(i)}`,
      at,
      type: "step-settled",
      outcomeId: ID,
      source: "mail",
      settled: "scheduled",
      due: PAST,
      evidence: "invite",
      ...(turn.settled === null ? {} : { on: turn.settled }),
    }
  if (turn === "later") return { ...mine, answer: "later" }
  if (turn === "done") return { ...mine, answer: "done" }
  if (turn === "no-go") return { ...mine, answer: "no-go", reason: "timing" }
  if ("mine" in turn)
    return {
      ...mine,
      answer: "scheduled",
      ...(turn.mine === null ? {} : { on: turn.mine }),
    }
  return {
    ...mail,
    says: "booked",
    appointment: {
      at: turn.booked === null ? null : on(turn.booked),
      mode: null,
      join: null,
      place: null,
    },
  }
}

const rejection: JobEvent = {
  id: "mail-a9",
  at: "2027-01-08T18:00:00Z",
  type: "outcome",
  fingerprint: JOB,
  event: "rejected",
  on: "2027-01-08",
  note: "",
  source: "mail",
}

const SAMPLES = sampleRequests()
const decks = new Map<string, ReturnType<typeof makeDeck>>()
/** The deck of request `id`, with the days it names: made once, since each order asks for it. */
function deckOf(
  id: string,
  asked: Asked,
  replaces: string | null = null
): ReturnType<typeof makeDeck> {
  const key = JSON.stringify([id, asked, replaces])
  const deck = decks.get(key) ?? makeDeck(id, asked, replaces)
  decks.set(key, deck)
  return deck
}

function makeDeck(
  id: string,
  asked: Asked,
  replaces: string | null
): { readonly name: string; readonly file: JobBrief } {
  if (asked.isOlder === true) {
    const base = sampleBrief()
    if (base.schema !== "some-ui.job-brief/3") throw new Error("a /3 deck")
    const [first, ...others] = base.cards
    const cards: typeof base.cards = [
      { ...first, kind: asked.kind, by: asked.replyBy ?? null },
      ...others,
    ]
    return {
      name: `job-brief-${id}.json`,
      file: {
        ...base,
        outcomeId: id,
        fingerprint: asked.isMatched === false ? null : JOB,
        outcome: "interview",
        cards,
      },
    }
  }
  const sample = SAMPLES.find(
    ({ brief }) => requestOf(brief)?.kind === asked.kind
  )
  if (sample === undefined) throw new Error(asked.kind)
  const [step, ...rest] = sample.brief.cards
  const happens: Request["happens"] =
    asked.set !== undefined
      ? { is: "set", at: on(asked.set) }
      : asked.offered !== undefined
        ? { is: "offered", times: asked.offered.map(on) }
        : null
  return {
    name: `job-brief-${id}.json`,
    file: JobBriefSchema.parse({
      ...sample.brief,
      outcomeId: id,
      fingerprint: asked.isMatched === false ? null : JOB,
      outcome: "interview",
      company: "Quillon",
      role: "Data Analyst",
      cards: [
        {
          ...step,
          replyBy: asked.replyBy === undefined ? null : on(asked.replyBy),
          happens,
          replaces,
        },
        ...rest,
      ],
    }),
  }
}

const askedBy = (id: string, at: string, isMatched: boolean): JobEvent => {
  const base = {
    id,
    at,
    event: "interview",
    on: at.slice(0, 10),
    note: "",
    source: "mail",
  } as const
  return isMatched
    ? { ...base, type: "outcome", fingerprint: JOB }
    : { ...base, type: "mail-waiting", company: "Quillon" }
}

function stateOf(
  asked: Asked,
  turns: ReadonlyArray<Turn>,
  ...more: ReadonlyArray<JobEvent>
): JobsState {
  return {
    ...EMPTY,
    log: [
      {
        id: "mail-a0",
        at: "2027-01-01T18:00:00Z",
        type: "applied",
        fingerprint: JOB,
        company: "Quillon",
        title: "Data Analyst",
        location: "Remote",
        board: "indeed",
        on: "2027-01-01",
        note: "",
        source: "mail",
      },
      askedBy(ID, "2027-01-02T18:00:00Z", asked.isMatched !== false),
      ...turns.map((turn, i) => eventOf(turn, i)),
      ...more,
    ],
    briefs: [deckOf(ID, asked)],
  }
}

/** The same, with what was said after it from the day `from`. */
const stateFrom = (
  asked: Asked,
  turns: ReadonlyArray<Turn>,
  from: From
): JobsState =>
  stateOf(asked, [], ...turns.map((turn, i) => eventOf(turn, i, from)))

/** Every list that says what to do, and every place that keeps it, that has `id` on `today`. */
function placesOf(
  state: JobsState,
  today = TODAY,
  id = ID,
  page = companyPage(state, {}, today, id)
): {
  readonly todo: ReadonlyArray<string>
  readonly kept: ReadonlyArray<string>
} {
  const has = (
    name: string,
    of: ReadonlyArray<string> | undefined
  ): ReadonlyArray<string> => (of?.includes(id) === true ? [name] : [])
  return {
    todo: [
      ...has(
        "today",
        asksOf(state, {}, today).map((a) => a.id)
      ),
      ...has(
        "coming-up",
        booked(state, today).map((b) => b.outcomeId)
      ),
      ...has(
        "company",
        page?.mine.map((a) => a.id)
      ),
      ...has("company-booked", [...(page?.ahead ?? [])]),
      ...has(
        "application",
        applicationsOf(state).flatMap((a) =>
          courseOf(state, a, today, (at) =>
            at.toISOString().slice(0, 10)
          ).owed.map((o) => o.id)
        )
      ),
    ],
    kept: [
      ...has(
        "record",
        earlierAsks(state, today, Infinity).asks.map((a) => a.outcomeId)
      ),
      ...has(
        "earlier",
        page?.earlier.map((e) => e.id)
      ),
    ],
  }
}

const KINDS = ["interview", "assessment"] as const
const HAPPENS: ReadonlyArray<Pick<Asked, "set" | "offered">> = [
  {},
  ...[PAST, NOW, FAR].map((set) => ({ set })),
  { offered: [PAST, PAST] },
  { offered: [PAST, FAR] },
]
const ASKED: ReadonlyArray<Asked> = KINDS.flatMap((kind) =>
  [undefined, PAST, NOW, FAR].flatMap((replyBy) => {
    const by = replyBy === undefined ? {} : { replyBy }
    return [
      ...HAPPENS.map((happens) => ({ kind, ...by, ...happens })),
      ...(replyBy === undefined ? [] : [{ kind, ...by, isOlder: true }]),
    ]
  })
)
/** Few enough to take twice over: no day, one gone, and one ahead, each way they say it. */
const FEW: ReadonlyArray<Asked> = [
  ...KINDS.flatMap((kind) => [
    { kind },
    { kind, replyBy: PAST },
    { kind, set: PAST },
    { kind, set: FAR },
    { kind, offered: [PAST, PAST] },
    { kind, replyBy: PAST, isOlder: true },
  ]),
  // Work, as an assessment is, until they book a way to meet.
  { kind: "reply" },
  { kind: "reply", replyBy: PAST },
]
/** Few enough to take three things after each. */
const FEWEST: ReadonlyArray<Asked> = [
  { kind: "interview", set: PAST },
  { kind: "assessment" },
]
const TURN: ReadonlyArray<Turn> = [
  { booked: PAST },
  { booked: NOW },
  { booked: FAR },
  { booked: null },
  { settled: PAST },
  { settled: FAR },
  { settled: null },
  { mine: PAST },
  { mine: FAR },
  { mine: null },
  "called-off",
  "later",
  "done",
  "no-go",
]
/** Every order of up to two things after it was asked, and of three. */
const PAIRS: ReadonlyArray<ReadonlyArray<Turn>> = [
  [],
  ...TURN.map((a) => [a]),
  ...TURN.flatMap((a) => TURN.map((b) => [a, b])),
]
const TRIPLES: ReadonlyArray<ReadonlyArray<Turn>> = TURN.flatMap((a) =>
  TURN.flatMap((b) => TURN.map((c) => [a, b, c]))
)

/** The day a turn gives: null for one with none, undefined for one that says nothing of when. */
const dayOf = (turn: Turn): string | null | undefined =>
  typeof turn === "string"
    ? undefined
    : "mine" in turn
      ? turn.mine
      : "settled" in turn
        ? turn.settled
        : turn.booked
const isTheirs = (turn: Turn): boolean =>
  typeof turn === "object" && "booked" in turn
/** Whether my mail has it on with no booking of its own (`step-settled`). */
const isSettled = (turn: Turn): boolean =>
  typeof turn === "object" && "settled" in turn
const isMine = (turn: Turn): boolean =>
  typeof turn === "object" && "mine" in turn
const newestDay = (turns: ReadonlyArray<Turn>): string | undefined =>
  turns.flatMap((t) => dayOf(t) ?? []).at(-1)

type Expected =
  /** I ended it: off every list, but for a day still ahead (JT9). */
  | { readonly is: "ended"; readonly mayBeAhead: boolean }
  /** On a list, or off every one and kept: its days, or none known. */
  | { readonly is: "open" | "passed" }

/**
 * What is to become of a request on `TODAY`, read straight off what was said:
 * only what came after the last call-off counts, and of that the newest day of
 * each of us.
 */
function expectedOf(
  asked: Asked,
  said: ReadonlyArray<Turn>,
  from: From
): Expected {
  // A day my mail settled is a booking's, and none once any booking or
  // call-off stands over it (`settledIn`).
  const turns = said.flatMap((t, i): ReadonlyArray<Turn> => {
    if (typeof t === "string" || !("settled" in t) || t.settled === null)
      return [t]
    return said.slice(0, i).some((u) => isTheirs(u) || u === "called-off")
      ? []
      : [{ booked: t.settled }]
  })
  const answer = turns.filter((t) => isMine(t) || t === "done" || t === "no-go")
  const named = [
    asked.replyBy,
    asked.set,
    ...(asked.offered ?? []),
    newestDay(turns),
  ]
  const last = answer.at(-1)
  if (last === "no-go") return { is: "ended", mayBeAhead: false }
  if (last === "done") {
    const ahead = [...named, ...said.map(dayOf)].some(
      (day) => typeof day === "string" && day >= TODAY
    )
    // Called off since, where an older deck's one day, or a day my mail
    // settled, has it ahead till then (JT9): that is said for its week.
    const isSaid =
      (asked.isOlder === true || said.some(isSettled)) &&
      turns.lastIndexOf("called-off") > turns.lastIndexOf("done")
    return { is: "ended", mayBeAhead: ahead || isSaid }
  }
  const off = turns.lastIndexOf("called-off")
  // My mail's word that it is on is no booking: a call-off stands over it.
  const since = turns
    .slice(off + 1)
    .filter((t, i, all) =>
      isSettled(t) && off >= 0
        ? all.slice(0, i).some((u) => isMine(u) || isTheirs(u))
        : true
    )
  const spoke = since.filter((t) => dayOf(t) !== undefined)
  const isPast = (days: ReadonlyArray<string | undefined>): boolean => {
    const known = days.filter((day) => day !== undefined)
    return known.length > 0 && known.every((day) => day < TODAY)
  }
  /** Said to be on for no day, once every day known had gone. */
  const isForAnother = (said: ReadonlyArray<Turn>): boolean => {
    const on = said.filter((t) => dayOf(t) !== undefined).at(-1)
    return from === 10 && on !== undefined && dayOf(on) === null
  }
  if (off >= 0 && spoke.length === 0) {
    const first = turns.indexOf("called-off")
    // What it was set for before the last call-off that ended something.
    const ends = turns.flatMap((t, i) => (t === "called-off" ? [i] : []))
    for (const end of ends.reverse()) {
      const start = turns.lastIndexOf("called-off", end - 1)
      const before =
        end === 0 ? [] : turns.slice(start < end ? start + 1 : 0, end)
      const isFirst = end === first
      const theirs =
        newestDay(before.filter(isTheirs)) ?? (isFirst ? asked.set : undefined)
      const mine = newestDay(before.filter(isMine))
      const days =
        theirs === undefined && mine === undefined
          ? isFirst
            ? (asked.offered ?? [])
            : []
          : [theirs, mine]
      const isBookedThen = before.some(
        (t) => isMine(t) || isTheirs(t) || (isSettled(t) && isFirst)
      )
      if (!isFirst && !isBookedThen) continue
      // Said for a week, which every one of these is in.
      return {
        is: isPast(days) && !isForAnother(before) ? "passed" : "open",
      }
    }
  }
  const isBooked = spoke.length > 0
  const isAnew = off >= 0
  const theirs =
    newestDay(since.filter(isTheirs)) ?? (isAnew ? undefined : asked.set)
  const mine = newestDay(since.filter(isMine))
  const offered =
    isAnew || newestDay(since.filter(isTheirs)) !== undefined
      ? []
      : (asked.offered ?? [])
  const by = isAnew ? undefined : asked.replyBy
  if (isForAnother(since)) return { is: "open" }
  if (asked.kind === "interview" && isBooked)
    return {
      is: isPast(
        theirs === undefined && mine === undefined ? offered : [theirs, mine]
      )
        ? "passed"
        : "open",
    }
  const due = [theirs, by, ...offered]
  // My own plan is no day of theirs, and ends nothing while they hold to it.
  const isOff = turns.filter((t) => isTheirs(t) || t === "called-off").at(-1)
  if (due.every((day) => day === undefined) && isOff !== "called-off")
    return { is: "open" }
  return { is: isPast([...due, mine]) ? "passed" : "open" }
}

/** Whether Record and the company's Earlier say the same of how it ended. */
function isToldOnce(
  state: JobsState,
  { earlier }: Pick<CompanyPage, "earlier">
): boolean {
  const record = earlierAsks(state, TODAY, Infinity).asks.find(
    (a) => a.outcomeId === ID
  )
  const page = earlier.find((e) => e.id === ID)
  return (
    record === undefined ||
    page === undefined ||
    page.ending.how === (record.unsaid ?? "answered")
  )
}

/** What the lists have wrong of `asked`, once `turns` were said. */
function wrongOf(
  asked: Asked,
  turns: ReadonlyArray<Turn>,
  from: From
): ReadonlyArray<string> {
  const state = stateFrom(asked, turns, from)
  const page = companyPage(state, {}, TODAY, ID)
  if (page === null) return ["no page"]
  const { todo, kept } = placesOf(state, TODAY, ID, page)
  const expected = expectedOf(asked, turns, from)
  const isAhead = todo.every((t) => t === "coming-up" || t === "company-booked")
  const [onToday, onPage] = [
    todo.includes("today") || todo.includes("coming-up"),
    todo.includes("company") || todo.includes("company-booked"),
  ]
  const isRight =
    onToday === onPage &&
    isToldOnce(state, page) &&
    (todo.length > 0 || kept.length === 2) &&
    (expected.is === "ended"
      ? todo.length === 0 || (expected.mayBeAhead && isAhead)
      : expected.is === "open"
        ? todo.length > 0
        : todo.length === 0)
  return isRight
    ? []
    : [
        JSON.stringify({
          asked,
          turns,
          from,
          expected: expected.is,
          todo,
          kept,
        }),
      ]
}

/** Whether I planned work they gave no day for, by what was said last, and its day has gone. */
function isSlipped(asked: Asked, turns: ReadonlyArray<Turn>): boolean {
  const theirs = turns.filter(
    (t) => t === "called-off" || isTheirs(t) || isSettled(t)
  )
  const answers = turns.filter(
    (t) => t === "done" || t === "no-go" || isMine(t)
  )
  const last = answers.at(-1)
  return (
    asked.kind !== "interview" &&
    [asked.replyBy, asked.set, asked.offered, newestDay(theirs)].every(
      (day) => day === undefined
    ) &&
    !theirs.includes("called-off") &&
    last !== undefined &&
    dayOf(last) === PAST
  )
}

describe("what has passed (JT10)", () => {
  // One matched to no application goes the same way, so one turn is enough there.
  const all = [
    ...FEW.flatMap((asked) => PAIRS.map((turns) => ({ asked, turns }))),
    ...FEW.flatMap((asked) =>
      PAIRS.filter((turns) => turns.length < 2).map((turns) => ({
        asked: { ...asked, isMatched: false },
        turns,
      }))
    ),
  ].map((one) => ({ ...one, state: stateOf(one.asked, one.turns) }))

  it.each<
    readonly [
      string,
      ReadonlyArray<Asked>,
      ReadonlyArray<ReadonlyArray<Turn>>,
      From,
    ]
  >([
    ["two things said before any day named", ASKED, PAIRS, 3],
    ["two things said once one had gone", FEW, PAIRS, 10],
    ["three things said before any day named", FEWEST, TRIPLES, 3],
    ["three things said once one had gone", FEWEST, TRIPLES, 10],
  ])(
    "is on a list till every day that stands has gone, and then in Record and under Earlier, in every order of %s",
    (_name, asks, orders, from) => {
      const wrong = asks.flatMap((asked) =>
        orders.flatMap((turns) => wrongOf(asked, turns, from))
      )
      expect(wrong.slice(0, 8)).toEqual([])
    },
    60_000
  )

  it("waits on me again once a day I planned work they gave no day for has gone", () => {
    const slipped = all.filter(({ asked, turns }) => isSlipped(asked, turns))
    expect(slipped.length).toBeGreaterThan(20)
    for (const { asked, turns, state } of slipped) {
      const { todo } = placesOf(state)
      const why = JSON.stringify({ asked, turns })
      // One my mail has booked is going on, with no day now.
      if (turns.some((t) => isSettled(t) || isTheirs(t)))
        expect(todo, why).toContain("coming-up")
      else {
        expect(todo, why).toEqual([
          "today",
          "company",
          ...(asked.isMatched === false ? [] : ["application"]),
        ])
        const ask = asksOf(state, {}, TODAY).find((a) => a.id === ID)
        expect(ask?.day, why).toBeNull()
        expect(ask?.at, why).toBe(turns.at(-1) === "later" ? "later" : "new")
        expect(earlierAsks(state, TODAY, Infinity).asks[0]?.unsaid, why).toBe(
          null
        )
      }
      // Planned again, it goes back to Coming up alone.
      const again = {
        ...state,
        log: [...state.log, eventOf({ mine: FAR }, 6)],
      }
      expect(placesOf(again).todo, why).toEqual(["coming-up", "company-booked"])
    }
  })

  it("is Coming up alone on the day I planned it", () => {
    const state = stateOf({ kind: "assessment" }, [{ mine: NOW }])
    expect(placesOf(state).todo).toEqual(["coming-up", "company-booked"])
    expect(placesOf(state, NEXT).todo).not.toContain("coming-up")
  })

  it("keeps a plan taken up again with no day in Coming up, not back among what waits", () => {
    const state = stateOf({ kind: "assessment" }, [{ mine: PAST }], {
      ...eventOf({ mine: null }, 0, 10),
      id: "again",
    })
    expect(placesOf(state).todo).toEqual(["coming-up", "company-booked"])
  })

  it("says of such a plan what I said, and no more, once its job ended (C1896)", () => {
    const asked = { kind: "reply" } as const
    const state = stateOf(asked, [{ mine: PAST }], rejection)
    expect(placesOf(state)).toEqual({ todo: [], kept: ["record"] })
    expect(briefView(state, ID, TODAY).step).toMatchObject({
      state: "scheduled",
      on: PAST,
    })
  })

  it("is the same whether or not its job was turned down since (C1896)", () => {
    const wrong = all.filter(({ asked, turns, state }) => {
      if (placesOf(state).todo.length > 0) return false
      const after = placesOf(stateOf(asked, turns, rejection))
      return (
        after.todo.length > 0 ||
        after.kept.length !== placesOf(state).kept.length
      )
    })
    expect(
      wrong
        .slice(0, 8)
        .map(({ asked, turns }) => JSON.stringify({ asked, turns }))
    ).toEqual([])
  }, 60_000)

  const listed = (
    asked: Asked,
    turns: ReadonlyArray<Turn>,
    days: ReadonlyArray<string>
  ): ReadonlyArray<boolean> =>
    days.map((day) => placesOf(stateOf(asked, turns), day).todo.length > 0)

  it("stays through the later of its two days, and its own alone once a call is booked (C3092)", () => {
    const days = [NOW, NEXT, "2027-01-12"]
    expect(
      listed({ kind: "interview", replyBy: NEXT, set: NOW }, [], days)
    ).toEqual([true, true, false])
    expect(
      listed({ kind: "interview", replyBy: NOW, set: NEXT }, [], days)
    ).toEqual([true, true, false])
    // I answered: what is left is the call.
    expect(
      listed({ kind: "interview", replyBy: NEXT }, [{ mine: NOW }], days)
    ).toEqual([true, false, false])
    // A test I planned for today is still due tomorrow.
    expect(
      listed({ kind: "assessment", replyBy: NEXT }, [{ mine: NOW }], days)
    ).toEqual([true, true, false])
  })

  it("goes by the new day alone once it is moved, sooner or later, and comes back for a later one", () => {
    const interview = { kind: "interview" } as const
    const days = [NOW, NEXT, FAR, "2027-01-15"]
    expect(listed(interview, [{ booked: NOW }, { booked: FAR }], days)).toEqual(
      [true, true, true, false]
    )
    expect(listed(interview, [{ booked: FAR }, { booked: NOW }], days)).toEqual(
      [true, false, false, false]
    )
    expect(listed(interview, [{ booked: PAST }], days)).toEqual([
      false,
      false,
      false,
      false,
    ])
  })

  it("never leaves for its day with none known, however long", () => {
    for (const turns of [[], [{ mine: null }], [{ booked: null }]] as const)
      expect(listed({ kind: "interview" }, turns, ["2028-01-01"])).toEqual([
        true,
      ])
  })

  it("leaves the old one off, and has the new, where a later email took its place", () => {
    const state = stateOf({ kind: "interview", set: FAR }, [])
    const later = {
      ...state,
      log: [...state.log, askedBy("mail-a2", "2027-01-05T18:00:00Z", true)],
      briefs: [
        ...state.briefs,
        deckOf("mail-a2", { kind: "interview", set: "2027-01-20" }, ID),
      ],
    }
    expect(placesOf(later).todo).toEqual([])
    expect(placesOf(later, TODAY, "mail-a2").todo).not.toEqual([])
  })

  // Days and times of their own, where the turns above have one a day.
  const mails = (
    at: string,
    day: string | null,
    mode: "video" | null = null
  ): JobEvent => ({
    id: `booking-${ID}-${at}`,
    at,
    type: "step-booking",
    outcomeId: ID,
    source: "mail",
    says: "booked",
    appointment: {
      at: day === null ? null : on(day),
      mode,
      join: null,
      place: null,
    },
  })
  const callsOff = (at: string): JobEvent => ({
    id: `off-${at}`,
    at,
    type: "step-booking",
    outcomeId: ID,
    source: "mail",
    says: "cancelled",
  })
  const say = (at: string, day: string | null): JobEvent => ({
    id: `say-${at}`,
    at,
    type: "answered",
    outcomeId: ID,
    answer: "scheduled",
    ...(day === null ? {} : { on: day }),
  })
  /** As the state's deck was written before the exact request: one day, whichever it is. */
  function older(by: string, ...more: ReadonlyArray<JobEvent>): JobsState {
    const base = sampleBrief()
    if (base.schema !== "some-ui.job-brief/3") throw new Error("a /3 deck")
    const [step, ...rest] = base.cards
    const cards: typeof base.cards = [
      { ...step, kind: "interview", by },
      ...rest,
    ]
    return {
      ...stateOf({ kind: "interview" }, [], ...more),
      briefs: [
        {
          name: `job-brief-${ID}.json`,
          file: {
            ...base,
            outcomeId: ID,
            fingerprint: JOB,
            outcome: "interview",
            cards,
          },
        },
      ],
    }
  }
  const [EVE, MORNING] = ["2027-01-10T03:00:00Z", "2027-01-10T18:00:00Z"]
  const settledLapsed: JobEvent = {
    id: "settled-1",
    at: "2027-01-05T18:00:00Z",
    type: "step-settled",
    outcomeId: ID,
    source: "mail",
    settled: "lapsed",
    due: "2027-01-05",
  }
  const settledBooked: JobEvent = {
    id: "settled-1",
    at: "2027-01-07T18:00:00Z",
    type: "step-settled",
    outcomeId: ID,
    source: "mail",
    settled: "scheduled",
    due: PAST,
    evidence: "invite",
  }
  const interview = { kind: "interview" } as const
  const reply = { kind: "reply", replyBy: PAST } as const

  it.each<readonly [string, JobsState, string, boolean]>([
    [
      "my own later day, though their booking is newer (C3091)",
      stateOf(
        interview,
        [],
        say("2027-01-05T18:00:00Z", FAR),
        mails("2027-01-06T18:00:00Z", NOW)
      ),
      NEXT,
      true,
    ],
    [
      "my own later day, once it has gone",
      stateOf(
        interview,
        [],
        say("2027-01-05T18:00:00Z", FAR),
        mails("2027-01-06T18:00:00Z", NOW)
      ),
      "2027-01-15",
      false,
    ],
    [
      "one I booked with no day, its older deck's one day gone",
      older(PAST, say("2027-01-07T18:00:00Z", null)),
      TODAY,
      true,
    ],
    [
      "one they booked with no day, its older deck's one day gone",
      older(PAST, mails("2027-01-07T18:00:00Z", null)),
      TODAY,
      true,
    ],
    ["an older deck's one day gone, nothing booked", older(PAST), TODAY, false],
    [
      "one I said I booked, with no day, on its day",
      stateOf({ ...interview, set: PAST }, [], say(EVE, null)),
      TODAY,
      false,
    ],
    [
      "one I booked anew with no day, the morning after",
      stateOf({ ...interview, set: PAST }, [], say(MORNING, null)),
      TODAY,
      true,
    ],
    [
      "one they booked anew with no day, the morning after",
      stateOf(
        interview,
        [],
        mails("2027-01-05T18:00:00Z", PAST),
        mails(MORNING, null)
      ),
      TODAY,
      true,
    ],
    [
      "one they wrote of on its day, naming no day",
      stateOf(
        interview,
        [],
        mails("2027-01-05T18:00:00Z", PAST),
        mails("2027-01-09T16:00:00Z", null)
      ),
      TODAY,
      false,
    ],
    [
      "a form I took up again, its day to answer by gone",
      stateOf(reply, [], say(MORNING, null)),
      TODAY,
      true,
    ],
    [
      "an assessment I took up again, its day gone",
      stateOf({ kind: "assessment", replyBy: PAST }, [], say(MORNING, null)),
      TODAY,
      true,
    ],
    [
      "one my mail settled as booked, with no day and nothing else",
      stateOf({ ...interview, replyBy: PAST }, [], settledBooked),
      TODAY,
      true,
    ],
    [
      "one I booked anew with no day, then called off, for its week",
      stateOf(
        { ...interview, set: PAST },
        [],
        say(MORNING, null),
        callsOff("2027-01-12T18:00:00Z")
      ),
      "2027-01-19",
      true,
    ],
    [
      "one I booked anew with no day, then called off, past its week",
      stateOf(
        { ...interview, set: PAST },
        [],
        say(MORNING, null),
        callsOff("2027-01-12T18:00:00Z")
      ),
      "2027-01-20",
      false,
    ],
    [
      "one I said I booked, with no day, before its day",
      stateOf(
        { ...interview, set: PAST },
        [],
        say("2027-01-05T18:00:00Z", null)
      ),
      TODAY,
      false,
    ],
    [
      "one called off, then booked with no day",
      stateOf(
        { ...interview, set: PAST },
        [],
        callsOff("2027-01-05T18:00:00Z"),
        say("2027-01-06T18:00:00Z", null)
      ),
      TODAY,
      true,
    ],
    [
      "a call booked with no day from a plain reply",
      stateOf(reply, [], mails("2027-01-07T18:00:00Z", null, "video")),
      TODAY,
      true,
    ],
    [
      "a call booked from a reply with longer to answer, its day gone",
      stateOf(
        { kind: "reply", replyBy: FAR },
        [],
        mails("2027-01-07T18:00:00Z", PAST, "video")
      ),
      TODAY,
      false,
    ],
    [
      "one moved sooner, then called off, once the day it was last set for has gone",
      stateOf(
        { ...interview, set: "2027-03-01" },
        [],
        mails("2027-01-04T18:00:00Z", NEXT),
        callsOff("2027-01-05T18:00:00Z")
      ),
      "2027-01-12",
      false,
    ],
    [
      "a call from a reply, though a later email names no way to meet",
      stateOf(
        { kind: "reply", replyBy: FAR },
        [],
        mails("2027-01-05T18:00:00Z", FAR, "video"),
        mails("2027-01-06T18:00:00Z", PAST)
      ),
      TODAY,
      false,
    ],
    [
      "a test with a way to join, due later than the day they booked",
      stateOf(
        { kind: "assessment", replyBy: FAR },
        [],
        mails("2027-01-05T18:00:00Z", PAST, "video")
      ),
      TODAY,
      true,
    ],
    [
      "work that lapsed, then was booked with no day, its plan gone",
      stateOf(
        { kind: "assessment" },
        [],
        settledLapsed,
        mails("2027-01-08T18:00:00Z", null),
        say("2027-01-08T19:00:00Z", PAST)
      ),
      TODAY,
      true,
    ],
    [
      "one with no day I scheduled, called off this week",
      stateOf(
        interview,
        [],
        say("2027-01-04T18:00:00Z", null),
        callsOff("2027-01-05T18:00:00Z")
      ),
      "2027-01-12",
      true,
    ],
    [
      "one with no day I scheduled, called off over a week ago",
      stateOf(
        interview,
        [],
        say("2027-01-04T18:00:00Z", null),
        callsOff("2027-01-05T18:00:00Z")
      ),
      "2027-01-13",
      false,
    ],
  ])("%s", (_name, state, day, isListed) => {
    const { todo, kept } = placesOf(state, day)
    expect(todo.length > 0).toBe(isListed)
    if (!isListed) expect(kept).toEqual(["record", "earlier"])
  })

  it.each([
    // Both start on my own 9th; the first ends at 4:30 on my 10th.
    ["18:00", NOW, NEXT],
    ["12:00", PAST, NOW],
  ])(
    "goes by when a window ends, on my own clock (till %s in Kolkata)",
    (until, last, after) => {
      const state = stateOf(interview, [])
      const deck = deckOf(ID, { ...interview, offered: [PAST] })
      const [first, ...rest] = deck.file.cards
      const times = [{ day: TODAY, time: "09:00", until, zone: "Asia/Kolkata" }]
      const file = JobBriefSchema.parse({
        ...deck.file,
        cards: [{ ...first, happens: { is: "offered", times } }, ...rest],
      })
      const held = { ...state, briefs: [{ ...deck, file }] }
      expect(placesOf(held, last).todo).not.toEqual([])
      expect(placesOf(held, after).todo).toEqual([])
    }
  )

  it("never says in Record that the day passed of one I set for later since", () => {
    const lapsed: JobEvent = {
      id: "lapse-1",
      at: "2027-01-09T18:00:00Z",
      type: "step-settled",
      outcomeId: ID,
      source: "mail",
      settled: "lapsed",
      due: PAST,
    }
    const state = stateOf(
      { kind: "interview", replyBy: PAST },
      [],
      lapsed,
      say(EVE, FAR)
    )
    expect(placesOf(state).todo).not.toEqual([])
    expect(earlierAsks(state, TODAY, Infinity).asks[0]?.unsaid).toBeNull()
    expect(earlierAsks(state, "2027-01-15", Infinity).asks[0]?.unsaid).toBe(
      "lapsed"
    )
  })

  it("says in Record that they called it off, not that its day passed, where that came after my word", () => {
    const off = callsOff("2027-01-05T18:00:00Z")
    const state = stateOf(interview, [], say("2027-01-04T18:00:00Z", null), off)
    expect(earlierAsks(state, FAR, Infinity).asks[0]?.unsaid).toBe("called-off")
    // I booked it again since.
    const again = stateOf(interview, [], off, say("2027-01-06T18:00:00Z", PAST))
    expect(earlierAsks(again, TODAY, Infinity).asks[0]?.unsaid).toBe("passed")
  })

  it("keeps in Record one a later email named, which was booked since and has passed", () => {
    const state = stateOf(interview, [], mails("2027-01-06T18:00:00Z", PAST))
    const both = {
      ...state,
      log: [...state.log, askedBy("mail-a2", "2027-01-05T18:00:00Z", true)],
      briefs: [...state.briefs, deckOf("mail-a2", interview, ID)],
    }
    expect(placesOf(both).todo).toEqual([])
    expect(placesOf(both).kept).toEqual(["record", "earlier"])
  })

  it("is in Record by the day it went, among what I answered, said as passed and never as done", () => {
    const state = stateOf({ kind: "assessment", replyBy: PAST }, [])
    const { asks } = earlierAsks(state, TODAY, Infinity)
    expect(asks).toMatchObject([
      { outcomeId: ID, answer: null, unsaid: "passed" },
    ])
    const going = stateOf({ kind: "interview" }, [{ mine: PAST }])
    expect(earlierAsks(going, TODAY, Infinity).asks).toMatchObject([
      { answer: { answer: "scheduled" }, unsaid: "passed" },
    ])
  })
})
