/**
 * The week's screens (RR13, #2688), on the simulated microphone and the
 * real take pattern: the brief, a ticket with its speak-to points and
 * rustc's recorded result as printed, a take said on it, the look over, and
 * the week sent with the words home heard; the week still open after a send
 * and sent again, and read back once it closed (RR22). Nothing on any
 * screen answers.
 */
import { RustWeek, TicketScreen } from "@rust-rounds/components/rust-week"
import { readingsFile } from "@rust-rounds/lib/formats/chapter"
import type { CodeExcerpt, Week } from "@rust-rounds/lib/formats/week"
import { openingOfWeek } from "@rust-rounds/lib/opening"
import type { AskReadings } from "@rust-rounds/lib/readings"
import { E0507, E0507_PROGRAM } from "@rust-rounds/lib/rustc-view/fixture"
import { QUILLMOSS_WEEK } from "@rust-rounds/lib/sample-week"
import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { readWeek } from "@rust-rounds/lib/week-check"
import type { HomeWeekRecord } from "@rust-rounds/lib/week-play/opening"
import { OPENING_UNKNOWN } from "@rust-rounds/lib/week-play/opening"
import type { RustWeekPorts } from "@rust-rounds/lib/week-play/runtime"
import type { HomeWeekSent } from "@rust-rounds/lib/week-play/spec"
import {
  roundAsks,
  weekMarks,
  weekPicks,
  weeksSent,
  weekTicks,
} from "@rust-rounds/lib/week-play/store"
import type { TicketStanding } from "@rust-rounds/lib/week-play/words"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import type { HeldWeek } from "@rust-rounds/lib/weeks"
import type { DeskStretch } from "@rust-rounds/lib/work-tracker/desk"
import { workSpans } from "@rust-rounds/lib/work-tracker/record"
import type { WorkPorts } from "@rust-rounds/lib/work-tracker/runtime"
import { createWorkTracker } from "@rust-rounds/lib/work-tracker/runtime"
import { TRACKER_WORDS } from "@rust-rounds/lib/work-tracker/words"
import type { KeyedStorage, RustAskBody } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { RustcRun } from "@some-ui/program-proof"
import { parseRegionRef } from "@some-ui/video-render"
import type { Playback } from "@some-ui/voice-capture"
import { ONE_TAKE, TAKE_WORDS } from "@some-ui/voice-capture"
import {
  simulatedPage,
  simulatedPattern,
  takeButton,
} from "@some-ui/voice-capture/testing"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const WORDS = WEEK_WORDS

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole("button", { name }))
}

const settle = async (ms = 0): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-11-10T18:00:00Z"))
})

afterEach(() => {
  vi.useRealTimers()
})

const PRINTS: RustcRun = {
  outcome: "prints",
  toolchain: "1.97.0",
  compileStderr: "",
  stdout: "7 ok\n8 late\n",
}

const HELD: HeldWeek = {
  week: QUILLMOSS_WEEK,
  sha256: "a".repeat(64),
  runs: { "QM-311": PRINTS },
  ended: [],
}

function ports(
  storage = inMemoryStorage(),
  simulated = simulatedPattern({
    options: { ...ONE_TAKE, send: "on-confirm" },
  }),
  now: () => number = Date.now,
  homeHolds: RustWeekPorts["homeHolds"] = () => "notHeld"
): RustWeekPorts {
  const { pattern, store } = simulated
  return {
    week: HELD,
    takes: {
      pattern,
      takes: { getSnapshot: store.getSnapshot, subscribe: store.subscribe },
      discard: store.discard,
      drop: store.drop,
      release: store.release,
    },
    storage,
    home: { reach: () => "near", subscribe: () => (): void => undefined },
    heard: () => Promise.resolve({ kind: "heard", text: "It copies." }),
    homeHolds,
    onHomeHolds: () => (): void => undefined,
    now,
    newId: () => "unused",
    engage: () => undefined,
    perPoint: false,
    verdicts: false,
    onVisibility: (listener) => {
      listener(false)
      return (): void => undefined
    },
  }
}

/** What home's record says was sent (RR30). */
type SaysSent = () => Promise<HomeWeekSent>

/** Home's record saying `sent` of the week, and nothing of its opening. */
const recordSaying =
  (sent: SaysSent): NonNullable<RustWeekPorts["homeRecord"]> =>
  async () => ({ sent: await sent(), opening: OPENING_UNKNOWN })

/** The work tracker's ports over memory, its clock at `at` (RR26). */
function workPorts(at: number): WorkPorts {
  const record = workSpans(inMemoryStorage())
  const none = (): (() => void) => () => undefined
  return {
    tracker: createWorkTracker({
      record,
      homeOpen: () => undefined,
      onHome: none,
      atHome: (): "waiting" => "waiting",
      send: () => undefined,
      now: () => at,
      newId: () => "11111111-1111-4111-8111-111111111111",
      device: "Phone",
      onVisibility: none,
      after: none,
    }),
    spansOf: () => ({
      phone: record.list() ?? [],
      home: [],
      desk: [],
      refused: () => false,
    }),
    revision: () => 0,
    onChange: none,
  }
}

