/**
 * A home in memory that keeps a week's sends as paulgsc/server does, for the
 * tests of what goes home: one draft of each week, replaced whole by a later
 * send, or by one that names it (`rust_round_repo::draft::put_draft`), and the week's record read back
 * from it (`rust_week_record::week_record`, `interview_weeks::week_record`).
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"
import type { WeekSent } from "@some-ui/rust-rounds"

import type { InterviewSent } from "@/lib/interview-week/spec"

export type WeekHome = {
  send: HomeCall
  /** Each call, as `METHOD /path`, in order. */
  readonly calls: Array<string>
  /** The draft kept of each week, by the week's route. */
  readonly drafts: Map<string, string>
  /** How many sends changed a draft: one home only answers writes nothing. */
  writes: number
  /** An answer in place of home's own, while it returns one. */
  answer: ((method: string, path: string) => HomeAnswer | null) | null
  /** Home's clock is past the weeks' deadline. */
  closed: boolean
  /** The week of Rust Rounds' tickets, which a revision adds to (C2565). */
  tickets: ReadonlyArray<string>
  /** Runs once a record has been read, before its reader sends. */
  onRead: (() => void) | null
  /** Runs before each `PUT` is taken, as another phone's landing first would. */
  onPut: (() => void) | null
  /** Home is from before a send named its draft: it reads no `over`. */
  older: boolean
}

const QUESTIONS = ["conflict", "why-now"]
const CARDS = ["epic-2931", "rs1"]

const rustRecord = (
  tickets: ReadonlyArray<string>,
  sent: WeekSent | null
): object => ({
  tickets: tickets.map((ticket) => {
    const mine = (sent?.answers ?? []).filter((each) => each.ticket === ticket)
    const whole = mine.find(({ point }) => point === undefined)
    const handOffs = (sent?.handOffs ?? [])
      .filter((each) => each.ticket === ticket)
      .map(({ at, cameBack }) => ({ at, cameBack }))
    return {
      ticket,
      take: whole?.take ?? null,
      recordedAt: whole?.recordedAt ?? null,
      points: mine.flatMap(({ point, take, recordedAt }) =>
        point === undefined ? [] : [{ point, take, recordedAt }]
      ),
      decisions: (sent?.verdicts ?? []).flatMap(({ ref, decision }) => {
        const [, of, fork] = ref.split(":")
        return of === ticket ? [{ fork: Number(fork), decision }] : []
      }),
      ...(handOffs.length === 0 ? {} : { handOffs }),
    }
  }),
  // The newest take a question alone, as home plays it.
  opening: [1, 2].flatMap((n) => {
    const newest = (sent?.opening ?? [])
      .filter((each) => each.n === n)
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .slice(0, 1)
    return newest.map((each) => ({ ...each, week: sent?.week }))
  }),
})

const interviewRecord = (sent: InterviewSent | null): object => ({
  questions: QUESTIONS.map((question) => {
    const said = sent?.answers.find((each) => each.question === question)
    return {
      question,
      take: said?.take ?? null,
      recordedAt: said?.recordedAt ?? null,
      rung: said?.rung ?? null,
    }
  }),
  cards: CARDS.map((card) => {
    const read = sent?.reads.find((each) => each.card === card)
    return {
      card,
      take: read?.take ?? null,
      recordedAt: read?.recordedAt ?? null,
    }
  }),
})

const atOf = (body: string): number => {
  const { at }: { at: string } = JSON.parse(body)
  return Date.parse(at)
}

/** The week's record less `sent`, for the kind `week`'s route names. */
function recordOf(
  week: string,
  body: string | undefined,
  tickets: ReadonlyArray<string>
): object {
  if (week.startsWith("/rust-weeks/")) {
    const sent: WeekSent | null = body === undefined ? null : JSON.parse(body)
    return rustRecord(tickets, sent)
  }
  const sent: InterviewSent | null =
    body === undefined ? null : JSON.parse(body)
  return interviewRecord(sent)
}

export function weekHome(): WeekHome {
  const drafts = new Map<string, string>()
  const put = (week: string, body: string, over: string | null): HomeAnswer => {
    // `read_sent`: no take is recorded after its send.
    const { answers: said }: WeekSent = JSON.parse(body)
    if (said.some(({ recordedAt }) => Date.parse(recordedAt) > atOf(body))) {
      return { status: 422, body: "{}" }
    }
    // `read_sent`: a send names each of the week's tickets, before its moment
    // is looked at.
    if (week.startsWith("/rust-weeks/")) {
      const { answers, passed }: WeekSent = JSON.parse(body)
      const named = new Set([...answers.map(({ ticket }) => ticket), ...passed])
      if (home.tickets.some((ticket) => !named.has(ticket))) {
        return { status: 422, body: "{}" }
      }
    }
    const held = drafts.get(week)
    const answer = (
      status: number,
      change: string,
      sent: string
    ): HomeAnswer => ({
      status,
      body: JSON.stringify({ change, sent: JSON.parse(sent) }),
    })
    // `put_draft`: this very send first, then the draft it names, then its moment.
    if (held === body) return answer(200, "unchanged", held)
    const stands = held === undefined ? null : atOf(held)
    if (
      over !== null &&
      stands !== (over === "none" ? null : Date.parse(over))
    ) {
      const sent: unknown = held === undefined ? null : JSON.parse(held)
      return {
        status: 412,
        body: JSON.stringify({ error: { code: "precondition_failed" }, sent }),
      }
    }
    if (held !== undefined && atOf(body) === atOf(held)) {
      return { status: 409, body: "{}" }
    }
    if (held !== undefined && atOf(body) < atOf(held)) {
      return answer(200, "superseded", held)
    }
    drafts.set(week, body)
    home.writes += 1
    return held === undefined
      ? answer(201, "added", body)
      : answer(200, "replaced", body)
  }
  const record = (week: string): HomeAnswer => {
    const held = drafts.get(week)
    const at = held === undefined ? null : new Date(atOf(held)).toISOString()
    const sent = at === null ? null : { at, receivedAt: at, draft: true }
    return {
      status: 200,
      body: JSON.stringify({
        sent,
        closed: home.closed,
        ...recordOf(week, held, home.tickets),
      }),
    }
  }
  const home: WeekHome = {
    calls: [],
    writes: 0,
    drafts,
    answer: null,
    closed: false,
    tickets: ["QM-311", "QM-312", "QM-313"],
    onRead: null,
    onPut: null,
    older: false,
    send: (method, asked, body) => {
      home.calls.push(`${method} ${asked}`)
      const [path = "", query = ""] = asked.split("?")
      const instead = home.answer?.(method, path) ?? null
      if (instead !== null) return Promise.resolve(instead)
      const week = path.replace(/\/(?:sent|record)$/, "")
      if (method === "PUT") {
        home.onPut?.()
        const over = home.older ? null : new URLSearchParams(query).get("over")
        return Promise.resolve(
          put(week, typeof body === "string" ? body : "", over)
        )
      }
      const answer = record(week)
      const read = home.onRead
      home.onRead = null
      read?.()
      return Promise.resolve(answer)
    },
  }
  return home
}
