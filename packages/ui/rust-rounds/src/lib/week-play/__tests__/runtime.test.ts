/**
 * A week on the phone (RR13, #2688), end to end on the simulated microphone
 * and the real take pattern: a take per ticket waits on the phone, named by
 * its week and ticket, until the week is sent together; a week sent opens on
 * its brief, still open (RR22), and asks home once for the words heard in
 * each take; it is said again and sent again, keeping every take and send;
 * a week past its deadline records and sends nothing.
 */
import { openingOfWeek } from "@rust-rounds/lib/opening"
import { QUILLMOSS_WEEK } from "@rust-rounds/lib/sample-week"
import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { readWeek } from "@rust-rounds/lib/week-check"
import type { HomeWeekRecord } from "@rust-rounds/lib/week-play/opening"
import type { RustWeek } from "@rust-rounds/lib/week-play/runtime"
import { createRustWeek } from "@rust-rounds/lib/week-play/runtime"
import type { WeekSent } from "@rust-rounds/lib/week-play/spec"
import { weekAtHome } from "@rust-rounds/lib/week-play/spec"
import { weekMarks, weeksSent } from "@rust-rounds/lib/week-play/store"
import type { HeldWeek } from "@rust-rounds/lib/weeks"
import type { KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { EngagementEvent } from "@some-ui/engagement"
import type {
  BundleTakes,
  HeardAnswer,
  PatternTake,
  HomeHolds,
} from "@some-ui/voice-capture"
import { addStanding, ONE_TAKE } from "@some-ui/voice-capture"
import type { SimulatedPattern } from "@some-ui/voice-capture/testing"
import { simulatedPage, simulatedPattern } from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-11-10T18:00:00Z"))
})

afterEach(() => {
  vi.useRealTimers()
})

const pass = async (ms = 0): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms)
}

const HELD: HeldWeek = {
  week: QUILLMOSS_WEEK,
  sha256: "a".repeat(64),
  runs: {},
  ended: [],
}

type Phone = {
  readonly week: RustWeek
  readonly simulated: SimulatedPattern
  readonly release: ReturnType<typeof vi.fn>
  readonly heard: ReturnType<typeof vi.fn>
  readonly detach: () => void
  /** What the week told the engagement sink, in order. */
  readonly engaged: Array<EngagementEvent>
  /** The link says it heard more of what home holds. */
  readonly homeHeard: () => void
}

function phone(
  storage: KeyedStorage,
  simulated: SimulatedPattern,
  over: {
    now?: () => number
    heard?: (take: string) => Promise<HeardAnswer>
    homeHolds?: (sent: WeekSent) => HomeHolds
    perPoint?: boolean
    verdicts?: boolean
    friction?: boolean
    copy?: (text: string) => Promise<void>
    held?: HeldWeek
  } = {}
): Phone {
  const perPoint = over.perPoint ?? false
  const { pattern, store } = simulated
  const takes: BundleTakes = {
    pattern,
    takes: { getSnapshot: store.getSnapshot, subscribe: store.subscribe },
    discard: store.discard,
    drop: store.drop,
    release: store.release,
  }
  const release = vi.fn(takes.release)
  const heard = vi.fn(
    over.heard ??
      ((): Promise<HeardAnswer> => Promise.resolve({ kind: "notYet" }))
  )
  const engaged: Array<EngagementEvent> = []
  const held = new Set<() => void>()
  const week = createRustWeek({
    week: over.held ?? HELD,
    takes: { ...takes, release },
    storage,
    home: { reach: () => "near", subscribe: () => (): void => undefined },
    heard,
    homeHolds: over.homeHolds ?? ((): HomeHolds => "notHeld"),
    onHomeHolds: (listener) => {
      held.add(listener)
      return (): void => {
        held.delete(listener)
      }
    },
    now: over.now ?? Date.now,
    newId: () => "unused",
    engage: (event) => engaged.push(event),
    perPoint,
    verdicts: over.verdicts ?? false,
    friction: over.friction ?? false,
    copy: over.copy ?? null,
    onVisibility: (listener) => {
      listener(false)
      return (): void => undefined
    },
  })
  const detach = week.attach()
  const homeHeard = (): void => {
    for (const listener of held) listener()
  }
  return { week, simulated, release, heard, detach, engaged, homeHeard }
}

const onConfirm = (): SimulatedPattern =>
  simulatedPattern({ options: { ...ONE_TAKE, send: "on-confirm" } })

/** Says a take on `ticket`'s card: a tap, talk, a tap. */
async function say(on: Phone, ticket: string): Promise<void> {
  on.week.bundle.dispatch({ type: "tap", item: ticket })
  await pass(2_000)
  on.week.bundle.dispatch({ type: "tap", item: ticket })
  await pass()
}