describe("a week on the phone (RR13)", () => {
  it("reads the brief, answers a ticket, looks it over and sends the week home", async () => {
    const phone = ports()
    const { unmount } = render(<RustWeek ports={phone} />)
    await settle()

    // The brief: the week's code, its story, what it has to meet, the
    // tickets; never the invented company an earlier week carries (C2543).
    expect(
      screen.getByText(WORDS.briefTitle(QUILLMOSS_WEEK))
    ).toBeInTheDocument()
    expect(QUILLMOSS_WEEK.company?.name).toBeDefined()
    expect(
      screen.queryByText(QUILLMOSS_WEEK.company?.name ?? "")
    ).not.toBeInTheDocument()
    expect(screen.getByText(QUILLMOSS_WEEK.story)).toBeInTheDocument()
    expect(screen.getByText(WORDS.sla)).toBeInTheDocument()
    const [first, second] = QUILLMOSS_WEEK.tickets
    if (first === undefined || second === undefined) throw new Error("tickets")
    expect(
      screen.getByRole("button", {
        name: new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`),
      })
    ).toHaveTextContent(WORDS.standing.open)

    // A ticket: its speak-to points, its program, and rustc's result.
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    const card = screen.getByRole("region", { name: WORDS.cardOf(1, 3) })
    for (const { question: point } of first.forks) {
      expect(card).toHaveTextContent(point)
    }
    expect(card).toHaveTextContent(WORDS.silent("rustc"))
    expect(card).toHaveTextContent("7 ok")
    // A ticket home hasn't run says so, never guessing what rustc does.
    expect(
      document.querySelector(`[data-card="${second.id}"]`)
    ).toHaveTextContent(WORDS.noRunYet)

    // One take on it, tap to talk and tap to stop.
    fireEvent.click(takeButton(card))
    await settle(2_000)
    fireEvent.click(takeButton(card))
    await settle()

    press(WORDS.toReview)
    expect(screen.getByText(WORDS.review.kept)).toBeInTheDocument()
    expect(screen.getAllByText(WORDS.review.notSaid)).toHaveLength(2)
    press(WORDS.send(1))
    await settle()

    // Sent: each ticket with its take, or that it went unanswered; its
    // words show from the next opening, once the note has gone home.
    expect(screen.getByText(WORDS.sent.title(1, 3))).toBeInTheDocument()
    expect(screen.getByText(WORDS.sent.later)).toBeInTheDocument()
    expect(screen.getAllByText(WORDS.sent.notAnswered)).toHaveLength(2)
    unmount()
    // Opened while the phone still reads what home has: neither said to be
    // home's, nor only here (PO1).
    const unread = render(
      <RustWeek ports={{ ...phone, homeHolds: () => "unread" }} />
    )
    await settle()
    expect(
      screen.getByText(/1 of 3 answered\. Checking whether home has it\.$/)
    ).toBeInTheDocument()
    expect(screen.queryByText(/is on this phone/)).toBeNull()
    unread.unmount()
    // Home has had the send since (RR22).
    render(<RustWeek ports={{ ...phone, homeHolds: () => "held" }} />)
    await settle()
    // Still open: the brief, with what home has and where each ticket stands.
    expect(
      screen.getByText(/^Home has your send from .*: 1 of 3 answered\.$/)
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", {
        name: new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`),
      })
    ).toHaveTextContent(WORDS.standing.sent)
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    expect(
      screen.getByRole("region", { name: WORDS.cardOf(1, 3) })
    ).toHaveTextContent("It copies.")
  })

  it("stays open after a send: a skipped ticket answered and the week sent again", async () => {
    const storage = inMemoryStorage()
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    const sayOn = async (n: number): Promise<void> => {
      const card = screen.getByRole("region", { name: WORDS.cardOf(n, 3) })
      fireEvent.click(takeButton(card))
      await settle(2_000)
      fireEvent.click(takeButton(card))
      await settle()
    }
    const first = render(<RustWeek ports={ports(storage, simulated)} />)
    await settle()
    press(WORDS.toReviewOf(0, 3))
    press(WORDS.back)
    await sayOn(1)
    press(WORDS.back)
    // The whole ticket said: its own line and the count agree (TC1).
    const [ticket] = QUILLMOSS_WEEK.tickets
    const opens = new RegExp(
      `^${WORDS.ticketLabel(ticket?.id ?? "", ticket?.title ?? "")}`
    )
    const line = (): HTMLElement => screen.getByRole("button", { name: opens })
    expect(line()).toHaveTextContent(WORDS.standing.said)
    press(WORDS.toReviewOf(1, 3))
    press(WORDS.send(1))
    await settle()
    expect(
      screen.getByText(WORDS.sent.again(QUILLMOSS_WEEK))
    ).toBeInTheDocument()
    press(WORDS.backToWeek)
    expect(line()).toHaveTextContent(WORDS.standing.sent)
    // Not home's yet: on this phone, until home is in reach.
    expect(
      screen.getByText(/1 of 3 answered, is on this phone\./)
    ).toBeInTheDocument()
    first.unmount()

    render(<RustWeek ports={ports(storage, simulated)} />)
    await settle()
    const [, second] = QUILLMOSS_WEEK.tickets
    if (second === undefined) throw new Error("tickets")
    press(new RegExp(`^${WORDS.ticketLabel(second.id, second.title)}`))
    await sayOn(2)
    press(WORDS.back)
    press(opens)
    await sayOn(1)
    press(WORDS.back)
    expect(line()).toHaveTextContent(WORDS.standing.resaid)
    press(opens)
    press(WORDS.toReview)
    press(WORDS.sendAgain(2))
    await settle()
    expect(screen.getByText(WORDS.sent.title(2, 3))).toBeInTheDocument()
  })

  it("reads back what home had at the deadline, recording and sending nothing", async () => {
    const storage = inMemoryStorage()
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    const open = render(<RustWeek ports={ports(storage, simulated)} />)
    await settle()
    press(WORDS.toReviewOf(0, 3))
    press(WORDS.back)
    const card = screen.getByRole("region", { name: WORDS.cardOf(1, 3) })
    fireEvent.click(takeButton(card))
    await settle(2_000)
    fireEvent.click(takeButton(card))
    await settle()
    press(WORDS.toReview)
    press(WORDS.send(1))
    await settle()
    open.unmount()

    const after = Date.parse(QUILLMOSS_WEEK.due) + 60_000
    const onLate = vi.fn()
    const closedWith = (
      homeSent: SaysSent | undefined
    ): ReturnType<typeof render> =>
      render(
        <RustWeek
          ports={{
            ...ports(
              storage,
              simulated,
              () => after,
              () => "notHeld"
            ),
            onLate,
            ...(homeSent === undefined
              ? {}
              : { homeRecord: recordSaying(homeSent) }),
          }}
        />
      )
    let closed = closedWith(() => Promise.resolve({ kind: "none" }))
    await settle()
    // Home's record says it never had it: it didn't count, and it says so.
    expect(screen.getByText(WORDS.sent.title(0, 3))).toBeInTheDocument()
    expect(
      screen.getByText(/didn't reach home before the deadline/)
    ).toBeInTheDocument()
    expect(screen.getAllByText(WORDS.sent.notAnswered)).toHaveLength(3)
    // Heard once it is on the page (WL1, some-ui#4654), and only then.
    expect(onLate.mock.calls).toEqual([[weeksSent(storage).list()?.at(-1)]])
    onLate.mockClear()
    closed.unmount()

    // RR30, the S21's w46: the link's memory lost the send and home's
    // record couldn't be read. Nothing is said of home: no count, no "late".
    const unknown: SaysSent = () => Promise.resolve({ kind: "unknown" })
    for (const homeSent of [undefined, unknown]) {
      closed = closedWith(homeSent)
      await settle()
      expect(screen.queryByText(/didn't reach home/)).toBeNull()
      expect(screen.queryByText(WORDS.sent.title(0, 3))).toBeNull()
      expect(screen.getByText(/can't say what counted/)).toBeInTheDocument()
      expect(screen.getAllByText(WORDS.sent.notAnswered)).toHaveLength(2)
      closed.unmount()
    }

    // Home holds a send this phone didn't keep: named, nothing else claimed.
    closed = closedWith(() =>
      Promise.resolve({ kind: "sent", at: "2026-11-21T10:00:00.000Z" })
    )
    await settle()
    expect(screen.getByText(/isn't on this phone/)).toHaveTextContent(
      /Your send from .* is shown below/
    )
    expect(screen.queryByText(/didn't reach home/)).toBeNull()
    closed.unmount()

    // The link's memory lost it, and home's record says it holds that send.
    const sentAt = weeksSent(storage).list()?.[0]?.at
    expect(sentAt).toBeDefined()
    closed = closedWith(() =>
      Promise.resolve({ kind: "sent", at: sentAt ?? "" })
    )
    await settle()
    expect(screen.queryByText(/didn't reach home/)).toBeNull()
    expect(screen.getByText(WORDS.sent.title(1, 3))).toBeInTheDocument()
    expect(onLate).not.toHaveBeenCalled()
    closed.unmount()

    // A span started before the deadline, still running after it; and
    // home's record and the link's memory agree on the send.
    const running = workPorts(after)
    running.tracker.start({
      week: QUILLMOSS_WEEK.id,
      ticket: QUILLMOSS_WEEK.tickets[0]?.id ?? "",
      step: "read",
      exercise: null,
      points: [1],
    })
    render(
      <RustWeek
        ports={{
          ...ports(
            storage,
            simulated,
            () => after,
            () => "held"
          ),
          homeRecord: recordSaying(() =>
            Promise.resolve({ kind: "sent", at: sentAt ?? "" })
          ),
          work: running,
        }}
      />
    )
    await settle()
    expect(
      screen.getByText(WORDS.closed.title(QUILLMOSS_WEEK))
    ).toBeInTheDocument()
    // The week's time stays to read; nothing starts once it closed, but a
    // span still running is there to stop (RR26).
    expect(screen.getByText(TRACKER_WORDS.week.total(0, 0))).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: TRACKER_WORDS.start })
    ).toBeNull()
    expect(
      screen.getByRole("button", { name: TRACKER_WORDS.back })
    ).toBeInTheDocument()
    expect(screen.queryByText(/didn't reach home/)).toBeNull()
    expect(screen.getByText(WORDS.sent.title(1, 3))).toBeInTheDocument()
    expect(screen.getAllByText(WORDS.sent.notAnswered)).toHaveLength(2)
    for (const ticket of QUILLMOSS_WEEK.tickets) {
      for (const { question: point } of ticket.forks) {
        expect(screen.getAllByText(point).length).toBeGreaterThan(0)
      }
    }
    expect(screen.getByText("It copies.")).toBeInTheDocument()
    // Nothing records, deletes or sends.
    expect(
      screen.queryByRole("button", { name: new RegExp(WORDS.toReview) })
    ).toBeNull()
    expect(screen.queryByRole("button", { name: WORDS.paste.open })).toBeNull()
  })

  it("holds Send until a ticket is said", async () => {
    render(<RustWeek ports={ports()} />)
    await settle()
    press(WORDS.toReviewOf(0, 3))
    expect(screen.getByRole("button", { name: WORDS.send(0) })).toBeDisabled()
    expect(screen.getByText(WORDS.needs.nothing)).toBeInTheDocument()
  })

  it("pastes an error from your own code, keeps it, and says where it is kept", async () => {
    render(<RustWeek ports={ports()} />)
    await settle()
    press(WORDS.paste.open)
    fireEvent.change(screen.getByLabelText(WORDS.paste.label), {
      target: { value: "error[E0382]: borrow of moved value" },
    })
    press(WORDS.paste.keep)
    expect(screen.getByText(WORDS.paste.kept)).toBeInTheDocument()
    // Back on the brief.
    expect(
      screen.getByText(WORDS.briefTitle(QUILLMOSS_WEEK))
    ).toBeInTheDocument()
  })
})

/**
 * RR24 (#3248): a take per speak-to point, as the owner approved it (C680).
 * The point being answered is open with its take; every other point is one
 * line, opened by a tap; a point said shows as said, the others as not; a
 * ticket of more points than fit at a glance shows its filter; and the look
 * over names each point's take.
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

  it("opens one point at a time, records it alone, and names it in the look over", async () => {
    render(
      <RustWeek ports={{ ...ports(), week: withPoints(3), perPoint: true }} />
    )
    await settle()
    const [first] = QUILLMOSS_WEEK.tickets
    if (first === undefined) throw new Error("tickets")
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    // The ticket opens on its read (RR25); a /1 week has no academy.
    press(WORDS.flow.read.toVoice)
    expect(screen.getByText(WORDS.points.heading)).toBeInTheDocument()
    // Three points: no filter; point 1 open, 2 and 3 a line each.
    expect(
      screen.queryByRole("navigation", { name: WORDS.points.filter })
    ).toBeNull()
    expect(
      screen.getByRole("button", { name: WORDS.points.open(2, "point 2") })
    ).toHaveTextContent(WORDS.points.notSaid)

    // Point 2 opened by a tap, and said on its own.
    press(WORDS.points.open(2, "point 2"))
    const card = screen.getByRole("region", {
      name: `${first.id} · ${WORDS.flow.steps.voice}`,
    })
    fireEvent.click(takeButton(card))
    await settle(2_000)
    fireEvent.click(takeButton(card))
    await settle()
    press(WORDS.points.open(1, "point 1"))
    expect(
      screen.getByRole("button", { name: WORDS.points.open(2, "point 2") })
    ).toHaveTextContent(WORDS.points.said)
    expect(
      screen.getByText(WORDS.points.count(1, 3, false))
    ).toBeInTheDocument()

    press(WORDS.toReview)
    expect(
      screen.getByText(WORDS.points.label(first.id, 2, "point 2"))
    ).toBeInTheDocument()
    // A ticket's own take, never said, is not listed beside its points.
    expect(
      screen.queryByText(WORDS.ticketLabel(first.id, first.title))
    ).toBeNull()
  })

  it("says each point of a ticket said whole here is in that take, in the look over", async () => {
    const storage = inMemoryStorage()
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    const [first] = QUILLMOSS_WEEK.tickets
    if (first === undefined) throw new Error("tickets")
    // Said whole and sent, as before takes went point by point (RR24).
    const before = render(<RustWeek ports={ports(storage, simulated)} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    const card = screen.getByRole("region", { name: WORDS.cardOf(1, 3) })
    fireEvent.click(takeButton(card))
    await settle(2_000)
    fireEvent.click(takeButton(card))
    await settle()
    press(WORDS.toReview)
    press(WORDS.send(1))
    await settle()
    before.unmount()

    render(
      <RustWeek
        ports={{
          ...ports(storage, simulated),
          week: withPoints(3),
          perPoint: true,
        }}
      />
    )
    await settle()
    press(WORDS.toReviewOf(1, 3))
    expect(screen.getAllByText(WORDS.points.inWhole)).toHaveLength(3)
    expect(screen.queryByText(WORDS.closed.unplayable)).toBeNull()
  })

  it("sends home a take another phone's newer one stands over, and names no take here as home's (#4049)", async () => {
    const storage = inMemoryStorage()
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    const [first] = QUILLMOSS_WEEK.tickets
    if (first === undefined) throw new Error("tickets")
    const opens = new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`)
    const before = render(<RustWeek ports={ports(storage, simulated)} />)
    await settle()
    press(opens)
    const card = screen.getByRole("region", {
      name: WORDS.cardOf(1, 3),
    })
    fireEvent.click(takeButton(card))
    await settle(2_000)
    fireEvent.click(takeButton(card))
    await settle()
    before.unmount()
    // The week as home and this phone joined it: a newer take, said elsewhere.
    const at = new Date(Date.now() + 60_000).toISOString()
    weeksSent(storage).keep(() => [
      {
        week: QUILLMOSS_WEEK.id,
        at,
        answers: [{ ticket: first.id, take: "theirs", recordedAt: at }],
        passed: QUILLMOSS_WEEK.tickets.slice(1).map(({ id }) => id),
      },
    ])
    render(<RustWeek ports={ports(storage, simulated)} />)
    await settle()
    const line = (): HTMLElement => screen.getByRole("button", { name: opens })
    // The take here hasn't gone, though home has a newer one of its ticket.
    expect(line()).toHaveTextContent(WORDS.standing.resaid)
    press(opens)
    expect(screen.getByText(WORDS.home.elsewhere)).toBeInTheDocument()
    expect(screen.queryByText(WORDS.home.holds)).toBeNull()
    press(WORDS.toReview)
    press(WORDS.sendAgain(1))
    await settle()
    expect(
      simulated.store.getSnapshot().filter(({ waits }) => waits === true)
    ).toEqual([])
    expect(weeksSent(storage).list()?.at(-1)?.answers).toMatchObject([
      { ticket: first.id, take: "theirs" },
    ])
    expect(screen.getByText(WORDS.closed.unplayable)).toBeInTheDocument()
    press(WORDS.backToWeek)
    expect(line()).toHaveTextContent(WORDS.standing.sent)
  })

  it("reads each point of a ticket another phone answered whole as sent (#4049)", async () => {
    const storage = inMemoryStorage()
    const [first] = QUILLMOSS_WEEK.tickets
    if (first === undefined) throw new Error("tickets")
    const at = new Date(Date.now()).toISOString()
    weeksSent(storage).keep(() => [
      {
        week: QUILLMOSS_WEEK.id,
        at,
        answers: [{ ticket: first.id, take: "theirs", recordedAt: at }],
        passed: QUILLMOSS_WEEK.tickets.slice(1).map(({ id }) => id),
      },
    ])
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    render(
      <RustWeek
        ports={{
          ...ports(storage, simulated),
          week: withPoints(3),
          perPoint: true,
        }}
      />
    )
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    const toVoice = screen.queryByRole("button", {
      name: WORDS.flow.read.toVoice,
    })
    if (toVoice !== null) fireEvent.click(toVoice)
    expect(screen.queryByText(WORDS.points.notSaid)).toBeNull()
    screen.getByText(WORDS.points.count(3, 3, true))
  })

  it("never says a point another phone answered wasn't said: its card, the count and the look over (#4049)", async () => {
    const storage = inMemoryStorage()
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    const [first] = QUILLMOSS_WEEK.tickets
    if (first === undefined) throw new Error("tickets")
    const at = new Date(Date.now()).toISOString()
    weeksSent(storage).keep(() => [
      {
        week: QUILLMOSS_WEEK.id,
        at,
        answers: [
          { ticket: first.id, point: 2, take: "theirs", recordedAt: at },
        ],
        passed: QUILLMOSS_WEEK.tickets.slice(1).map(({ id }) => id),
      },
    ])
    render(
      <RustWeek
        ports={{
          ...ports(storage, simulated),
          week: withPoints(3),
          perPoint: true,
        }}
      />
    )
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    const toVoice = screen.queryByRole("button", {
      name: WORDS.flow.read.toVoice,
    })
    if (toVoice !== null) fireEvent.click(toVoice)
    expect(
      screen.getByRole("button", { name: WORDS.points.open(2, "point 2") })
    ).toHaveTextContent(WORDS.points.sent)
    screen.getByText(WORDS.points.count(1, 3, true))
    press(WORDS.back)
    press(WORDS.toReviewOf(1, 3))
    expect(screen.getAllByText(WORDS.closed.unplayable)).toHaveLength(1)
  })

  it("counts a ticket answered by several points once: Sent, the brief, and read back (TC1)", async () => {
    const storage = inMemoryStorage()
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    const phone = {
      ...ports(storage, simulated),
      week: withPoints(3),
      perPoint: true,
    }
    const { unmount } = render(<RustWeek ports={phone} />)
    await settle()
    const [first] = QUILLMOSS_WEEK.tickets
    if (first === undefined) throw new Error("tickets")
    const opens = new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`)
    /** Says point `n`, from the brief, and comes back to it. */
    const sayPoint = async (n: number): Promise<void> => {
      press(opens)
      const toVoice = screen.queryByRole("button", {
        name: WORDS.flow.read.toVoice,
      })
      if (toVoice !== null) fireEvent.click(toVoice)
      const open = screen.queryByRole("button", {
        name: WORDS.points.open(n, `point ${n}`),
      })
      if (open !== null) fireEvent.click(open)
      const card = screen.getByRole("region", {
        name: `${first.id} · ${WORDS.flow.steps.voice}`,
      })
      fireEvent.click(takeButton(card))
      await settle(2_000)
      fireEvent.click(takeButton(card))
      await settle()
      press(WORDS.back)
    }
    const stands = (as: TicketStanding): void => {
      expect(screen.getByRole("button", { name: opens })).toHaveTextContent(
        WORDS.standing[as]
      )
    }
    stands("open")
    await sayPoint(2)
    await sayPoint(3)
    stands("said")
    press(WORDS.toReviewOf(1, 3))
    press(WORDS.send(2))
    await settle()
    expect(screen.getByText(WORDS.sent.title(1, 3))).toBeInTheDocument()
    press(WORDS.backToWeek)
    stands("sent")
    expect(
      screen.getByText(/1 of 3 answered, is on this phone\./)
    ).toBeInTheDocument()
    unmount()

    // Home has it; then a point said again stands so, until sent.
    const near = render(
      <RustWeek ports={{ ...phone, homeHolds: () => "held" }} />
    )
    await settle()
    expect(
      screen.getByText(/^Home has your send from .*: 1 of 3 answered\.$/)
    ).toBeInTheDocument()
    await sayPoint(3)
    stands("resaid")
    near.unmount()

    const at = weeksSent(storage).list()?.[0]?.at ?? ""
    render(
      <RustWeek
        ports={{
          ...phone,
          now: () => Date.parse(QUILLMOSS_WEEK.due) + 60_000,
          homeRecord: recordSaying(() => Promise.resolve({ kind: "sent", at })),
        }}
      />
    )
    await settle()
    expect(
      screen.getByText(WORDS.closed.title(QUILLMOSS_WEEK))
    ).toBeInTheDocument()
    expect(screen.getByText(WORDS.sent.title(1, 3))).toBeInTheDocument()
  })

  it("shows the filter once a ticket has more points than fit at a glance", async () => {
    render(
      <RustWeek ports={{ ...ports(), week: withPoints(8), perPoint: true }} />
    )
    await settle()
    const [first] = QUILLMOSS_WEEK.tickets
    if (first === undefined) throw new Error("tickets")
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    press(WORDS.flow.read.toVoice)
    const filter = screen.getByRole("navigation", {
      name: WORDS.points.filter,
    })
    expect(filter).toHaveTextContent(`${WORDS.points.unsaid}8`)
    fireEvent.click(screen.getByRole("button", { name: /^Said/ }))
    // Nothing said yet, but the open point stays: its take is never hidden.
    expect(
      [...document.querySelectorAll("[data-point]")].map((li) =>
        li.getAttribute("data-point")
      )
    ).toEqual(["1"])
  })
})

/**
 * RR25 (#3249) and RR29 (#3257), as the owner approved the flow (C690): a
 * /2 ticket read with its constraints and forks, its academy worked and an
 * exercise ticked, then a pick at a fork beside its take. Each mark, tick
 * and pick is kept, and the week opens again where it was left.
 */
// jsdom has no layout, so nothing to scroll to.
Element.prototype.scrollIntoView = (): void => undefined

describe("a ticket's flow (RR25, RR29)", () => {
  const read = readWeek(TALLOWBROOK_WEEK_FILE)
  if (!read.ok) throw new Error("the /2 sample reads")
  const FLOWED: HeldWeek = { ...HELD, week: read.week, runs: {} }
  const FLOW = WORDS.flow
  const [first, second] = read.week.tickets
  if (first === undefined || second === undefined) throw new Error("tickets")

  it("shows what the desk measured of an exercise, with nothing to tick (RR43)", async () => {
    const at = Date.parse("2026-11-19T18:00:00Z")
    vi.setSystemTime(new Date(at))
    const work = workPorts(at)
    const measured = (
      exercise: number,
      seconds: number,
      isThrough: boolean
    ): DeskStretch => ({
      id: String(exercise),
      week: read.week.id,
      ticket: first.id,
      exercise,
      at: new Date(at - exercise * 3_600_000).toISOString(),
      seconds,
      done: isThrough,
    })
    const desk = [measured(1, 540, true), measured(2, 20, false)]
    render(
      <RustWeek
        ports={{
          ...ports(inMemoryStorage()),
          week: FLOWED,
          perPoint: true,
          work: {
            ...work,
            spansOf: (week) => ({ ...work.spansOf(week), desk }),
          },
        }}
      />
    )
    await settle()
    expect(
      screen.getByText(TRACKER_WORDS.week.total(560, 2))
    ).toBeInTheDocument()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    press(FLOW.read.toAcademy)
    expect(screen.getByText(FLOW.atDesk(2, 3))).toBeInTheDocument()
    expect(screen.getAllByText(FLOW.academy.notYet)).toHaveLength(1)
    const { desk: says } = TRACKER_WORDS
    const [through, worked] = [1, 2].map((n) =>
      screen.getByRole("button", {
        name: new RegExp(first.academy[n - 1]?.title ?? "none"),
      })
    )
    expect(through).toHaveTextContent(
      `${says.worked(540)} ${says.through}, ${says.throughSaid}`
    )
    // Worked, with no word on it not running clean.
    expect(worked).toHaveTextContent(says.worked(20))
    expect(worked).not.toHaveTextContent(says.through)
    press(new RegExp(first.academy[0]?.title ?? "none"))
    expect(
      screen.queryByRole("button", { name: FLOW.exercise.tick })
    ).toBeNull()
    // Its time opens the stretches it adds up (FG1).
    press(new RegExp(`${says.label}.*${says.length(540)}`))
    const stretches = within(screen.getByRole("dialog")).getAllByRole(
      "listitem"
    )
    expect(stretches).toHaveLength(1)
    expect(stretches[0]).toHaveTextContent("Nov 19, 9:00 AM")
    expect(stretches[0]).toHaveTextContent(says.exactly(540))
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    press(FLOW.exercise.back)
    // The academy counts as worked, so its way on isn't a skip.
    press(FLOW.academy.onward)
  })

  it("reads an academy passed by here as worked, once the desk worked it (RR43)", async () => {
    const at = Date.parse("2026-11-19T18:00:00Z")
    vi.setSystemTime(new Date(at))
    const work = workPorts(at)
    const storage = inMemoryStorage()
    const opened = async (
      desk: ReadonlyArray<DeskStretch>
    ): Promise<() => void> => {
      const { unmount } = render(
        <RustWeek
          ports={{
            ...ports(storage),
            week: FLOWED,
            perPoint: true,
            work: {
              ...work,
              spansOf: (week) => ({ ...work.spansOf(week), desk }),
            },
          }}
        />
      )
      await settle()
      press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
      return unmount
    }
    const academy = (): HTMLElement =>
      screen.getByRole("button", { name: new RegExp(`^${FLOW.steps.academy}`) })
    const unmount = await opened([])
    expect(screen.queryByText(TRACKER_WORDS.week.byItself)).toBeNull()
    press(FLOW.read.skip)
    expect(academy()).toHaveTextContent(FLOW.standing.skipped)
    unmount()
    await opened([
      {
        id: "d",
        week: read.week.id,
        ticket: first.id,
        exercise: 1,
        at: new Date(at).toISOString(),
        seconds: 540,
        done: true,
      },
    ])
    expect(academy()).not.toHaveTextContent(FLOW.standing.skipped)
    expect(academy()).toHaveTextContent(FLOW.standing.done)
    expect(academy()).toHaveTextContent(FLOW.atDesk(1, 3))
  })

  it("reads, works the academy, picks at a fork, and keeps each step", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const storage = inMemoryStorage()
    const phone = { ...ports(storage), week: FLOWED, perPoint: true }
    const { unmount } = render(<RustWeek ports={phone} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))

    // Read: the constraints by id, each fork's options, one recommended.
    const readPage = screen.getByRole("region", {
      name: `${first.id} · ${FLOW.steps.read}`,
    })
    expect(readPage).toHaveTextContent("S3")
    expect(readPage).toHaveTextContent("F2")
    expect(readPage).toHaveTextContent(FLOW.read.forkOf(1, 2))
    expect(readPage).toHaveTextContent(FLOW.read.notAll(3))
    expect(within(readPage).getAllByText(FLOW.read.recommended)).toHaveLength(2)
    press(FLOW.read.toAcademy)

    // Academy: three exercises, none worked; one opens, is ticked, closes.
    const academy = screen.getByRole("region", {
      name: `${first.id} · ${FLOW.steps.academy}`,
    })
    expect(within(academy).getAllByText(FLOW.academy.notYet)).toHaveLength(3)
    expect(
      screen.getByRole("button", { name: FLOW.academy.skip })
    ).toBeInTheDocument()
    press(new RegExp(first.academy[0]?.title ?? "none"))
    expect(screen.getByText(FLOW.exercise.tests(1, "B"))).toBeInTheDocument()
    press(FLOW.exercise.tick)
    expect(
      screen.getByRole("button", { name: FLOW.exercise.ticked })
    ).toBeDisabled()
    press(FLOW.exercise.back)
    expect(screen.getAllByText(FLOW.academy.atDesk)).toHaveLength(1)
    press(FLOW.academy.onward)

    // Voice: fork 1 picked; fork 2, left alone, goes with the recommended.
    const voice = screen.getByRole("region", {
      name: `${first.id} · ${FLOW.steps.voice}`,
    })
    const fork1 = within(voice).getByRole("group", {
      name: first.forks[0]?.question ?? "",
    })
    fireEvent.click(within(fork1).getAllByRole("button")[1]!)
    expect(within(fork1).getAllByRole("button")[1]).toHaveAttribute(
      "aria-pressed",
      "true"
    )
    expect(
      within(voice).getByRole("button", {
        name: WORDS.points.open(2, first.forks[1]?.question ?? ""),
      })
    ).toHaveTextContent(`${FLOW.voice.byDefault("A")} · ${FLOW.voice.notSaid}`)
    expect(voice).toHaveTextContent(FLOW.voice.mine(1, 2))

    // Kept, every one: read and academy gone through, the tick, the pick.
    expect(
      weekMarks(storage)
        .list()
        ?.map(({ step, mark }) => [step, mark])
    ).toEqual([
      ["read", "done"],
      ["academy", "done"],
    ])
    expect(weekTicks(storage).list()).toHaveLength(1)
    expect(
      weekPicks(storage)
        .list()
        ?.map(({ pick }) => pick)
    ).toEqual([{ kind: "option", option: "B" }])

    // Read and the academy gone through: ticked beside their names.
    const row = screen.getByRole("navigation", { name: FLOW.stepsOf(first.id) })
    expect(
      within(row).getByRole("button", {
        name: new RegExp(`^${FLOW.steps.read}\\s*, ${FLOW.doneSaid}$`),
      })
    ).toBeInTheDocument()

    // On to the next ticket: this voice is marked skipped, unsaid.
    press(FLOW.voice.next(second.id))
    expect(
      screen.getByRole("region", { name: `${second.id} · ${FLOW.steps.read}` })
    ).toBeInTheDocument()
    unmount()

    // Opened again, the brief's ticket opens where it was left.
    render(<RustWeek ports={phone} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    expect(
      screen.getByRole("region", { name: `${first.id} · ${FLOW.steps.read}` })
    ).toBeInTheDocument()
    // Every step of it marked, so it opens on its first; Next turns the line.
    press(/^Next page of steps/)
    expect(
      screen.getByRole("region", {
        name: `${first.id} · ${FLOW.steps.academy}`,
      })
    ).toBeInTheDocument()
  })

  it("shows a ticket's real code at its own lines, under where it is (RR32)", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const excerpt: CodeExcerpt = {
      repo: "server",
      commit: "1afd7030d2be8bc47f742b75a12198a0da6387c1",
      path: "apps/servers/file_host/src/handlers/clock.rs",
      lines: [96, 97],
      text: "pub(crate) async fn get_records() {\n\tlet records = all();",
    }
    const week = {
      ...read.week,
      tickets: [{ ...first, code: [excerpt] }, ...read.week.tickets.slice(1)],
    }
    const phone = {
      ...ports(inMemoryStorage()),
      week: { ...FLOWED, week },
      perPoint: true,
    }
    const { unmount } = render(<RustWeek ports={phone} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    const readPage = screen.getByRole("region", {
      name: `${first.id} · ${FLOW.steps.read}`,
    })
    const where = FLOW.code.where(
      excerpt.repo,
      excerpt.path,
      excerpt.lines,
      excerpt.commit
    )
    expect(within(readPage).getByText(FLOW.code.head)).toBeInTheDocument()
    const card = within(readPage).getByRole("figure", { name: where })
    expect(card).toHaveTextContent("get_records")
    // Numbered from the file's own line, as GitHub and an editor count them.
    expect(
      [...card.querySelectorAll("[data-code-gutter]")].map((line) =>
        line.getAttribute("data-code-gutter")
      )
    ).toEqual(["96", "97"])
    unmount()
  })

  it("copies a piece of real code's command for the box from its bubble (RR37)", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const excerpt: CodeExcerpt = {
      repo: "server",
      commit: "1afd7030d2be8bc47f742b75a12198a0da6387c1",
      path: "apps/servers/file_host/src/handlers/clock.rs",
      lines: [96, 97],
      text: "pub(crate) async fn get_records() {\n\tlet records = all();",
    }
    const week = {
      ...read.week,
      tickets: [{ ...first, code: [excerpt] }, ...read.week.tickets.slice(1)],
    }
    const copied: Array<string> = []
    const phone = {
      ...ports(inMemoryStorage()),
      week: { ...FLOWED, week },
      perPoint: true,
      copy: (text: string): Promise<void> => {
        copied.push(text)
        return Promise.resolve()
      },
    }
    const { unmount } = render(<RustWeek ports={phone} />)
    await settle()
    // The brief clears other weeks' code from the box, keeping this week's (#4117).
    fireEvent.click(
      screen.getByRole("button", { name: FLOW.commands.openClear })
    )
    fireEvent.click(
      screen.getByRole("button", {
        name: `${FLOW.commands.copy}: ${FLOW.commands.does.clearCheckouts}`,
      })
    )
    await settle()
    expect(copied.splice(0)).toEqual([
      expect.stringContaining(
        `! -name '${excerpt.repo}@${excerpt.commit.slice(0, 12)}'`
      ),
    ])
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    const readPage = screen.getByRole("region", {
      name: `${first.id} · ${FLOW.steps.read}`,
    })
    fireEvent.click(
      within(readPage).getByRole("button", { name: FLOW.commands.open })
    )
    fireEvent.click(
      screen.getByRole("button", {
        name: `${FLOW.commands.copy}: ${FLOW.commands.does.openCode}`,
      })
    )
    await settle()
    expect(copied).toHaveLength(1)
    expect(copied[0]).toContain(`fetch -q origin ${excerpt.commit}`)
    expect(copied[0]).toMatch(
      /&& vim \+96 "\$rr_w"\/'apps\/servers\/file_host\/src\/handlers\/clock\.rs'$/
    )
    expect(screen.getByText(FLOW.commands.copied)).toBeInTheDocument()
    unmount()
  })

  it("opens a tour along the code and a what-if, with its run folded and its commands (RR38)", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const code: CodeExcerpt = {
      repo: "some-ui",
      commit: "1afd7030d2be8bc47f742b75a12198a0da6387c1",
      path: "oxlint.config.ts",
      lines: [1, 2],
      text: "export default {\n  rules: {},",
    }
    const shared = {
      why: "Why it is so.",
      forks: [1],
      tests: [{ fork: 1, option: "A" }],
      keywords: ["Oxlint"],
      clarity: ["What did it cost?"],
    }
    const academy = [
      {
        kind: "tour" as const,
        title: "Why lint runs on Oxlint",
        ...shared,
        decision: "#3854",
        stops: [{ says: "Every rule, in one place.", code }],
      },
      {
        kind: "whatIf" as const,
        title: "Drop the stale guard",
        ...shared,
        name: "no-stale-guard",
        repo: "some-ui" as const,
        base: code.commit,
        patch: "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n",
        question: "What if a late copy answer weren't stale?",
        run: "pnpm exec vitest run x",
        ran: { status: 1, tail: "1 failed" },
      },
      ...first.academy,
    ]
    const week = {
      ...read.week,
      tickets: [{ ...first, academy }, ...read.week.tickets.slice(1)],
    }
    const copied: Array<string> = []
    const phone = {
      ...ports(inMemoryStorage()),
      week: { ...FLOWED, week },
      perPoint: true,
      copy: (text: string): Promise<void> => {
        copied.push(text)
        return Promise.resolve()
      },
    }
    const { unmount } = render(<RustWeek ports={phone} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    press(FLOW.read.toAcademy)
    expect(
      screen.getByText(FLOW.academy.head(1, "1", "tour"))
    ).toBeInTheDocument()
    press(/Why lint runs on Oxlint/)
    expect(
      screen.getByText(FLOW.exercise.tour.decisionName("#3854"))
    ).toBeInTheDocument()
    expect(screen.getByText("Every rule, in one place.")).toBeInTheDocument()
    press(FLOW.exercise.back)
    press(/Drop the stale guard/)
    expect(
      screen.getByText("What if a late copy answer weren't stale?")
    ).toBeInTheDocument()
    // What the routine's run did is there, folded until the owner opens it.
    const ran = screen.getByText(FLOW.exercise.whatIf.status(1))
    expect(ran.closest("details")).not.toHaveAttribute("open")
    fireEvent.click(screen.getByRole("button", { name: FLOW.commands.open }))
    fireEvent.click(
      screen.getByRole("button", {
        name: `${FLOW.commands.copy}: ${FLOW.commands.does.runWhatIf}`,
      })
    )
    await settle()
    expect(copied[0]).toContain(`-b 'academy/${week.id}/no-stale-guard'`)
    expect(copied[0]).toMatch(/&& \{\npnpm exec vitest run x\n\}$/)
    unmount()
  })

  it("opens each reading from its place, in the app, and comes back (RR39, RR40)", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const url =
      "https://doc.rust-lang.org/reference/types/closure.html#capture-modes"
    const reading = {
      source: "rust-reference" as const,
      part: "The four modes",
      why: "Each option rests on one of them.",
      minutes: 2,
      url,
    }
    const readings: NonNullable<Week["tickets"][number]["readings"]> = [
      {
        ...reading,
        for: { kind: "ticket" },
        what: "On the ticket",
        chapter: "t-1",
      },
      {
        ...reading,
        for: { kind: "fork", fork: 2 },
        what: "On fork 2",
        chapter: "t-2",
      },
      {
        ...reading,
        for: { kind: "academy", item: 1 },
        what: "On item 1",
        chapter: "t-3",
      },
    ]
    const week = {
      ...read.week,
      tickets: [{ ...first, readings }, ...read.week.tickets.slice(1)],
    }
    // Published without the last, as while a folded-in ticket's is on its way.
    const body = readingsFile(
      week.id,
      ["t-1", "t-2"].map((id) => ({
        id,
        what: id,
        passage: [
          { kind: "text", text: `The passage of ${id}.`, depth: 0 },
          { kind: "item", mark: "1.", text: "Its first item.", depth: 0 },
          { kind: "code", code: "let c = 1;", depth: 1 },
        ],
        credit: "Whose it is.",
        url,
        plain: [`What ${id} says.`],
      }))
    )
    const askReadings = vi.fn<AskReadings>(() =>
      Promise.resolve({ kind: "file", body })
    )
    const phone = {
      ...ports(inMemoryStorage()),
      week: { ...FLOWED, week },
      perPoint: true,
      askReadings,
    }
    const { unmount } = render(<RustWeek ports={phone} />)
    await settle()
    const asked = askReadings.mock.calls.length
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    expect(screen.queryByText("On item 1")).toBeNull()
    press(/^On fork 2/)
    expect(screen.getByText("The passage of t-2.")).toBeInTheDocument()
    expect(screen.getByText("What t-2 says.")).toBeInTheDocument()
    expect(screen.getByText("Whose it is.")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: FLOW.readings.source })
    ).toHaveAttribute("href", url)
    // The step gives way whole, and is as it was on the way back.
    expect(screen.queryByText(FLOW.read.toAcademy)).toBeNull()
    press(FLOW.readings.back(first.id))
    expect(screen.getByRole("button", { name: /^On fork 2/ })).toHaveFocus()
    press(FLOW.read.toAcademy)
    press(new RegExp(first.academy[0]?.title.slice(0, 12) ?? ""))
    // Opening one this phone lacks asks again by itself, as Try again does.
    press(/^On item 1/)
    await settle()
    expect(screen.getByText(FLOW.readings.missed)).toBeInTheDocument()
    expect(askReadings.mock.calls.length).toBe(asked + 1)
    press(FLOW.readings.askAgain)
    await settle()
    expect(askReadings.mock.calls.length).toBe(asked + 2)
    press(FLOW.readings.back(first.id))
    expect(screen.getByText(FLOW.exercise.clarity)).toBeInTheDocument()
    unmount()
  })

  it("shows no code section on a ticket that reads none", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const phone = { ...ports(inMemoryStorage()), week: FLOWED, perPoint: true }
    const { unmount } = render(<RustWeek ports={phone} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    expect(screen.queryByText(FLOW.code.head)).toBeNull()
    unmount()
  })

  it("copies a ticket for any chat, and asks what it was worked through with (RR35)", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const copied: Array<string> = []
    const phone = {
      ...ports(inMemoryStorage()),
      week: FLOWED,
      perPoint: true,
      copy: (text: string): Promise<void> => {
        copied.push(text)
        return Promise.resolve()
      },
    }
    const { unmount } = render(<RustWeek ports={phone} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    const readPage = screen.getByRole("region", {
      name: `${first.id} · ${FLOW.steps.read}`,
    })
    const partner = within(readPage).getByRole("region", {
      name: FLOW.partner.heading,
    })
    const gemini = (): HTMLElement =>
      within(partner).getByRole("button", { name: FLOW.partner.with.gemini })
    // The choices are there before any copy, waiting on one.
    expect(within(partner).getByText(FLOW.partner.back)).toBeInTheDocument()
    expect(gemini()).toBeDisabled()
    fireEvent.click(
      within(partner).getByRole("button", { name: FLOW.partner.copy })
    )
    await settle()
    expect(copied[0]).toContain(`# Rust Rounds: ${first.id}`)
    expect(screen.getByText(FLOW.partner.copied)).toBeInTheDocument()
    expect(gemini()).toBeEnabled()
    fireEvent.click(gemini())
    await settle()
    expect(
      screen.getByText(FLOW.partner.cameBack("gemini"))
    ).toBeInTheDocument()
    expect(gemini()).toHaveAttribute("aria-pressed", "true")
    unmount()
  })

  it("offers no copy for a chat where home doesn't keep the hand-offs", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const phone = { ...ports(inMemoryStorage()), week: FLOWED, perPoint: true }
    const { unmount } = render(<RustWeek ports={phone} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    expect(screen.queryByText(FLOW.partner.heading)).toBeNull()
    unmount()
  })

  it("says a mark it couldn't keep over the look over it opens", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const kept = inMemoryStorage()
    let refuse = false
    const storage: KeyedStorage = {
      ...kept,
      getItem: (key) => kept.getItem(key),
      removeItem: (key) => kept.removeItem(key),
      setItem: (key, value) => {
        if (refuse && key.endsWith("week-marks")) throw new Error("full")
        kept.setItem(key, value)
      },
    }
    render(
      <RustWeek ports={{ ...ports(), storage, week: FLOWED, perPoint: true }} />
    )
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    press(FLOW.read.skip)
    refuse = true
    press(WORDS.toReview)
    // The look over opens, and the mark that wasn't kept is said over it.
    expect(screen.getByText(WORDS.review.kept)).toBeInTheDocument()
    expect(screen.getByText(FLOW.notKept)).toBeInTheDocument()
  })

  it("passes the academy by from the read, and says so in the step row", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const storage = inMemoryStorage()
    render(
      <RustWeek ports={{ ...ports(storage), week: FLOWED, perPoint: true }} />
    )
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(second.id, second.title)}`))
    press(FLOW.read.skip)
    expect(
      screen.getByRole("region", { name: `${second.id} · ${FLOW.steps.voice}` })
    ).toBeInTheDocument()
    const row = screen.getByRole("navigation", {
      name: FLOW.stepsOf(second.id),
    })
    expect(row).toHaveTextContent(FLOW.standing.skipped)
    expect(
      weekMarks(storage)
        .list()
        ?.map(({ step, mark }) => [step, mark])
    ).toEqual([
      ["read", "done"],
      ["academy", "skipped"],
    ])
  })
})

/**
 * Any part counts (RR33, #4055): one point said is kept by "Stop here, keep
 * it", which says nothing is late over what was sent; what's in the way is
 * said at the step it is about, goes home and is said so over the screen.
 */
describe("any part counts (RR33)", () => {
  const read = readWeek(TALLOWBROOK_WEEK_FILE)
  if (!read.ok) throw new Error("the /2 sample reads")
  const FLOWED: HeldWeek = { ...HELD, week: read.week, runs: {} }
  const FLOW = WORDS.flow
  const [, second] = read.week.tickets
  if (second === undefined) throw new Error("tickets")

  it("keeps one point said with Stop here, and says nothing is late", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const storage = inMemoryStorage()
    render(
      <RustWeek ports={{ ...ports(storage), week: FLOWED, perPoint: true }} />
    )
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(second.id, second.title)}`))
    // Nothing said yet: nothing to keep, so nothing offers to.
    expect(
      screen.queryByRole("button", { name: FLOW.stopHere })
    ).not.toBeInTheDocument()
    press(FLOW.read.skip)
    const voice = screen.getByRole("region", {
      name: `${second.id} · ${FLOW.steps.voice}`,
    })
    fireEvent.click(takeButton(voice))
    await settle(2_000)
    fireEvent.click(takeButton(voice))
    await settle()
    press(FLOW.stopHere)
    await settle()
    expect(screen.getByText(FLOW.keptHere(read.week))).toBeInTheDocument()
    const [sent] = weeksSent(storage).list() ?? []
    expect(sent?.answers).toEqual([
      expect.objectContaining({ ticket: second.id, point: 1 }),
    ])
  })

  it("says what's in the way at the step it is about, where home keeps it", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    render(
      <RustWeek
        ports={{
          ...ports(inMemoryStorage(), simulated),
          week: FLOWED,
          perPoint: true,
          friction: true,
        }}
      />
    )
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(second.id, second.title)}`))
    const inTheWay = screen.getByRole("region", {
      name: FLOW.inTheWay.heading,
    })
    fireEvent.click(takeButton(inTheWay))
    await settle(2_000)
    // While it records, nothing on the step moves the line from under it.
    expect(
      screen.queryByRole("button", { name: FLOW.read.skip })
    ).not.toBeInTheDocument()
    fireEvent.click(takeButton(inTheWay))
    await settle()
    expect(screen.getByText(FLOW.said.kept)).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: FLOW.read.skip })
    ).toBeInTheDocument()
    // Still at the read, and the take gone home under its own purpose.
    expect(
      screen.getByRole("region", { name: `${second.id} · ${FLOW.steps.read}` })
    ).toBeInTheDocument()
    expect(
      simulated.store
        .getSnapshot()
        .map(({ answers, waits }) => [answers, waits])
    ).toEqual([[`${read.week.id}:${second.id}:read:friction`, undefined]])
  })

  it("says each thought on a reading as its own take, over the text, and sends it home at once (RR40)", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    const [first] = read.week.tickets
    if (first === undefined) throw new Error("the week holds no ticket")
    const readings = ["One", "Two"].map((what, i) => ({
      for: { kind: "ticket" as const },
      source: "std" as const,
      what,
      part: "The start",
      why: "It's what the options rest on.",
      minutes: 1,
      url: "https://doc.rust-lang.org/std/",
      chapter: `t-${i + 1}`,
    }))
    const week = {
      ...read.week,
      tickets: [{ ...first, readings }, ...read.week.tickets.slice(1)],
    }
    const phone = {
      ...ports(inMemoryStorage(), simulated),
      week: { ...FLOWED, week },
      perPoint: true,
    }
    const open = async (what: string): Promise<void> => {
      press(new RegExp(`^${what}`))
      await settle()
    }
    // A build whose home keeps none offers none.
    const without = render(<RustWeek ports={phone} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    await open("Two")
    expect(screen.queryByRole("button", { name: FLOW.readings.say })).toBeNull()
    without.unmount()

    render(<RustWeek ports={{ ...phone, reflections: true }} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    await open("Two")
    const back = (): HTMLElement =>
      screen.getByRole("button", { name: FLOW.readings.back(first.id) })
    for (const say of [FLOW.readings.say, FLOW.readings.sayAgain]) {
      press(say)
      await settle(2_000)
      // It records over the reading, which stays as it was.
      expect(screen.getByRole("heading", { name: "Two" })).toBeInTheDocument()
      expect(back()).toBeDisabled()
      // What was said of the one before is gone with it.
      expect(screen.queryByText(FLOW.said.kept)).toBeNull()
      press(TAKE_WORDS.buttonLabel.recording)
      await settle()
      expect(screen.getByText(FLOW.said.kept)).toBeInTheDocument()
      expect(back()).toBeEnabled()
    }
    const said = simulated.store.getSnapshot()
    expect(said.map(({ waits }) => waits)).toEqual([undefined, undefined])
    const lines = said.map(({ answers }) => answers)
    expect(new Set(lines).size).toBe(2)
    for (const line of lines)
      expect(line).toMatch(
        new RegExp(`^${week.id}:${first.id}:reading:2:2026-11-19T18:`)
      )
    const list = (): HTMLElement | null =>
      screen.queryByRole("region", { name: FLOW.readings.reflections })
    // Both stand under it, neither as an earlier version of the other.
    expect(list()?.querySelectorAll("li")).toHaveLength(2)
    expect(list()?.querySelector("details")).toBeNull()
    // Another reading lists none of them.
    fireEvent.click(back())
    await open("One")
    expect(list()).toBeNull()
  })

  it("asks for a reply to each thought once, and shows it under the thought, last week's on the brief (RR40)", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const [first] = read.week.tickets
    if (first === undefined) throw new Error("the week holds no ticket")
    const weekOf = (id: string, what: string, opens: string): HeldWeek => ({
      ...FLOWED,
      week: {
        ...read.week,
        id,
        opens,
        tickets: [
          {
            ...first,
            readings: [
              {
                for: { kind: "ticket" },
                source: "std",
                what,
                part: "The start",
                why: "It's what the options rest on.",
                minutes: 1,
                url: "https://doc.rust-lang.org/std/",
                chapter: "t-1",
              },
            ],
          },
          ...read.week.tickets.slice(1),
        ],
      },
    })
    const week = weekOf(read.week.id, "This one", read.week.opens)
    const lastWeek = weekOf(
      "2026-w46",
      "The last one",
      "2026-11-09T00:00:00-08:00"
    )
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    const storage = inMemoryStorage()
    const answers = new Map<string, object>()
    const home = vi.fn((id: string) =>
      Promise.resolve({
        kind: "read" as const,
        body: {
          week: id,
          replies: [...answers]
            .filter(([ref]) => ref.startsWith(id))
            .map(([ref, came]) => ({
              ref,
              at: "2026-11-20T14:00:00Z",
              ...came,
            })),
        },
      })
    )
    const asked: Array<RustAskBody> = []
    const phone = {
      ...ports(storage, simulated),
      week,
      lastWeek,
      perPoint: true,
      reflections: true,
      askRoutine: (ask: RustAskBody): boolean => {
        asked.push(ask)
        return roundAsks(storage).add(ask)
      },
      askReplies: home,
    }
    const openReading = async (): Promise<void> => {
      press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
      await settle()
      press(/^This one/)
      await settle()
    }
    const say = async (name: string): Promise<void> => {
      press(name)
      await settle(2_000)
      press(TAKE_WORDS.buttonLabel.recording)
      await settle()
    }
    const opened = render(<RustWeek ports={phone} />)
    await settle()
    // Nothing said yet: home isn't asked.
    expect(home).not.toHaveBeenCalled()
    await openReading()
    await say(FLOW.readings.say)
    await say(FLOW.readings.sayAgain)
    const lines = simulated.store.getSnapshot().map(({ answers: on }) => on)
    expect(asked.map(({ ask, ref }) => [ask, ref]).sort()).toEqual(
      lines.map((on) => ["reading", on]).sort()
    )
    expect(asked.every(({ due }) => due === "2026-11-20T14:00:00.000Z")).toBe(
      true
    )
    expect(screen.getAllByText(FLOW.readings.replyComes)).toHaveLength(2)
    // Its card holds the line a reply's word will take (HS1).
    press(FLOW.readings.back(first.id))
    await settle()
    expect(screen.getByText(FLOW.readings.card.comes)).toBeInTheDocument()
    opened.unmount()

    // The next morning: one replied to, one home couldn't make out.
    const [one = "", two = ""] = lines
    answers.set(one, {
      outcome: "replied",
      reply: ["Yes: `drop` ends it.", "Then it's free."],
    })
    answers.set(two, { outcome: "refused" })
    const next = render(<RustWeek ports={phone} />)
    await settle()
    expect(asked).toHaveLength(2)
    expect(home.mock.calls).toEqual([[week.week.id]])
    press(new RegExp(`^${WORDS.ticketLabel(first.id, first.title)}`))
    await settle()
    expect(screen.getByText(FLOW.readings.card.replied)).toBeInTheDocument()
    press(/^This one/)
    await settle()
    expect(
      screen.getByRole("heading", { name: FLOW.readings.reply }).parentElement
    ).toHaveTextContent("Yes: drop ends it.Then it's free.")
    expect(screen.getByText(FLOW.readings.noReply)).toBeInTheDocument()
    expect(screen.queryByText(FLOW.readings.replyComes)).toBeNull()
    // Every thought answered: home isn't asked again.
    expect(home).toHaveBeenCalledOnce()
    next.unmount()

    // A third, the screen left while it was said: kept, let go and asked
    // about all the same.
    const left = render(<RustWeek ports={phone} />)
    await settle()
    await openReading()
    press(FLOW.readings.sayAgain)
    await settle(2_000)
    left.unmount()
    await settle(2_000)
    expect(simulated.store.getSnapshot()).toHaveLength(3)
    expect(asked).toHaveLength(3)
    expect(lines).not.toContain(asked[2]?.ref)

    // Home is asked for it once its record of the week has answered: the
    // link runs one request at a time.
    home.mockClear()
    let answerRecord = (_said: HomeWeekRecord): void => undefined
    const record = new Promise<HomeWeekRecord>((resolve) => {
      answerRecord = resolve
    })
    const page = simulatedPage()
    const busy = render(
      <RustWeek
        ports={{
          ...phone,
          opening: true,
          week: {
            ...week,
            week: { ...week.week, opening: openingOfWeek(week.week.id) },
          },
          homeRecord: () => record,
          onVisibility: page.watch,
        }}
      />
    )
    await settle()
    expect(home).not.toHaveBeenCalled()
    answerRecord({ sent: { kind: "unknown" }, opening: OPENING_UNKNOWN })
    await settle()
    expect(home).toHaveBeenCalledOnce()
    // It waits still: asked again as the app comes back in view, never as
    // it leaves, and not once the screen is gone.
    page.hide()
    await settle()
    expect(home).toHaveBeenCalledOnce()
    page.show()
    await settle()
    expect(home).toHaveBeenCalledTimes(2)
    busy.unmount()
    page.hide()
    page.show()
    await settle()
    expect(home).toHaveBeenCalledTimes(2)

    // Closed, with no new week open yet, it shows its own.
    const closed = render(
      <RustWeek
        ports={{
          ...phone,
          now: () => Date.parse(week.week.due) + 60_000,
        }}
      />
    )
    await settle()
    expect(
      screen.getByText(FLOW.readings.thisWeek).closest("details")
    ).toHaveTextContent("Then it's free.")
    closed.unmount()

    // A week on, they are the last week's, on the open one's brief.
    render(
      <RustWeek
        ports={{
          ...phone,
          week: weekOf("2026-w48", "Next", "2026-11-23T00:00:00-08:00"),
          lastWeek: week,
        }}
      />
    )
    await settle()
    const kept = screen.getByText(FLOW.readings.lastWeek).closest("details")
    expect(kept).toHaveTextContent("Then it's free.")
    expect(kept).toHaveTextContent(FLOW.readings.repliesHere(1))
    expect(kept).toHaveTextContent(FLOW.readings.noReplyClosed)
    expect(kept).not.toHaveTextContent(FLOW.readings.noReply)
  })

  it("says a focus, sends it home at once, and asks the routine for the cadence picked (RR34)", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    const asked: Array<RustAskBody> = []
    render(
      <RustWeek
        ports={{
          ...ports(inMemoryStorage(), simulated),
          week: FLOWED,
          perPoint: true,
          focus: true,
          askRoutine: (ask) => {
            asked.push(ask)
            return true
          },
        }}
      />
    )
    await settle()
    press(WORDS.focus.open)
    const fold = screen.getByRole("button", { name: WORDS.focus.fold })
    expect(fold).toBeDisabled()
    // A cadence alone folds nothing in: the focus is said first.
    press(WORDS.focus.cadence.tomorrow)
    expect(fold).toBeDisabled()
    const say = screen.getByRole("region", { name: WORDS.focus.say })
    fireEvent.click(takeButton(say))
    await settle(2_000)
    fireEvent.click(takeButton(say))
    await settle()
    // Gone home as soon as it ended, under its own purpose.
    const line = `${read.week.id}:FOCUS:2026-11-19T18:00:00.000Z`
    expect(
      simulated.store
        .getSnapshot()
        .map(({ answers, waits }) => [answers, waits])
    ).toEqual([[line, undefined]])
    // Said, with a cadence picked: Fold it in is there to tap.
    expect(fold).toBeEnabled()
    press(WORDS.focus.cadence.in6h)
    press(WORDS.focus.fold)
    await settle()
    expect(asked).toEqual([
      // Asked when Fold it in was tapped, two seconds on, and due six
      // hours after that; about the focus said when the screen opened.
      {
        stamp: "rust-20261119T180002000Z",
        ask: "focus",
        due: "2026-11-20T00:00:02.000Z",
        ref: line,
      },
    ])
    expect(screen.getByText(WORDS.focus.asked)).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: WORDS.focus.open })
    ).toBeInTheDocument()
  })

  it("asks nothing of a focus Monday's routine folds in", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const simulated = simulatedPattern({
      options: { ...ONE_TAKE, send: "on-confirm" },
    })
    const askRoutine = vi.fn(() => true)
    render(
      <RustWeek
        ports={{
          ...ports(inMemoryStorage(), simulated),
          week: FLOWED,
          perPoint: true,
          focus: true,
          askRoutine,
        }}
      />
    )
    await settle()
    press(WORDS.focus.open)
    const say = screen.getByRole("region", { name: WORDS.focus.say })
    fireEvent.click(takeButton(say))
    await settle(2_000)
    fireEvent.click(takeButton(say))
    await settle()
    press(WORDS.focus.cadence.monday)
    press(WORDS.focus.fold)
    await settle()
    expect(askRoutine).not.toHaveBeenCalled()
    expect(screen.getByText(WORDS.focus.monday)).toBeInTheDocument()
  })

  it("offers no focus where home doesn't keep it, nor where nothing keeps its ask", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const { unmount } = render(
      <RustWeek ports={{ ...ports(), week: FLOWED, perPoint: true }} />
    )
    await settle()
    expect(
      screen.queryByRole("button", { name: WORDS.focus.open })
    ).not.toBeInTheDocument()
    unmount()
    render(
      <RustWeek
        ports={{ ...ports(), week: FLOWED, perPoint: true, focus: true }}
      />
    )
    await settle()
    expect(
      screen.queryByRole("button", { name: WORDS.focus.open })
    ).not.toBeInTheDocument()
  })

  it("offers nothing of what's in the way where home doesn't keep it", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    render(<RustWeek ports={{ ...ports(), week: FLOWED, perPoint: true }} />)
    await settle()
    press(new RegExp(`^${WORDS.ticketLabel(second.id, second.title)}`))
    expect(
      screen.queryByRole("region", { name: FLOW.inTheWay.heading })
    ).not.toBeInTheDocument()
  })
})

/**
 * #3269, part 2: the opening first in the flow, one question a page. Which
 * take is in place is home's to say: "not known yet" until home's record
 * answers. With home's take, the page says when, which week and how long,
 * plays it from home, and offers Use this one and Record again; a
 * recording ends with Stop, and the earlier take stays on home.
 */
describe("the week's opening (#3269)", () => {
  const read = readWeek(TALLOWBROOK_WEEK_FILE)
  if (!read.ok) throw new Error("the /2 sample reads")
  const OPENED: HeldWeek = {
    ...HELD,
    week: { ...read.week, opening: openingOfWeek(TALLOWBROOK_WEEK_FILE.id) },
    runs: {},
  }
  const OPENING = WORDS.flow.opening
  const [ask1, ask2] = openingOfWeek(TALLOWBROOK_WEEK_FILE.id).exchanges.map(
    ({ ask }) => ask
  )
  const LAST_WEEK = {
    n: 1,
    take: "note-w46",
    recordedAt: "2026-11-12T21:40:00.000Z",
    week: "2026-w46",
    version: 1,
    ms: 24_000,
  }

  it("says not known yet until home answers, then offers its take to use or record again", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    let answer: (record: HomeWeekRecord) => void = () => undefined
    const asked = new Promise<HomeWeekRecord>((resolve) => {
      answer = resolve
    })
    const homeAudio = vi.fn(() =>
      Promise.resolve(new Blob(["a"], { type: "audio/webm" }))
    )
    const stopped = vi.fn()
    const play = vi.fn((): Playback => ({
      ended: new Promise<void>(() => undefined),
      stop: stopped,
    }))
    const phone: RustWeekPorts = {
      ...ports(),
      week: OPENED,
      perPoint: true,
      opening: true,
      homeRecord: () => asked,
      homeAudio,
      player: { play },
    }
    render(<RustWeek ports={phone} />)
    await settle()
    press(new RegExp(`^${OPENING.title}`))
    const page = (): HTMLElement =>
      screen.getByRole("region", { name: OPENING.questionOf(1, 3) })
    expect(page()).toHaveTextContent(ask1 ?? "")
    expect(page()).toHaveTextContent(OPENING.unknown)
    expect(screen.queryByRole("button", { name: OPENING.use })).toBeNull()

    await act(async () => {
      answer({
        sent: { kind: "none" },
        opening: { kind: "known", takes: [LAST_WEEK] },
      })
      await asked
    })
    expect(page()).toHaveTextContent("in week 46 · 0:24")
    expect(page()).toHaveTextContent(OPENING.keepsEarlier)
    expect(
      screen.getByRole("button", { name: OPENING.use })
    ).toBeInTheDocument()
    expect(takeButton(page())).toHaveTextContent(OPENING.again)

    // Played from home, by the take's id.
    press(OPENING.play)
    await settle()
    expect(homeAudio).toHaveBeenCalledWith("note-w46")
    expect(play).toHaveBeenCalledTimes(1)
    expect(
      screen.getByRole("button", { name: OPENING.stop })
    ).toBeInTheDocument()

    // Recording again stops it first, so the old answer never plays into
    // the new take; the take is let go, and nothing else changes.
    fireEvent.click(takeButton(page()))
    expect(stopped).toHaveBeenCalledTimes(1)
    fireEvent.click(takeButton(page()))
    await settle()

    // Use this one: on to the next question.
    press(OPENING.use)
    expect(
      screen.getByRole("region", { name: OPENING.questionOf(2, 3) })
    ).toHaveTextContent(ask2 ?? "")
  })

  it("records an answer through the teleprompter and ends it with Stop", async () => {
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"))
    const phone: RustWeekPorts = {
      ...ports(),
      week: OPENED,
      perPoint: true,
      opening: true,
      homeRecord: () =>
        Promise.resolve({
          sent: { kind: "none" },
          opening: { kind: "known", takes: [] },
        }),
    }
    render(<RustWeek ports={phone} />)
    await settle()
    press(new RegExp(`^${OPENING.title}`))
    const page = screen.getByRole("region", { name: OPENING.questionOf(1, 3) })
    expect(page).toHaveTextContent(OPENING.none)
    expect(
      within(page).getByRole("region", { name: OPENING.script })
    ).toHaveTextContent("paulgsc here.")
    fireEvent.click(takeButton(page))
    await settle(2_000)
    expect(takeButton(page)).toHaveTextContent("Stop")
    fireEvent.click(takeButton(page))
    await settle()
    // Said this week: in place, to use; on this phone until the week is sent.
    expect(page).toHaveTextContent(OPENING.here)
    expect(
      screen.getByRole("button", { name: OPENING.use })
    ).toBeInTheDocument()
  })
})

describe("a ticket's screen for the essay (RR31)", () => {
  const regions = (root: HTMLElement): Array<string> => [
    ...new Set(
      [...root.querySelectorAll("[data-region]")].map(
        (each) => each.getAttribute("data-region") ?? ""
      )
    ),
  ]

  it("names the question, each point, the program, rustc's result and each diagnostic", () => {
    const [ticket, ...rest] = QUILLMOSS_WEEK.tickets
    if (ticket === undefined) throw new Error("the sample has a ticket")
    const week = {
      ...QUILLMOSS_WEEK,
      tickets: [{ ...ticket, program: E0507_PROGRAM }, ...rest],
    }
    const held: HeldWeek = {
      week,
      sha256: "a",
      runs: { [ticket.id]: E0507 },
      ended: [],
    }
    const { container } = render(
      <TicketScreen held={held} ticket={week.tickets[0] ?? ticket} />
    )
    const points = ticket.forks.map(
      (_, at) => `${ticket.id}:point:${String(at + 1)}`
    )
    const diagnostics = (E0507.diagnostics ?? []).map(
      (_, at) => `${ticket.id}:diagnostic:${String(at + 1)}`
    )
    expect(diagnostics.length).toBeGreaterThan(0)
    // The card's names are the essay's: each reads by video-render's grammar.
    for (const ref of regions(container))
      expect(parseRegionRef(ref)?.ticket, ref).toBe(ticket.id)
    expect(regions(container)).toEqual([
      `${ticket.id}:question`,
      ...points,
      `${ticket.id}:program`,
      `${ticket.id}:run`,
      ...diagnostics,
    ])
    // The card is a picture: nothing on it to tap.
    expect(screen.queryAllByRole("button")).toEqual([])
  })

  it("names no diagnostic before rustc has run", () => {
    const ticket = QUILLMOSS_WEEK.tickets[0]
    if (ticket === undefined) throw new Error("the sample has a ticket")
    const { container } = render(
      <TicketScreen
        held={{ week: QUILLMOSS_WEEK, sha256: "a", runs: {}, ended: [] }}
        ticket={ticket}
      />
    )
    expect(regions(container)).not.toContain(`${ticket.id}:run`)
    expect(regions(container).some((ref) => ref.includes("diagnostic"))).toBe(
      false
    )
  })
})
