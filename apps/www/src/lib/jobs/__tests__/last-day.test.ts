/** JT10 (`last-day.ts`, #4769): what has passed leaves every list of what to do, by itself, and is kept. */
import type { JobBrief, Request, When } from "@some-ui/job-desk"
import { JobBriefSchema, requestOf } from "@some-ui/job-desk"
import { sampleBrief, sampleRequests } from "@some-ui/job-desk/sample"
import { describe, expect, it } from "vitest"

import { booked, briefView, earlierAsks } from "@/lib/jobs/briefs"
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
}

function eventOf(turn: Turn, i: number): JobEvent {
  const at = `2027-01-0${String(3 + i)}T18:00:00Z`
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
/** The deck of request `id`, with the days it names. */
function deckOf(
  id: string,
  asked: Asked,
  replaces: string | null = null
): { readonly name: string; readonly file: JobBrief } {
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
      ...turns.map(eventOf),
      ...more,
    ],
    briefs: [deckOf(ID, asked)],
  }
}

/** Every list that says what to do, and every place that keeps it, that has `id` on `today`. */
function placesOf(
  state: JobsState,
  today = TODAY,
  id = ID
): {
  readonly todo: ReadonlyArray<string>
  readonly kept: ReadonlyArray<string>
} {
  const page = companyPage(state, {}, today, id)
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

const ASKED: ReadonlyArray<Asked & { readonly isMatched: boolean }> = (
  ["interview", "assessment", "reply"] as const
).flatMap((kind) =>
  [undefined, PAST, NOW, FAR].flatMap((replyBy) =>
    [
      {},
      ...[PAST, NOW, FAR].map((set) => ({ set })),
      { offered: [PAST, PAST] },
      { offered: [PAST, FAR] },
    ].flatMap((happens) =>
      [true, false].map((isMatched) => ({
        kind,
        isMatched,
        ...(replyBy === undefined ? {} : { replyBy }),
        ...happens,
      }))
    )
  )
)
const TURN: ReadonlyArray<Turn> = [
  { booked: PAST },
  { booked: NOW },
  { booked: FAR },
  { booked: null },
  { mine: PAST },
  { mine: FAR },
  { mine: null },
  "called-off",
  "later",
  "done",
  "no-go",
]
/** Every order of up to two things after it was asked. */
const TURNS: ReadonlyArray<ReadonlyArray<Turn>> = [
  [],
  ...TURN.map((a) => [a]),
  ...TURN.flatMap((a) => TURN.map((b) => [a, b])),
]

/** Every day anyone named of it. */
const daysIn = (
  asked: Asked,
  turns: ReadonlyArray<Turn>
): ReadonlyArray<string> =>
  [
    asked.replyBy,
    asked.set,
    ...(asked.offered ?? []),
    ...turns.map((t) => dayOf(t)),
  ].filter((day) => day !== undefined && day !== null)

/** The day a turn gives: null for one booked with none, undefined for any other. */
const dayOf = (turn: Turn | undefined): string | null | undefined =>
  turn === undefined || typeof turn === "string"
    ? undefined
    : "mine" in turn
      ? turn.mine
      : turn.booked

/** Whether I planned work they gave no day for, by what was said last, and its day has gone. */
function isSlipped(asked: Asked, turns: ReadonlyArray<Turn>): boolean {
  const theirs = turns.filter(
    (t) => t === "called-off" || (typeof t === "object" && "booked" in t)
  )
  const answers = turns.filter(
    (t) =>
      t === "done" || t === "no-go" || (typeof t === "object" && "mine" in t)
  )
  return (
    asked.kind !== "interview" &&
    daysIn(asked, theirs).length === 0 &&
    !theirs.includes("called-off") &&
    dayOf(answers.at(-1)) === PAST
  )
}

/** Whether a call or an interview has no day now: called off since any was given, or booked with none. */
function isUndated(asked: Asked, turns: ReadonlyArray<Turn>): boolean {
  if (asked.kind !== "interview")
    return (
      turns.includes("called-off") ||
      (daysIn(asked, []).length === 0 && dayOf(turns.at(-1)) === null)
    )
  const off = turns.lastIndexOf("called-off")
  const since = turns.slice(off + 1)
  const dayBefore = off < 0 && (asked.set ?? asked.offered) !== undefined
  const isBooked = since.some((t) => dayOf(t) !== undefined)
  return (
    (isBooked || off >= 0) &&
    !dayBefore &&
    !since.some((t) => typeof dayOf(t) === "string")
  )
}

describe("what has passed (JT10)", () => {
  // One matched to no application goes the same way, so one turn is enough there.
  const all = ASKED.flatMap((asked) =>
    TURNS.filter((turns) => asked.isMatched || turns.length < 2).map(
      (turns) => ({ asked, turns, state: stateOf(asked, turns) })
    )
  )

  it("leaves every list once every day named has gone, and is kept in Record and under Earlier", () => {
    const wrong = all.flatMap(({ asked, turns, state }) => {
      const days = daysIn(asked, turns)
      if (days.length === 0 || days.some((day) => day >= TODAY)) return []
      if (isUndated(asked, turns) || isSlipped(asked, turns)) return []
      const { todo, kept } = placesOf(state)
      return todo.length === 0 && kept.length === 2
        ? []
        : [{ asked, turns, todo, kept }]
    })
    expect(wrong.slice(0, 8).map((w) => JSON.stringify(w))).toEqual([])
  })

  it("leaves none while the newest day given is today or later, or none is, unless I ended it or they called it off", () => {
    const wrong = all.flatMap(({ asked, turns, state }) => {
      if (
        turns.some((t) => t === "done" || t === "no-go" || t === "called-off")
      )
        return []
      const isCall = asked.kind === "interview"
      const spoke = turns.filter((t) => dayOf(t) !== undefined)
      const isMine = (t: Turn | undefined): boolean =>
        typeof t === "object" && "mine" in t
      const withDay = spoke.filter((t) => typeof dayOf(t) === "string")
      // Theirs by their newest word, and mine beside it, whoever spoke last;
      // of a test, only what I said last is my plan.
      const their = dayOf(withDay.filter((t) => !isMine(t)).at(-1)) ?? asked.set
      const mine = dayOf((isCall ? withDay : spoke).filter(isMine).at(-1))
      const set = [
        ...(their === undefined ? [] : [their]),
        ...(mine === undefined ? [] : [mine]),
      ].filter((day) => day !== null)
      const until = [
        ...set,
        ...((isCall ? set.length > 0 : their !== undefined)
          ? []
          : (asked.offered ?? [])),
        // To answer by: met once a call is booked, and never by a plan to do a test.
        ...(isCall && spoke.length > 0 ? [] : [asked.replyBy ?? []].flat()),
      ]
      const isOpen = until.length === 0 || until.some((day) => day >= TODAY)
      if (!isOpen) return []
      const { todo } = placesOf(state)
      return todo.length > 0 ? [] : [{ asked, turns }]
    })
    expect(wrong.slice(0, 8).map((w) => JSON.stringify(w))).toEqual([])
  })

  it("waits on me again once a day I planned work they gave no day for has gone", () => {
    const slipped = all.filter(({ asked, turns }) => isSlipped(asked, turns))
    expect(slipped.length).toBeGreaterThan(20)
    for (const { asked, turns, state } of slipped) {
      const { todo } = placesOf(state)
      const why = JSON.stringify({ asked, turns })
      // One my mail has booked is going on, with no day now.
      if (turns.some((t) => typeof t === "object" && "booked" in t))
        expect(todo, why).toContain("coming-up")
      else {
        expect(todo, why).toEqual([
          "today",
          "company",
          ...(asked.isMatched ? ["application"] : []),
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

  it("says of such a plan what I said, and no more, once its job ended (C1896)", () => {
    const asked = { kind: "reply" } as const
    const state = stateOf(asked, [{ mine: PAST }], rejection)
    expect(placesOf(state)).toEqual({ todo: [], kept: ["record"] })
    expect(briefView(state, ID, TODAY).step).toMatchObject({
      state: "scheduled",
      on: PAST,
    })
  })

  it("is on a list, or else in Record and under Earlier, and on Today and a company's page the same", () => {
    const wrong = all.filter(({ state }) => {
      const { todo, kept } = placesOf(state)
      const [onToday, onPage] = [
        todo.includes("today") || todo.includes("coming-up"),
        todo.includes("company") || todo.includes("company-booked"),
      ]
      return (todo.length === 0 && kept.length < 2) || onPage !== onToday
    })
    expect(
      wrong
        .slice(0, 8)
        .map(({ asked, turns }) => JSON.stringify({ asked, turns }))
    ).toEqual([])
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
  })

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