describe("a week on the phone (RR13)", () => {
  it("keeps each take waiting, named by its week and ticket, until the week goes together", async () => {
    const storage = inMemoryStorage()
    const on = phone(storage, onConfirm())
    expect(on.week.bundle.getSnapshot().screen).toBe("intro")
    on.week.bundle.dispatch({ type: "go", index: 0 })
    await say(on, "QM-311")
    await say(on, "QM-313")
    const takes = on.simulated.store.getSnapshot()
    expect(takes.map((take) => take.answers).sort()).toEqual([
      "2026-w46:QM-311",
      "2026-w46:QM-313",
    ])
    expect(on.release).not.toHaveBeenCalled()

    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "send" })

    const [sent] = weeksSent(storage).list() ?? []
    expect(sent).toMatchObject({
      week: "2026-w46",
      passed: ["QM-312"],
    })
    expect(sent?.answers.map(({ ticket }) => ticket)).toEqual([
      "QM-311",
      "QM-313",
    ])
    expect(on.release).toHaveBeenCalledTimes(1)
    expect(on.week.bundle.getSnapshot().screen).toBe("sent")
  })

  it("shows on the page open what the other phone answered, as home's sync keeps it, and moves nothing else (#4228)", async () => {
    const storage = inMemoryStorage()
    const on = phone(storage, onConfirm())
    on.week.bundle.dispatch({ type: "go", index: 0 })
    await say(on, "QM-311")
    // Nothing sent: nothing kept to show.
    const unsent = on.week.bundle.getSnapshot()
    on.homeHeard()
    expect(on.week.bundle.getSnapshot()).toBe(unsent)

    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "send" })
    on.week.bundle.dispatch({ type: "back" })
    await pass(60_000)
    on.week.bundle.dispatch({ type: "go", index: 1 })
    await say(on, "QM-312")
    on.week.bundle.dispatch({ type: "review" })

    const [mine] = weeksSent(storage).list() ?? []
    if (mine === undefined) throw new Error("the week was sent")
    const joined: WeekSent = {
      ...mine,
      answers: [
        ...mine.answers,
        { ticket: "QM-313", take: "theirs", recordedAt: mine.at },
      ],
      passed: mine.passed.filter((id) => id !== "QM-313"),
    }
    addStanding(weeksSent(storage), joined, mine)
    const before = on.week.bundle.getSnapshot()
    on.homeHeard()
    const after = on.week.bundle.getSnapshot()
    expect(after).toEqual({
      ...before,
      sent: joined,
      recorded: [...before.recorded, "theirs"],
    })
    on.homeHeard()
    expect(on.week.bundle.getSnapshot()).toBe(after)

    on.week.bundle.dispatch({ type: "send" })
    const last = weeksSent(storage).list()?.at(-1)
    expect(last?.answers.map(({ ticket }) => ticket)).toEqual([
      "QM-311",
      "QM-312",
      "QM-313",
    ])
  })

  it("opens a week sent on its brief, beside what was sent, and asks home once an opening for each take's words", async () => {
    const storage = inMemoryStorage()
    const simulated = onConfirm()
    const first = phone(storage, simulated)
    first.week.bundle.dispatch({ type: "go", index: 0 })
    await say(first, "QM-311")
    first.week.bundle.dispatch({ type: "review" })
    first.week.bundle.dispatch({ type: "send" })
    await pass()
    first.detach()
    // Asked nothing in the opening Send happened in: the note hasn't gone.
    expect(first.heard).not.toHaveBeenCalled()
    const [take] = simulated.store.getSnapshot()

    const again = phone(storage, simulated, {
      heard: () => Promise.resolve({ kind: "heard", text: "It copies." }),
    })
    await pass()
    expect(again.week.bundle.getSnapshot()).toMatchObject({
      screen: "intro",
      sent: { week: "2026-w46" },
    })
    expect(again.heard).toHaveBeenCalledTimes(1)
    expect(again.week.heard.getSnapshot()).toEqual({
      [take?.id ?? ""]: { kind: "heard", text: "It copies." },
    })
    again.detach()

    // Kept on the phone: asked no more.
    const third = phone(storage, simulated)
    await pass()
    expect(third.heard).not.toHaveBeenCalled()
    expect(third.week.heard.getSnapshot()).toEqual({
      [take?.id ?? ""]: { kind: "heard", text: "It copies." },
    })
  })

  it("BD1: keeps a take said after a week's last send when the next week, asking the same ticket, opens", async () => {
    const storage = inMemoryStorage()
    const simulated = onConfirm()
    const first = phone(storage, simulated)
    first.week.bundle.dispatch({ type: "go", index: 0 })
    await say(first, "QM-311")
    first.week.bundle.dispatch({ type: "review" })
    first.week.bundle.dispatch({ type: "send" })
    await pass()
    first.week.bundle.dispatch({ type: "back" })
    first.week.bundle.dispatch({ type: "go", index: 0 })
    await say(first, "QM-311")
    await say(first, "QM-312")
    first.detach()
    const said = simulated.store.getSnapshot().map(({ id }) => id)
    expect(said).toHaveLength(3)

    const next = phone(storage, simulated, {
      held: { ...HELD, week: { ...HELD.week, id: "2026-w47" } },
    })
    await pass()
    expect(simulated.store.getSnapshot().map(({ id }) => id)).toEqual(said)
    next.detach()
  })

  it("asks for each take's words one after another, as home's link runs them", async () => {
    const storage = inMemoryStorage()
    const simulated = onConfirm()
    const first = phone(storage, simulated)
    first.week.bundle.dispatch({ type: "go", index: 0 })
    await say(first, "QM-311")
    await say(first, "QM-312")
    first.week.bundle.dispatch({ type: "review" })
    first.week.bundle.dispatch({ type: "send" })
    await pass()
    first.detach()
    // The link: one request at a time, any other answered busy.
    let out = false
    const heard = async (): Promise<HeardAnswer> => {
      if (out) return { kind: "busy" }
      out = true
      await new Promise((done) => {
        setTimeout(done, 10)
      })
      out = false
      return { kind: "heard", text: "Words." }
    }
    const again = phone(storage, simulated, { heard })
    await pass(100)
    expect(
      Object.values(again.week.heard.getSnapshot()).map((each) => each?.kind)
    ).toEqual(["heard", "heard"])
  })

  it("stays open after a send: said again, keeping the take sent, a ticket passed over answered, and sent again (RR22)", async () => {
    const storage = inMemoryStorage()
    const simulated = onConfirm()
    const first = phone(storage, simulated)
    first.week.bundle.dispatch({ type: "go", index: 0 })
    await say(first, "QM-311")
    first.week.bundle.dispatch({ type: "review" })
    first.week.bundle.dispatch({ type: "send" })
    await pass()
    first.detach()
    const [sentTake] = simulated.store.getSnapshot()

    const on = phone(storage, simulated)
    await pass()
    expect(on.week.bundle.getSnapshot().screen).toBe("intro")
    on.week.bundle.dispatch({ type: "go", index: 0 })
    await say(on, "QM-311")
    await say(on, "QM-312")
    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "send" })
    await pass()

    const kept = weeksSent(storage).list() ?? []
    expect(kept).toHaveLength(2)
    expect(kept[1]?.answers.map(({ ticket }) => ticket)).toEqual([
      "QM-311",
      "QM-312",
    ])
    expect(kept[1]?.passed).toEqual(["QM-313"])
    expect(kept[1]?.answers[0]?.take).not.toBe(sentTake?.id)
    // The take sent first is kept, set apart as an earlier one.
    const takes = simulated.store.getSnapshot()
    expect(takes.find((take) => take.id === sentTake?.id)).toMatchObject({
      standing: "earlier",
    })
    expect(takes).toHaveLength(3)
    expect(takes.every((take) => take.waits !== true)).toBe(true)
  })

  it("records and sends nothing past the deadline, and keeps the takes on the phone", async () => {
    const due = Date.parse(QUILLMOSS_WEEK.due)
    let now = due - 60_000
    const on = phone(inMemoryStorage(), onConfirm(), { now: () => now })
    on.week.bundle.dispatch({ type: "go", index: 0 })
    await say(on, "QM-311")
    now = due + 60_000
    on.week.bundle.dispatch({ type: "review" })
    expect(on.week.bundle.getSnapshot().screen).toBe("cards")
    expect(on.week.machine.missing(on.week.bundle.getSnapshot())).toBe("closed")
    on.week.bundle.dispatch({ type: "send" })
    on.week.bundle.dispatch({ type: "swipe", to: "next" })
    await say(on, "QM-312")
    expect(on.release).not.toHaveBeenCalled()
    expect(on.simulated.store.getSnapshot().map((take) => take.waits)).toEqual([
      true,
    ])
  })
})

describe("the week's openings (RR14)", () => {
  it("tells each ticket opened and left, by its place in the week, never its key (RR14)", async () => {
    const on = phone(inMemoryStorage(), onConfirm())
    on.week.bundle.dispatch({ type: "go", index: 0 })
    await pass(5_000)
    on.week.bundle.dispatch({ type: "swipe", to: "next" })
    await pass(5_000)
    on.week.bundle.dispatch({ type: "back" })
    on.detach()
    expect(
      on.engaged.map((event) => [
        event.kind,
        event.kind === "left" ? event.place : null,
      ])
    ).toEqual([
      ["taken", null],
      ["left", "ticket-1"],
      ["taken", null],
      ["left", "ticket-2"],
    ])
  })

  it("tells a ticket opened once, whichever of its steps or points is on screen (RR24, RR25)", async () => {
    const on = phone(inMemoryStorage(), onConfirm(), { perPoint: true })
    const items = on.week.machine.spec.items
    const flow = on.week.flow
    const [first] = QUILLMOSS_WEEK.tickets
    if (first === undefined || flow === null) {
      throw new Error("tickets, and a flow")
    }
    // The flow moves the takes (RR25): its read, then its voice's points.
    flow.dispatch({ type: "openTicket", ticket: first.id })
    await pass(5_000)
    flow.dispatch({ type: "go", index: 1 })
    on.week.bundle.dispatch({
      type: "go",
      index: items.indexOf(`${first.id}:2`),
    })
    await pass(5_000)
    flow.dispatch({ type: "go", index: 2 })
    await pass(5_000)
    on.week.bundle.dispatch({ type: "back" })
    on.detach()
    expect(
      on.engaged.map((event) => [
        event.kind,
        event.kind === "left" ? event.place : null,
      ])
    ).toEqual([
      ["taken", null],
      ["left", "ticket-1"],
      ["taken", null],
      ["left", "ticket-2"],
    ])
  })
})

describe("what home has of a week (RR22, C56)", () => {
  const send = (week: string, at: string): WeekSent => ({
    week,
    at,
    answers: [],
    passed: [],
  })
  const first = send("2026-w46", "2026-11-12T20:00:00.000Z")
  const second = send("2026-w46", "2026-11-13T20:00:00-08:00")
  const other = send("2026-w47", "2026-11-20T20:00:00.000Z")

  it("is the latest send home holds, in the order kept, beside the latest made", () => {
    const kept = [first, other, second]
    expect(weekAtHome(kept, { id: "2026-w46" }, () => "held")).toEqual({
      holds: second,
      last: second,
      unread: false,
      homeSaid: false,
      elsewhere: null,
    })
    expect(
      weekAtHome(kept, { id: "2026-w46" }, (sent) =>
        sent === first ? "held" : "notHeld"
      )
    ).toEqual({
      holds: first,
      last: second,
      unread: false,
      homeSaid: false,
      elsewhere: null,
    })
    expect(weekAtHome(kept, { id: "2026-w48" }, () => "held")).toEqual({
      holds: null,
      last: null,
      unread: false,
      homeSaid: false,
      elsewhere: null,
    })
  })

  /**
   * **RR30: a closed week says a send didn't reach home only on home's word.**
   *
   * - _Claim:_ in `week-play` and the read-back (`components/rust-week`), and
   *   in www's interview week (`lib/interview-week`,
   *   `components/jobs/interview/week.tsx`), both over voice-capture's
   *   `sendsAtHomeSaid`, a closed week counts what home holds and says a send
   *   was late only from home's own record of the week; without it, it shows
   *   this phone's last send and says nothing of what home holds.
   * - _Family:_ the link's memory (held, lost, never written) × home's
   *   record (names the phone's send, names another, none, unheard, no port).
   * - _Proof:_ this test over `weekAtHome`; `components/rust-week/index.test.tsx`
   *   ("reads back what home had at the deadline") over the screen; www's
   *   `week-record.test.ts` over home's answer, and for the interview week
   *   `lib/interview-week/__tests__/runtime.test.ts` and
   *   `components/jobs/interview/__tests__/interview.test.tsx`.
   * - _Tolerance:_ a send home holds that this phone didn't keep (another
   *   device's) is named but its takes aren't shown; the phone's clock decides
   *   the week has closed, so with it ahead of home's past the deadline, home
   *   answers its standing draft, which still names what was sent.
   */
  it("lets home's own record settle it where it spoke, over the link's memory (RR30)", () => {
    const kept = [first, other, second]
    const forgot = (): HomeHolds => "notHeld"
    // Home names a send this phone kept: that one, whatever the memory says.
    expect(
      weekAtHome(kept, { id: "2026-w46" }, forgot, {
        kind: "sent",
        at: first.at,
      })
    ).toEqual({
      holds: first,
      last: second,
      unread: false,
      homeSaid: true,
      elsewhere: null,
    })
    // Home holds none.
    expect(
      weekAtHome(kept, { id: "2026-w46" }, () => "held", { kind: "none" })
    ).toEqual({
      holds: null,
      last: second,
      unread: false,
      homeSaid: true,
      elsewhere: null,
    })
    // A send this phone didn't keep (another device's): named, not shown,
    // whatever the link's memory holds.
    for (const held of [forgot, (): HomeHolds => "held"]) {
      expect(
        weekAtHome(kept, { id: "2026-w46" }, held, {
          kind: "sent",
          at: "2026-11-10T00:00:00.000Z",
        })
      ).toEqual({
        holds: null,
        last: second,
        unread: false,
        homeSaid: false,
        elsewhere: "2026-11-10T00:00:00.000Z",
      })
    }
    // No word: the memory's, and home hasn't said.
    expect(
      weekAtHome(kept, { id: "2026-w46" }, forgot, { kind: "unknown" })
    ).toEqual({
      holds: null,
      last: second,
      unread: false,
      homeSaid: false,
      elsewhere: null,
    })
  })

  it("reads again once a Send lands, from the link's word", async () => {
    const storage = inMemoryStorage()
    const on = phone(storage, onConfirm(), { homeHolds: () => "held" })
    expect(on.week.atHome.getSnapshot()).toEqual({
      holds: null,
      last: null,
      unread: false,
      homeSaid: false,
      elsewhere: null,
    })
    on.week.bundle.dispatch({ type: "go", index: 0 })
    await say(on, "QM-311")
    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "send" })
    const [sent] = weeksSent(storage).list() ?? []
    expect(on.week.atHome.getSnapshot()).toEqual({
      holds: sent,
      last: sent,
      unread: false,
      homeSaid: false,
      elsewhere: null,
    })
  })

  it("reads again when the link hears home has a send, with no new Send", async () => {
    const storage = inMemoryStorage()
    let homeHas = false
    const on = phone(storage, onConfirm(), {
      homeHolds: () => (homeHas ? "held" : "notHeld"),
    })
    on.week.bundle.dispatch({ type: "go", index: 0 })
    await say(on, "QM-311")
    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "send" })
    const [sent] = weeksSent(storage).list() ?? []
    expect(on.week.atHome.getSnapshot().holds).toBeNull()
    homeHas = true
    on.homeHeard()
    expect(on.week.atHome.getSnapshot().holds).toEqual(sent)
  })

  it("says what home holds isn't read yet, never that home hasn't it, until the link says (PO1)", async () => {
    const storage = inMemoryStorage()
    let says: HomeHolds = "unread"
    const on = phone(storage, onConfirm(), { homeHolds: () => says })
    on.week.bundle.dispatch({ type: "go", index: 0 })
    await say(on, "QM-311")
    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "send" })
    expect(on.week.atHome.getSnapshot()).toMatchObject({
      holds: null,
      unread: true,
    })
    says = "notHeld"
    on.homeHeard()
    expect(on.week.atHome.getSnapshot()).toMatchObject({
      holds: null,
      unread: false,
    })
  })

  it("asks home for the words of the send it holds, not only the last made", async () => {
    const storage = inMemoryStorage()
    const simulated = onConfirm()
    const first = phone(storage, simulated)
    first.week.bundle.dispatch({ type: "go", index: 0 })
    await say(first, "QM-311")
    first.week.bundle.dispatch({ type: "review" })
    first.week.bundle.dispatch({ type: "send" })
    await pass()
    first.week.bundle.dispatch({ type: "back" })
    first.week.bundle.dispatch({ type: "go", index: 0 })
    await say(first, "QM-311")
    first.week.bundle.dispatch({ type: "review" })
    first.week.bundle.dispatch({ type: "send" })
    await pass()
    first.detach()
    const [held, last] = weeksSent(storage).list() ?? []
    const again = phone(storage, simulated, {
      homeHolds: (sent) => (sent.at === held?.at ? "held" : "notHeld"),
    })
    await pass()
    const asked: Array<unknown> = again.heard.mock.calls.map(
      (call): unknown => call[0]
    )
    expect(asked).toContain(held?.answers[0]?.take)
    expect(asked).toContain(last?.answers[0]?.take)
  })
})

/**
 * RR24 (#3248): a take per speak-to point. Across a ticket of k points, each
 * point records, is redone and is let go on its own, and the others stay as
 * they were; the week sent names each point's take by its point, read from
 * the take's `ref` (`<week>:<ticket>:<n>`), never by splitting one.
 */
describe("a take per point (RR24)", () => {
  const withPoints = (k: number): HeldWeek => ({
    ...HELD,
    week: {
      ...QUILLMOSS_WEEK,
      tickets: QUILLMOSS_WEEK.tickets.map((ticket, i) =>
        i === 0
          ? {
              ...ticket,
              forks: Array.from({ length: k }, (_, n) => ({
                question: `point ${n + 1}`,
                options: [],
              })),
            }
          : ticket
      ),
    },
  })

  it.each([2, 3, 8])(
    "records, redoes and lets go each of %i points on its own",
    async (k) => {
      const storage = inMemoryStorage()
      const on = phone(storage, onConfirm(), {
        perPoint: true,
        held: withPoints(k),
      })
      const ticket = QUILLMOSS_WEEK.tickets[0]!.id
      const items = on.week.machine.spec.items.filter((item) =>
        item.startsWith(`${ticket}:`)
      )
      expect(items).toEqual(
        Array.from({ length: k }, (_, n) => `${ticket}:${n + 1}`)
      )
      on.week.bundle.dispatch({ type: "go", index: 0 })
      for (const item of items) await say(on, item)
      const answers = (): Array<string> =>
        on.simulated.store
          .getSnapshot()
          .map((take) => take.answers)
          .sort()
      const lines = items.map((item) => `2026-w46:${item}`).sort()
      expect(answers()).toEqual(lines)
      const idOf = (line: string): string | undefined =>
        on.simulated.store
          .getSnapshot()
          .filter((take) => take.answers === line)
          .at(-1)?.id

      // Redo point 2: a new take of point 2 only; every other point keeps its own.
      const before = items.map((item) => idOf(`2026-w46:${item}`))
      await say(on, items[1]!)
      const after = items.map((item) => idOf(`2026-w46:${item}`))
      expect(after.filter((id, n) => id !== before[n])).toHaveLength(1)
      expect(after[1]).not.toBe(before[1])

      // Let point 1 go: deleted before Send (it never left), the others stay.
      on.week.bundle.dispatch({ type: "askDelete", item: items[0]! })
      on.week.bundle.dispatch({ type: "confirmed" })
      await pass()
      expect(idOf(`2026-w46:${items[0]!}`)).toBeUndefined()
      for (const n of items.keys())
        if (n > 0) expect(idOf(`2026-w46:${items[n]!}`)).toBe(after[n])

      on.week.bundle.dispatch({ type: "review" })
      on.week.bundle.dispatch({ type: "send" })
      const [sent] = weeksSent(storage).list() ?? []
      const points = (sent?.answers ?? [])
        .filter((answer) => answer.ticket === ticket)
        .map((answer) => answer.point)
      expect(points).toEqual(Array.from({ length: k - 1 }, (_, n) => n + 2))
      expect(sent?.passed).not.toContain(ticket)
    }
  )

  it("keeps a take of the whole ticket, sent before points, as its ticket's", async () => {
    const storage = inMemoryStorage()
    const on = phone(storage, onConfirm(), {
      perPoint: true,
      held: withPoints(3),
    })
    const ticket = QUILLMOSS_WEEK.tickets[0]!.id
    on.week.bundle.dispatch({ type: "go", index: 0 })
    // A take of the whole ticket, as a phone before RR24 recorded one.
    await say(on, ticket)
    await say(on, `${ticket}:2`)
    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "send" })
    const [sent] = weeksSent(storage).list() ?? []
    expect(
      sent?.answers
        .filter((answer) => answer.ticket === ticket)
        .map((answer) => answer.point ?? "whole")
    ).toEqual(["whole", 2])
  })
})

/**
 * The flow and the takes stay on one ticket (RR25), and a take is never
 * moved: the flow moves the takes; a take asked from the look over brings
 * the flow to its ticket's voice; Back from the look over, or a take's
 * Later, brings the takes back to where the flow is.
 */
describe("the flow and the takes on one ticket", () => {
  const [first = "", second = ""] = QUILLMOSS_WEEK.tickets.map(({ id }) => id)
  const onScreen = (on: Phone): { flow: string; takes: string | undefined } => {
    const flow = on.week.flow?.getSnapshot()
    const step = flow?.steps[flow.at]
    const state = on.week.bundle.getSnapshot()
    return {
      flow: `${step?.ticket ?? ""} ${step?.step ?? ""}`,
      takes: on.week.machine.spec.items[state.index],
    }
  }
  /** The first ticket gone through: the week opens on the second's read. */
  const openedOnSecond = (): KeyedStorage => {
    const storage = inMemoryStorage()
    weekMarks(storage).keep(() =>
      (["read", "voice"] as const).map((step) => ({
        week: QUILLMOSS_WEEK.id,
        ticket: first,
        step,
        mark: "done" as const,
        at: "2026-11-10T09:00:00Z",
      }))
    )
    return storage
  }

  it("brings the takes to the flow's ticket, back from a look over opened on the brief", async () => {
    const on = phone(openedOnSecond(), onConfirm(), { perPoint: true })
    await pass()
    expect(onScreen(on).flow).toBe(`${second} read`)
    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "back" })
    expect(on.week.bundle.getSnapshot().screen).toBe("cards")
    expect(onScreen(on)).toEqual({
      flow: `${second} read`,
      takes: `${second}:1`,
    })
    on.detach()
  })

  it("records a take asked from the look over where it was asked, the flow at its voice", async () => {
    for (const [from, item] of [
      [first, `${second}:2`],
      [second, `${second}:2`],
    ] as const) {
      const on = phone(inMemoryStorage(), onConfirm(), { perPoint: true })
      // The flow on its read; the look over opened from the cards.
      on.week.flow?.dispatch({ type: "openTicket", ticket: from })
      on.week.bundle.dispatch({ type: "review" })
      on.week.bundle.dispatch({ type: "tap", item })
      await pass(2_000)
      expect(on.week.bundle.getSnapshot().busy).toBe(true)
      expect(onScreen(on)).toEqual({ flow: `${second} voice`, takes: item })
      on.week.bundle.dispatch({ type: "tap", item })
      await pass()
      on.detach()
    }
  })

  it("keeps the takes on the flow's ticket after a Later at its last point", () => {
    const on = phone(inMemoryStorage(), onConfirm(), { perPoint: true })
    const last = `${first}:${QUILLMOSS_WEEK.tickets[0]?.forks.length ?? 0}`
    on.week.flow?.dispatch({ type: "openTicket", ticket: first })
    on.week.flow?.dispatch({ type: "go", index: 1 })
    on.week.bundle.dispatch({
      type: "go",
      index: on.week.machine.spec.items.indexOf(last),
    })
    on.week.bundle.dispatch({ type: "later", item: last })
    expect(onScreen(on)).toEqual({ flow: `${first} voice`, takes: last })
    on.detach()
  })
})

/**
 * The decision at each fork goes home with the week sent (RR29, C693):
 * every fork with options, named `<week>:<ticket>:<n>:verdict`, a pick as
 * picked and a fork left alone as the recommended by default; a decision
 * changed alone is something to send again; and none goes where home
 * doesn't keep them.
 */
describe("the decisions sent (RR29)", () => {
  const read = readWeek(TALLOWBROOK_WEEK_FILE)
  if (!read.ok) throw new Error("the /2 sample reads")
  const TB: HeldWeek = { ...HELD, week: read.week, runs: {} }
  const forks = read.week.tickets.flatMap((ticket) =>
    ticket.forks.map((_, i) => `2026-w47:${ticket.id}:${i + 1}:verdict`)
  )

  it("sends each fork's decision, and sends again for a decision changed alone", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const storage = inMemoryStorage()
    const on = phone(storage, onConfirm(), {
      perPoint: true,
      verdicts: true,
      held: TB,
    })
    const flow = on.week.flow
    if (flow === null) throw new Error("a flow")
    flow.dispatch({ type: "openTicket", ticket: "TB-101" })
    flow.dispatch({
      type: "pick",
      fork: 1,
      pick: { kind: "option", option: "B" },
    })
    await say(on, "TB-101:1")
    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "send" })
    await pass()

    const [first] = weeksSent(storage).list() ?? []
    expect(first?.verdicts?.map(({ ref }) => ref)).toEqual(forks)
    expect(first?.verdicts?.slice(0, 2)).toEqual([
      {
        ref: "2026-w47:TB-101:1:verdict",
        decision: { kind: "option", option: "B" },
      },
      {
        ref: "2026-w47:TB-101:2:verdict",
        decision: { kind: "recommended-by-default" },
      },
    ])

    // Back to the week: nothing changed, nothing to send again.
    on.week.bundle.dispatch({ type: "back" })
    on.week.bundle.dispatch({ type: "review" })
    expect(on.week.machine.missing(on.week.bundle.getSnapshot())).toBe(
      "unchanged"
    )
    // A decision changed alone is something to send.
    flow.dispatch({ type: "pick", fork: 2, pick: { kind: "own" } })
    expect(on.week.machine.missing(on.week.bundle.getSnapshot())).toBeNull()
    on.week.bundle.dispatch({ type: "send" })
    await pass()
    const kept = weeksSent(storage).list() ?? []
    expect(kept).toHaveLength(2)
    expect(kept[1]?.verdicts?.[1]).toEqual({
      ref: "2026-w47:TB-101:2:verdict",
      decision: { kind: "own" },
    })
    // The takes sent are the same ones: only the decision moved.
    expect(kept[1]?.answers).toEqual(first?.answers)
    on.detach()
  })

  it("sends no decisions where home doesn't keep them", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const storage = inMemoryStorage()
    const on = phone(storage, onConfirm(), { perPoint: true, held: TB })
    on.week.flow?.dispatch({ type: "openTicket", ticket: "TB-101" })
    on.week.flow?.dispatch({ type: "pick", fork: 1, pick: { kind: "own" } })
    await say(on, "TB-101:1")
    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "send" })
    await pass()
    const [sent] = weeksSent(storage).list() ?? []
    expect(sent).toBeDefined()
    expect(sent).not.toHaveProperty("verdicts")
    on.detach()
  })
})

/**
 * The hand-offs sent (RR35, #4057): each ticket copied for a chat goes home
 * with the week sent, with what it came back with; a return said alone is
 * something to send again; and none goes, nor is offered, where home
 * doesn't keep them.
 */
describe("the hand-offs sent (RR35)", () => {
  const read = readWeek(TALLOWBROOK_WEEK_FILE)
  if (!read.ok) throw new Error("the /2 sample reads")
  const TB: HeldWeek = { ...HELD, week: read.week, runs: {} }

  it("sends each hand-off, and sends again for a return said alone", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const storage = inMemoryStorage()
    const on = phone(storage, onConfirm(), {
      perPoint: true,
      held: TB,
      copy: () => Promise.resolve(),
      now: () => Date.parse("2026-11-19T18:00:00Z"),
    })
    const handOff = on.week.handOff
    if (handOff === null) throw new Error("a hand-off")
    on.week.flow?.dispatch({ type: "openTicket", ticket: "TB-101" })
    handOff.dispatch({ type: "copy", ticket: "TB-101" })
    await pass()
    await say(on, "TB-101:1")
    on.week.bundle.dispatch({ type: "review" })
    on.week.bundle.dispatch({ type: "send" })
    await pass()
    const [first] = weeksSent(storage).list() ?? []
    expect(first?.handOffs).toEqual([
      { ticket: "TB-101", purpose: "partner", at: "2026-11-19T18:00:00.000Z" },
    ])

    on.week.bundle.dispatch({ type: "back" })
    on.week.bundle.dispatch({ type: "review" })
    expect(on.week.machine.missing(on.week.bundle.getSnapshot())).toBe(
      "unchanged"
    )
    handOff.dispatch({ type: "cameBack", ticket: "TB-101", with: "gemini" })
    expect(on.week.machine.missing(on.week.bundle.getSnapshot())).toBeNull()
    on.week.bundle.dispatch({ type: "send" })
    await pass()
    const kept = weeksSent(storage).list() ?? []
    expect(kept[1]?.handOffs?.[0]?.cameBack).toEqual({
      with: "gemini",
      at: "2026-11-19T18:00:00.000Z",
    })
    expect(kept[1]?.answers).toEqual(first?.answers)
    on.detach()
  })

  it("offers no copy and sends no hand-offs where home doesn't keep them", () => {
    const on = phone(inMemoryStorage(), onConfirm(), {
      perPoint: true,
      held: TB,
    })
    expect(on.week.handOff).toBeNull()
    on.detach()
  })
})

/**
 * C786 (after the owner's C785, #3304): home's record has the last word on a take of the opening
 * that home held when the phone asked, as a note and named by a send it
 * holds, and on no other: a take not yet home either way, or recorded while
 * home's answer was on its way, stays the one in place.
 */
describe("the opening's takes home has judged (C786)", () => {
  it.each(["as the week opens", "while the pairing is read"])(
    "are those home held as the phone asked, as a note and named by a send it holds, not those only queued or said since, asked %s (PO1)",
    async (asked) => {
      const read = readWeek(TALLOWBROOK_WEEK_FILE)
      if (!read.ok) throw new Error("the /2 sample reads")
      const week = {
        ...read.week,
        opening: openingOfWeek(TALLOWBROOK_WEEK_FILE.id),
      }
      const line = `${week.id}:opening:1`
      const take = (
        id: string,
        kept: PatternTake["kept"],
        waits = false
      ): PatternTake => ({
        id,
        answers: line,
        durationMs: 20_000,
        recordedAt: "2026-11-18T08:00:00.000Z",
        standing: "earlier",
        kept,
        ...(waits ? { waits: true as const } : {}),
      })
      let unread = asked === "while the pairing is read"
      let heard = (): void => undefined
      let sentHeld = false
      let list: ReadonlyArray<PatternTake> = [
        take("held", { place: "home", since: "2026-11-18T09:00:00.000Z" }),
        // Its note is home, but no send home holds names it yet.
        take("unsent", { place: "home", since: "2026-11-18T09:00:00.000Z" }),
        take("going", { place: "going" }),
        take("waiting", { place: "phone" }, true),
      ]
      const storage = inMemoryStorage()
      const opened = (at: string, takes: ReadonlyArray<string>): WeekSent => ({
        week: week.id,
        at,
        answers: [],
        passed: [],
        opening: takes.map((id) => ({
          n: 1,
          take: id,
          recordedAt: "2026-11-18T08:00:00.000Z",
          version: 1,
          ms: 20_000,
        })),
      })
      const atHome = opened("2026-11-18T10:00:00.000Z", ["held", "going"])
      weeksSent(storage).keep((kept) => [
        ...kept,
        atHome,
        opened("2026-11-18T11:00:00.000Z", ["held", "going", "unsent"]),
      ])
      const { pattern, store } = onConfirm()
      let answer: (record: HomeWeekRecord) => void = () => undefined
      const runtime = createRustWeek({
        week: { ...HELD, week },
        takes: {
          pattern,
          takes: { getSnapshot: () => list, subscribe: store.subscribe },
          discard: store.discard,
          drop: store.drop,
          release: store.release,
        },
        storage,
        home: { reach: () => "near", subscribe: () => (): void => undefined },
        heard: () => Promise.resolve({ kind: "notYet" }),
        homeHolds: (sent) =>
          unread
            ? "unread"
            : sentHeld || sent.at === atHome.at
              ? "held"
              : "notHeld",
        onHomeHolds: (listener) => {
          heard = listener
          return (): void => undefined
        },
        homeRecord: () =>
          new Promise((resolve) => {
            answer = resolve
          }),
        now: () => Date.parse("2026-11-18T12:00:00.000Z"),
        newId: () => "unused",
        engage: () => undefined,
        perPoint: true,
        verdicts: false,
        opening: true,
        onVisibility: () => (): void => undefined,
      })
      const detach = runtime.attach()
      // The phone has read its pairing, and the link says so.
      unread = false
      heard()
      // A send naming one more take lands after the ask: home's answer hasn't it.
      sentHeld = true
      heard()
      // Home answers after two takes went home, one a send names: neither was
      // asked of it.
      const since = "2026-11-18T12:00:01.000Z"
      list = [
        ...list.map((each) =>
          each.id === "going" ? take("going", { place: "home", since }) : each
        ),
        take("later", { place: "home", since }),
      ]
      answer({ sent: { kind: "none" }, opening: { kind: "known", takes: [] } })
      await pass()
      expect(runtime.opening?.getSnapshot().home).toEqual({
        kind: "known",
        takes: [],
        judged: ["held"],
      })
      detach()
    }
  )
})

describe("the opening's take played from home (VC4, #4073)", () => {
  it("plays nothing on return when the page was hidden while its audio was read", async () => {
    const read = readWeek(TALLOWBROOK_WEEK_FILE)
    if (!read.ok) throw new Error("the /2 sample reads")
    const week = {
      ...read.week,
      opening: openingOfWeek(TALLOWBROOK_WEEK_FILE.id),
    }
    const { pattern, store } = onConfirm()
    let answer: (audio: Blob | null) => void = () => undefined
    const play = vi.fn(() => ({
      ended: new Promise<void>(() => undefined),
      stop: vi.fn(),
    }))
    const shown = simulatedPage()
    const runtime = createRustWeek({
      week: { ...HELD, week },
      takes: {
        pattern,
        takes: { getSnapshot: store.getSnapshot, subscribe: store.subscribe },
        discard: store.discard,
        drop: store.drop,
        release: store.release,
      },
      storage: inMemoryStorage(),
      home: { reach: () => "near", subscribe: () => (): void => undefined },
      heard: () => Promise.resolve({ kind: "notYet" }),
      homeHolds: () => "notHeld",
      onHomeHolds: () => (): void => undefined,
      homeRecord: () => new Promise(() => undefined),
      homeAudio: () =>
        new Promise<Blob | null>((resolve) => {
          answer = resolve
        }),
      player: { play },
      now: Date.now,
      newId: () => "unused",
      engage: () => undefined,
      perPoint: true,
      verdicts: false,
      opening: true,
      onVisibility: shown.watch,
    })
    const detach = runtime.attach()
    const opening = runtime.opening
    if (opening === null) throw new Error("the week opens on its opening")
    const watching = shown.watchers()
    opening.play("note-w46")
    expect(shown.watchers()).toBe(watching + 1)
    expect(opening.getSnapshot().play.playback).toEqual({
      kind: "loading",
      id: "note-w46",
    })
    shown.hide()
    shown.show()
    await pass()
    expect(opening.getSnapshot().play.playback).toEqual({ kind: "quiet" })
    answer(new Blob(["a"], { type: "audio/webm" }))
    await pass()
    expect(play).not.toHaveBeenCalled()
    expect(opening.getSnapshot().play.playback).toEqual({ kind: "quiet" })
    // The read's own watch has let go; the week's others stay.
    expect(shown.watchers()).toBe(watching)
    detach()
  })
})

/**
 * Any part counts (RR33, #4055): "Stop here, keep it" sends what stands
 * with nothing marked and nothing more asked; what's in the way at a step
 * is a take of its own purpose (`./take-of`), let go home as soon as it
 * ends, never superseding an earlier one, never an answer, and said where
 * it was asked, not moved to the ticket's voice.
 */
describe("any part counts (RR33)", () => {
  /** Says what's in the way at `step` of `ticket`: a tap, talk, a tap. */
  async function sayInTheWay(
    on: Phone,
    ticket: string,
    step: "read" | "academy" | "voice"
  ): Promise<void> {
    on.week.said?.tap({ kind: "friction", ticket, step })
    await pass(2_000)
    on.week.said?.tap({ kind: "friction", ticket, step })
    await pass()
  }

  it("keeps one point said, sent as it stands, with no step marked and nothing late", async () => {
    const storage = inMemoryStorage()
    const on = phone(storage, onConfirm(), { perPoint: true })
    const flow = on.week.flow
    const [first] = QUILLMOSS_WEEK.tickets
    if (first === undefined || flow === null) throw new Error("a flow")
    flow.dispatch({ type: "openTicket", ticket: first.id })
    await say(on, `${first.id}:1`)
    flow.dispatch({ type: "stopHere" })
    const [sent] = weeksSent(storage).list() ?? []
    expect(sent?.answers).toEqual([
      expect.objectContaining({ ticket: first.id, point: 1 }),
    ])
    expect(on.week.bundle.getSnapshot().screen).toBe("sent")
    expect(flow.getSnapshot().notice).toBe("keptHere")
    expect(weekMarks(storage).list() ?? []).toEqual([])
    // Back to the week from what was sent lets the notice go.
    on.week.bundle.dispatch({ type: "back" })
    expect(flow.getSnapshot().notice).toBeNull()
  })

  it("lets a take of what's in the way go home as it ends, kept apart from the answers", async () => {
    const storage = inMemoryStorage()
    const on = phone(storage, onConfirm(), { perPoint: true, friction: true })
    const flow = on.week.flow
    const [first] = QUILLMOSS_WEEK.tickets
    if (first === undefined || flow === null || on.week.said === null) {
      throw new Error("a flow, and friction")
    }
    flow.dispatch({ type: "openTicket", ticket: first.id })
    const at = flow.getSnapshot().at
    await sayInTheWay(on, first.id, "read")
    // Said at the read step, it stays there.
    expect(flow.getSnapshot().at).toBe(at)
    await sayInTheWay(on, first.id, "read")
    const line = `2026-w46:${first.id}:read:friction`
    const friction = on.simulated.store
      .getSnapshot()
      .filter((take) => take.answers === line)
    // Each is its own note, the earlier never superseded, and none waits.
    expect(friction).toHaveLength(2)
    expect(friction.every((take) => take.standing === "current")).toBe(true)
    expect(friction.some((take) => take.waits === true)).toBe(false)
    expect(on.release).toHaveBeenCalledTimes(2)
    expect(on.week.said.getSnapshot().notice).toBe("kept")

    // A send names only answers: with nothing said, there is none to send.
    await say(on, `${first.id}:2`)
    flow.dispatch({ type: "stopHere" })
    const [sent] = weeksSent(storage).list() ?? []
    const said = new Set(friction.map(({ id }) => id))
    expect(sent?.answers).toHaveLength(1)
    expect(sent?.answers.every(({ take }) => !said.has(take))).toBe(true)
  })

  it("offers nothing of what's in the way where home doesn't keep it", () => {
    const on = phone(inMemoryStorage(), onConfirm(), { perPoint: true })
    expect(on.week.said).toBeNull()
  })
})
