/**
 * The interview week on the phone (IW5), end to end on the simulated
 * microphone and the real take pattern: a take per question and per read,
 * named by IW1's refs, goes home on its own once its page is left (IW20); a read's take starts
 * only once its cue has counted down, and anything else calls the cue off; the
 * week stays open until its deadline, past which no send is made.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { onNotKept } from "@some-ui/intent-kit"
import type { Prompter } from "@some-ui/shared"
import { DEFAULT_PACE_WPM } from "@some-ui/shared"
import type { HomeSent, HomeHolds } from "@some-ui/voice-capture"
import { addStanding } from "@some-ui/voice-capture"
import type { SimulatedPattern } from "@some-ui/voice-capture/testing"
import { SPEAKING } from "@some-ui/voice-capture/testing"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"

import { CUE_SECONDS } from "@/lib/interview-week/cue"
import type {
  InterviewWeekPorts,
  InterviewWeekRun,
} from "@/lib/interview-week/runtime"
import { createInterviewWeek } from "@/lib/interview-week/runtime"
import type { InterviewAtHome, InterviewSent } from "@/lib/interview-week/spec"
import { interviewLadder, interviewSent } from "@/lib/interview-week/store"

import { fakePorts, STEP, WEEK } from "./fixture"

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-11-17T18:00:00Z"))
})

afterEach(() => {
  vi.useRealTimers()
})

const pass = async (ms = 0): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms)
}

type Phone = {
  readonly run: InterviewWeekRun
  readonly simulated: SimulatedPattern
  readonly release: ReturnType<typeof vi.fn>
  readonly hide: () => void
}

function phone(
  storage: KeyedStorage,
  over: {
    now?: () => number
    homeHolds?: (sent: InterviewSent) => HomeHolds
    homeSent?: InterviewWeekPorts["homeSent"]
    onHomeHolds?: InterviewWeekPorts["onHomeHolds"]
  } = {}
): Phone {
  const seen = new Set<(hidden: boolean) => void>()
  const { ports, simulated } = fakePorts({
    storage,
    ...over,
    onVisibility: (listener) => {
      seen.add(listener)
      listener(false)
      return (): void => {
        seen.delete(listener)
      }
    },
  })
  const release = vi.fn(ports.takes.release)
  const run = createInterviewWeek({
    ...ports,
    takes: { ...ports.takes, release },
  })
  run.attach()
  const hide = (): void => {
    for (const listener of seen) listener(true)
  }
  return { run, simulated, release, hide }
}

/** Says a question: a tap, talk, a tap. */
async function answer(on: Phone, item: string): Promise<void> {
  on.run.dispatch({ type: "tap", item })
  await pass(2_000)
  on.run.dispatch({ type: "tap", item })
  await pass()
}

/** Reads a card: a tap, the cue, talk, a tap. */
async function read(on: Phone, item: string): Promise<void> {
  on.run.dispatch({ type: "tap", item })
  await pass(CUE_SECONDS * 1000)
  await pass(2_000)
  on.run.dispatch({ type: "tap", item })
  await pass()
}

/** A phone with no room for another send, until `room`. */
function noRoom(): {
  readonly storage: KeyedStorage
  readonly room: () => void
} {
  const memory = inMemoryStorage()
  let full = true
  return {
    storage: {
      getItem: (key) => memory.getItem(key),
      removeItem: (key) => memory.removeItem(key),
      setItem: (key, value): void => {
        if (full && key === "some-ui:interview-week.sent") {
          throw new DOMException("full", "QuotaExceededError")
        }
        memory.setItem(key, value)
      },
    },
    room: (): void => {
      full = false
    },
  }
}

/** The takes the shell is told were lost, from now to the test's end. */
function notKeptTakes(): ReadonlyArray<string> {
  const told: Array<string> = []
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
  const stop = onNotKept((thing) => told.push(thing))
  onTestFinished(() => {
    stop()
    vi.restoreAllMocks()
  })
  return told
}

const lines = (on: Phone): Array<string> =>
  on.simulated.store
    .getSnapshot()
    .map((take) => take.answers)
    .sort()

const waiting = (on: Phone): Array<string> =>
  on.simulated.store
    .getSnapshot()
    .filter(({ waits }) => waits === true)
    .map((take) => take.answers)
    .sort()

describe("the interview week on the phone (IW5)", () => {
  for (const [beside, week] of [
    ["the next week", { ...WEEK, id: "2026-w48" }],
    ["a job step's session", { ...STEP, questions: WEEK.questions }],
  ] as const) {
    it(`BD1: keeps the takes said after a week's last send when ${beside}, asking the same questions, opens`, async () => {
      const { ports, simulated } = fakePorts({ storage: inMemoryStorage() })
      const run = createInterviewWeek(ports)
      const leave = run.attach()
      const say = async (item: string): Promise<void> => {
        run.dispatch({ type: "tap", item })
        await pass(2_000 + (item.startsWith("read:") ? CUE_SECONDS * 1000 : 0))
        run.dispatch({ type: "tap", item })
        await pass()
      }
      run.dispatch({ type: "go", index: 0 })
      await say("conflict")
      run.dispatch({ type: "go", index: 0 })
      await say("conflict")
      await say("read:epic-2931")
      leave()
      await pass()
      const said = simulated.store.getSnapshot().map(({ answers }) => answers)
      expect([...said].sort()).toEqual([
        "2026-w47:conflict",
        "2026-w47:conflict",
        "2026-w47:read:epic-2931",
      ])

      const other = createInterviewWeek({
        ...ports,
        week: { week, sha256: "b".repeat(64) },
      })
      const leaveOther = other.attach()
      await pass()
      expect(
        simulated.store.getSnapshot().map(({ answers }) => answers)
      ).toEqual(said)
      leaveOther()
    })
  }

  it("sends each take kept with no page up at once, named by IW1's refs, and stays where it is (IW20)", async () => {
    const storage = inMemoryStorage()
    const on = phone(storage)
    expect(on.run.bundle.getSnapshot().screen).toBe("intro")
    on.run.dispatch({ type: "go", index: 1 })
    await answer(on, "conflict")
    expect(waiting(on)).toEqual([])
    await read(on, "read:epic-2931")
    expect(lines(on)).toEqual(["2026-w47:conflict", "2026-w47:read:epic-2931"])
    expect(waiting(on)).toEqual([])

    const sends = interviewSent(storage).list() ?? []
    expect(sends).toHaveLength(2)
    expect(sends[0]).toMatchObject({
      answers: [{ question: "conflict" }],
      reads: [],
    })
    expect(sends[1]).toMatchObject({
      week: "2026-w47",
      answers: [{ question: "conflict" }],
      reads: [{ card: "epic-2931" }],
      passed: ["walk-me-through", "why-now", "decision-c266"],
      passedReads: ["invariant-rs1"],
    })
    expect(on.run.bundle.getSnapshot().screen).toBe("cards")
  })

  it("starts a read's take only once its cue has counted down", async () => {
    const on = phone(inMemoryStorage())
    on.run.dispatch({ type: "go", index: 4 })
    on.run.dispatch({ type: "tap", item: "read:epic-2931" })
    await pass((CUE_SECONDS - 1) * 1000)
    expect(on.run.cue.getSnapshot().kind).toBe("counting")
    expect(on.run.bundle.getSnapshot().busy).toBe(false)
    await pass(1000)
    expect(on.run.cue.getSnapshot().kind).toBe("idle")
    expect(on.run.bundle.getSnapshot().busy).toBe(true)
  })

  it("puts a read's card on screen before its cue, from the look over too", async () => {
    const on = phone(inMemoryStorage())
    on.run.dispatch({ type: "go", index: 0 })
    on.run.dispatch({ type: "review" })
    on.run.dispatch({ type: "tap", item: "read:invariant-rs1" })
    expect(on.run.bundle.getSnapshot()).toMatchObject({
      screen: "cards",
      index: 5,
    })
    expect(on.run.cue.getSnapshot()).toMatchObject({
      kind: "counting",
      item: "read:invariant-rs1",
    })
    await pass(CUE_SECONDS * 1000)
    expect(on.run.bundle.getSnapshot().busy).toBe(true)
  })

  it("calls the cue off, recording nothing, on a tap again, a swipe or the screen hidden", async () => {
    const on = phone(inMemoryStorage())
    on.run.dispatch({ type: "go", index: 4 })
    const item = "read:epic-2931"

    on.run.dispatch({ type: "tap", item })
    on.run.dispatch({ type: "tap", item })
    expect(on.run.cue.getSnapshot().kind).toBe("idle")

    on.run.dispatch({ type: "tap", item })
    on.run.dispatch({ type: "swipe", to: "next" })
    expect(on.run.cue.getSnapshot().kind).toBe("idle")
    expect(on.run.bundle.getSnapshot().index).toBe(5)

    on.run.dispatch({ type: "tap", item: "read:invariant-rs1" })
    on.hide()
    expect(on.run.cue.getSnapshot().kind).toBe("idle")

    await pass(CUE_SECONDS * 2000)
    expect(on.run.bundle.getSnapshot().busy).toBe(false)
    expect(lines(on)).toEqual([])
  })

  it("says what home holds isn't read yet, and stops once the link says it hasn't the send (PO1)", async () => {
    let says: HomeHolds = "unread"
    let heard = (): void => undefined
    const on = phone(inMemoryStorage(), {
      homeHolds: () => says,
      onHomeHolds: (listener) => {
        heard = listener
        return (): void => undefined
      },
    })
    on.run.dispatch({ type: "go", index: 0 })
    await answer(on, "walk-me-through")
    expect(on.run.atHome.getSnapshot()).toMatchObject({
      holds: null,
      unread: true,
    })
    says = "notHeld"
    heard()
    expect(on.run.atHome.getSnapshot()).toMatchObject({
      holds: null,
      unread: false,
    })
  })

  it("shows on the page open what the other phone answered, as home's sync keeps it, and moves nothing else (#4228)", async () => {
    const storage = inMemoryStorage()
    let heard = (): void => undefined
    const on = phone(storage, {
      onHomeHolds: (listener) => {
        heard = listener
        return (): void => undefined
      },
    })
    on.run.dispatch({ type: "go", index: 0 })
    await answer(on, "walk-me-through")
    const [mine] = interviewSent(storage).list() ?? []
    const conflict = {
      question: "conflict",
      take: "theirs",
      recordedAt: mine.at,
    }
    const joined = {
      ...mine,
      answers: [...mine.answers, conflict],
      passed: mine.passed.filter((id) => id !== "conflict"),
    }
    addStanding(interviewSent(storage), joined, mine)
    const before = on.run.bundle.getSnapshot()
    heard()
    const after = on.run.bundle.getSnapshot()
    expect(after.sent).toEqual(joined)
    expect(after).toEqual({
      ...before,
      sent: joined,
      recorded: after.recorded,
    })
    expect(after.recorded).toEqual([...before.recorded, "theirs"])
    // Heard again with nothing new, nothing is published.
    heard()
    expect(on.run.bundle.getSnapshot()).toBe(after)

    await pass(60_000)
    await answer(on, "why-now")
    const last = interviewSent(storage).list()?.at(-1)
    expect(last?.answers.map(({ question }) => question).sort()).toEqual([
      "conflict",
      "walk-me-through",
      "why-now",
    ])
  })

  it("stays open: a card said again goes with what home holds of the rest", async () => {
    const storage = inMemoryStorage()
    const on = phone(storage, { homeHolds: () => "held" })
    on.run.dispatch({ type: "go", index: 0 })
    await answer(on, "walk-me-through")
    await answer(on, "why-now")
    await pass(60_000)
    await answer(on, "why-now")

    const [, first, second] = interviewSent(storage).list() ?? []
    expect(second.answers.map(({ question }) => question)).toEqual([
      "walk-me-through",
      "why-now",
    ])
    expect(second.answers[0].take).toBe(first.answers[0].take)
    expect(second.answers[1].take).not.toBe(first.answers[1].take)
    expect(on.run.atHome.getSnapshot().holds?.at).toBe(second.at)
    // The one said over went home before it, and stays listed.
    expect(lines(on)).toHaveLength(3)
    expect(waiting(on)).toEqual([])
  })

  it("says no take counts that was kept once the week had closed, and still lets it go home", async () => {
    const storage = inMemoryStorage()
    vi.setSystemTime(new Date("2026-11-23T07:58:59Z"))
    const on = phone(storage)
    on.run.dispatch({ type: "go", index: 0 })
    on.run.dispatch({ type: "tap", item: "conflict" })
    await pass(2_000)
    on.run.dispatch({ type: "tap", item: "conflict" })
    await pass()
    expect(on.run.machine.missing(on.run.bundle.getSnapshot())).toBe("closed")
    expect(interviewSent(storage).list()).toEqual([])
    expect(lines(on)).toEqual(["2026-w47:conflict"])
    expect(waiting(on)).toEqual([])
  })

  it("lets go what was kept with no page showing, marked with its rung, when caught up", async () => {
    const storage = inMemoryStorage()
    const { ports, simulated } = fakePorts({ storage })
    const run = createInterviewWeek(ports)
    const leave = run.attach()
    run.focus("why-now")
    run.dispatchOn("own")({ type: "tap", item: "why-now" })
    await pass(2_000)
    leave()
    await pass()
    expect(simulated.store.getSnapshot()[0]?.waits).toBe(true)
    expect(interviewSent(storage).list()).toEqual([])

    createInterviewWeek(ports).catchUp()
    expect(simulated.store.getSnapshot()[0]?.waits).toBeUndefined()
    expect(interviewSent(storage).list()).toEqual([
      expect.objectContaining({
        answers: [
          expect.objectContaining({ question: "why-now", rung: "own" }),
        ],
      }),
    ])
    createInterviewWeek(ports).catchUp()
    expect(interviewSent(storage).list()).toHaveLength(1)
  })

  describe("a take whose page is up (IW20)", () => {
    const say = async (on: Phone): Promise<void> => {
      on.run.dispatchOn("own")({ type: "tap", item: "why-now" })
      await pass(2_000)
      on.run.dispatchOn("own")({ type: "tap", item: "why-now" })
      await pass()
    }
    const open = async (): Promise<
      Phone & { leave: () => void; storage: KeyedStorage }
    > => {
      const storage = inMemoryStorage()
      const on = phone(storage)
      const leave = on.run.focus("why-now")
      await say(on)
      // A question's first take goes at once (C560); this is about the next.
      expect(waiting(on)).toEqual([])
      await pass(60_000)
      await say(on)
      expect(waiting(on)).toEqual(["2026-w47:why-now"])
      return { ...on, leave, storage }
    }

    it("goes at once when it is a question's first, which can't be deleted (C560)", async () => {
      const on = phone(inMemoryStorage())
      on.run.focus("why-now")
      await say(on)
      expect(waiting(on)).toEqual([])
      on.run.dispatch({ type: "askDelete", item: "why-now" })
      expect(on.run.bundle.getSnapshot().confirm).toBeNull()
      expect(lines(on)).toHaveLength(1)
    })

    it("can't be deleted when it is a question's first, though its send can't be kept", async () => {
      const { storage, room } = noRoom()
      const on = phone(storage)
      const leave = on.run.focus("why-now")
      await say(on)
      expect(waiting(on)).toHaveLength(1)
      on.run.dispatch({ type: "askDelete", item: "why-now" })
      expect(on.run.bundle.getSnapshot().confirm).toBeNull()
      expect(lines(on)).toHaveLength(1)
      room()
      leave()
      expect(waiting(on)).toEqual([])
    })

    it("waits when it is a script's first", async () => {
      const on = phone(inMemoryStorage())
      const leave = on.run.focus("read:epic-2931")
      await read(on, "read:epic-2931")
      expect(waiting(on)).toEqual(["2026-w47:read:epic-2931"])
      // A count-in called off sends nothing: nothing was said over it.
      on.run.dispatch({ type: "tap", item: "read:epic-2931" })
      on.run.dispatch({ type: "tap", item: "read:epic-2931" })
      expect(waiting(on)).toHaveLength(1)
      leave()
      expect(waiting(on)).toEqual([])
    })

    it("goes as the page is left", async () => {
      const on = await open()
      on.leave()
      expect(waiting(on)).toEqual([])
      expect(on.run.bundle.getSnapshot().sent?.answers).toHaveLength(1)
    })

    it("goes as the app is put away", async () => {
      const on = await open()
      on.hide()
      expect(waiting(on)).toEqual([])
    })

    it("goes as it is said again, and both are kept", async () => {
      const on = await open()
      await pass(60_000)
      await say(on)
      expect(lines(on)).toHaveLength(3)
      expect(waiting(on)).toHaveLength(1)
      on.leave()
      expect(waiting(on)).toEqual([])
      expect(lines(on)).toHaveLength(3)
    })

    it("goes though another page came up before it was kept", async () => {
      const on = phone(inMemoryStorage())
      const leave = on.run.focus("why-now")
      on.run.dispatchOn("own")({ type: "tap", item: "why-now" })
      await pass(2_000)
      leave()
      on.run.focus("conflict")
      await pass()
      expect(lines(on)).toEqual(["2026-w47:why-now"])
      expect(waiting(on)).toEqual([])
    })

    it("waits beside a take of another session still to go", async () => {
      const { ports, simulated } = fakePorts({ storage: inMemoryStorage() })
      const step = createInterviewWeek({
        ...ports,
        week: { week: STEP, sha256: "b".repeat(64) },
      })
      const leaveStep = step.attach()
      const [asked] = STEP.questions
      step.dispatch({ type: "go", index: 0 })
      step.dispatch({ type: "tap", item: asked.id })
      await pass(2_000)
      leaveStep()
      await pass()

      const run = createInterviewWeek(ports)
      run.attach()
      run.focus("why-now")
      for (const _ of ["first", "next"]) {
        run.dispatchOn("own")({ type: "tap", item: "why-now" })
        await pass(2_000)
        run.dispatchOn("own")({ type: "tap", item: "why-now" })
        await pass(60_000)
      }
      const waits = simulated.store
        .getSnapshot()
        .filter((take) => take.waits === true)
        .map((take) => take.answers)
      expect(waits.sort()).toEqual(
        [`${STEP.id}:${asked.id}`, "2026-w47:why-now"].sort()
      )
    })

    it("asks nothing of a take that went as the app was put away", async () => {
      const on = await open()
      on.run.dispatch({ type: "askDelete", item: "why-now" })
      on.hide()
      on.run.dispatch({ type: "confirmed" })
      expect(on.run.bundle.getSnapshot()).toMatchObject({
        confirm: null,
        notice: null,
      })
      expect(lines(on)).toHaveLength(2)
    })

    it("goes before the deadline though its page stays up, and counts", async () => {
      vi.setSystemTime(new Date("2026-11-23T07:40:00Z"))
      const on = await open()
      await pass(8 * 60_000)
      expect(waiting(on)).toHaveLength(1)
      await pass(3 * 60_000)
      expect(waiting(on)).toEqual([])
      expect(on.run.bundle.getSnapshot().sent?.answers).toHaveLength(1)
      // Said again this near the deadline, it goes at once.
      await say(on)
      expect(waiting(on)).toEqual([])
    })

    it("can be deleted until then, and then goes nowhere", async () => {
      const on = await open()
      on.run.dispatch({ type: "askDelete", item: "why-now" })
      on.run.dispatch({ type: "confirmed" })
      await pass()
      on.leave()
      expect(lines(on)).toEqual(["2026-w47:why-now"])
      expect(waiting(on)).toEqual([])
      expect(interviewSent(on.storage).list()).toHaveLength(1)
    })

    it("can't be deleted once it went", async () => {
      const on = await open()
      on.leave()
      on.run.focus("why-now")
      on.run.dispatch({ type: "askDelete", item: "why-now" })
      expect(on.run.bundle.getSnapshot().confirm).toBeNull()
      expect(lines(on)).toHaveLength(2)
    })
  })

  it("keeps a take here, and says so, while its send can't be kept, and stops saying it once it goes", async () => {
    const { storage, room } = noRoom()
    const { ports } = fakePorts({ storage })
    const run = createInterviewWeek(ports)
    run.attach()
    run.dispatch({ type: "go", index: 0 })
    for (const each of [1, 2]) {
      await pass(each * 60_000)
      run.dispatch({ type: "tap", item: "why-now" })
      await pass(2_000)
      run.dispatch({ type: "tap", item: "why-now" })
      await pass()
    }
    expect(run.bundle.getSnapshot().notice).toBe("notSent")
    room()
    run.bundle.sendWaiting()
    expect(run.bundle.getSnapshot().notice).toBeNull()
    expect(interviewSent(storage).list()).toHaveLength(1)
  })

  it("sends every take that waited, at the next opening, once there is room", async () => {
    const { storage, room } = noRoom()
    const { ports, simulated } = fakePorts({ storage })
    const run = createInterviewWeek(ports)
    const leave = run.attach()
    run.dispatch({ type: "go", index: 0 })
    for (const each of [1, 2]) {
      await pass(each * 60_000)
      run.dispatch({ type: "tap", item: "why-now" })
      await pass(2_000)
      run.dispatch({ type: "tap", item: "why-now" })
      await pass()
    }
    const waits = (): Array<true | undefined> =>
      simulated.store.getSnapshot().map((take) => take.waits)
    expect(waits()).toEqual([true, true])
    leave()

    room()
    createInterviewWeek(ports).attach()
    expect(waits()).toEqual([undefined, undefined])
    expect(interviewSent(storage).list()).toHaveLength(1)
  })
})

describe("a question's ladder on the phone (IW8)", () => {
  it("asks again for a take that didn't go on the next change, never in its own echo", async () => {
    const { ports, simulated } = fakePorts({ storage: inMemoryStorage() })
    // As the phone's desk does: a refused release still publishes the takes.
    const listeners = new Set<() => void>()
    let shown = simulated.store.getSnapshot()
    const publish = (): void => {
      for (const listener of listeners) listener()
    }
    simulated.store.subscribe(() => {
      shown = simulated.store.getSnapshot()
      publish()
    })
    // Refused once, as a full phone does, then let go.
    let refuse = true
    const release = vi.fn((ids: ReadonlyArray<string>): boolean => {
      if (!refuse) return ports.takes.release(ids)
      refuse = false
      shown = [...shown]
      publish()
      return false
    })
    const run = createInterviewWeek({
      ...ports,
      takes: {
        ...ports.takes,
        takes: {
          getSnapshot: () => shown,
          subscribe: (listener) => {
            listeners.add(listener)
            return (): void => {
              listeners.delete(listener)
            }
          },
        },
        release,
      },
    })
    run.attach()
    run.dispatch({ type: "go", index: 0 })
    run.dispatch({ type: "tap", item: "why-now" })
    await pass(2_000)
    run.dispatch({ type: "tap", item: "why-now" })
    await pass()
    // Refused once without recursing, asked again by a later change, and gone.
    const [refused, again] = release.mock.calls
    expect(again).toEqual(refused)
    expect(release.mock.calls.length).toBeLessThan(4)
    expect(simulated.store.getSnapshot()[0].waits).toBeUndefined()
  })

  it("never marks a take with an earlier rung when this phone couldn't keep its own", async () => {
    const inner = inMemoryStorage()
    // A phone too full for a ladder that asks, though one that doesn't fits.
    let full = false
    const storage: KeyedStorage = {
      getItem: (key) => inner.getItem(key),
      removeItem: (key) => inner.removeItem(key),
      setItem: (key, value) => {
        if (full && key.endsWith(".ladder") && value.includes('"asked"')) {
          throw new Error("full")
        }
        inner.setItem(key, value)
      },
    }
    const on = phone(storage)
    on.run.focus("conflict")
    // Asked on aloud, then called off before it records.
    on.run.dispatchOn("aloud")({ type: "tap", item: "conflict" })
    on.run.dispatchOn("aloud")({ type: "tap", item: "conflict" })
    full = true
    const own = on.run.dispatchOn("own")
    own({ type: "tap", item: "conflict" })
    // Nor when the week next opens: the earlier ask isn't left in storage.
    expect(interviewLadder(storage, "2026-w47").read().asked).toBeUndefined()
    full = false
    await pass(2_000)
    own({ type: "tap", item: "conflict" })
    await pass()
    const [take] = on.simulated.store.getSnapshot()
    expect(on.run.ladder.getSnapshot().rungs).toEqual({ [take.id]: "own" })
  })

  it("marks a take kept after the whole week was left with the rung it was asked on", async () => {
    const storage = inMemoryStorage()
    const { ports, simulated } = fakePorts({ storage })
    const run = createInterviewWeek(ports)
    const detach = run.attach()
    run.focus("conflict")
    run.dispatchOn("cues")({ type: "tap", item: "conflict" })
    await pass(2_000)
    detach()
    await pass()
    const [take] = simulated.store.getSnapshot()
    const again = createInterviewWeek(ports)
    again.attach()
    expect(again.ladder.getSnapshot().rungs).toEqual({ [take.id]: "cues" })
  })

  it("marks a take with the rung it was said on, and a read aloud after its cue", async () => {
    const on = phone(inMemoryStorage())
    const leave = on.run.focus("conflict")
    expect(on.run.bundle.getSnapshot()).toMatchObject({
      screen: "cards",
      index: 1,
    })
    const cues = on.run.dispatchOn("cues")
    cues({ type: "tap", item: "conflict" })
    await pass(2_000)
    cues({ type: "tap", item: "conflict" })
    await pass()

    const aloud = on.run.dispatchOn("aloud")
    aloud({ type: "tap", item: "conflict" })
    expect(on.run.cue.getSnapshot().kind).toBe("counting")
    await pass(CUE_SECONDS * 1000)
    await pass(2_000)
    aloud({ type: "tap", item: "conflict" })
    await pass()

    const [oldest, newest] = [...on.simulated.store.getSnapshot()].sort(
      (a, b) => a.recordedAt.localeCompare(b.recordedAt)
    )
    expect(on.run.ladder.getSnapshot().rungs).toEqual({
      [oldest.id]: "cues",
      [newest.id]: "aloud",
    })
    leave()
    expect(on.run.bundle.getSnapshot().screen).toBe("intro")
  })

  it("keeps each answer's rung in the send, and never rewrites one kept before", async () => {
    const storage = inMemoryStorage()
    const on = phone(storage, { homeHolds: () => "held" })
    const leave = on.run.focus("conflict")
    const cues = on.run.dispatchOn("cues")
    cues({ type: "tap", item: "conflict" })
    await pass(2_000)
    cues({ type: "tap", item: "conflict" })
    await pass()
    leave()
    on.run.dispatch({ type: "go", index: 2 })
    await answer(on, "why-now")
    const first = interviewSent(storage).list()?.at(-1)
    expect(first?.answers).toEqual([
      expect.objectContaining({ question: "conflict", rung: "cues" }),
      expect.not.objectContaining({ rung: expect.anything() }),
    ])
    const kept = JSON.stringify(first)

    await pass(60_000)
    const leaveNow = on.run.focus("why-now")
    on.run.dispatchOn("own")({ type: "tap", item: "why-now" })
    await pass(2_000)
    on.run.dispatchOn("own")({ type: "tap", item: "why-now" })
    await pass()
    leaveNow()
    const [, before, second] = interviewSent(storage).list() ?? []
    expect(JSON.stringify(before)).toBe(kept)
    expect(second.answers.map(({ rung }) => rung)).toEqual(["cues", "own"])
  })

  it("stops and keeps a take under way when its page goes, then steps back", async () => {
    const on = phone(inMemoryStorage())
    const leave = on.run.focus("why-now")
    on.run.dispatchOn("own")({ type: "tap", item: "why-now" })
    await pass(2_000)
    expect(on.run.bundle.getSnapshot().busy).toBe(true)
    leave()
    await pass()
    expect(on.run.bundle.getSnapshot()).toMatchObject({
      screen: "intro",
      busy: false,
    })
    expect(lines(on)).toEqual(["2026-w47:why-now"])
    const [take] = on.simulated.store.getSnapshot()
    expect(on.run.ladder.getSnapshot().rungs).toEqual({ [take.id]: "own" })
  })

  it.each([
    ["while it is said", false, false],
    ["while it is kept", true, false],
    ["while a Redo is kept", true, true],
  ])(
    "VC6: a take lost once its page is left %s is told, naming it",
    async (_, stopped, redo) => {
      const told = notKeptTakes()
      const on = phone(inMemoryStorage())
      const leave = on.run.focus("why-now")
      const tap = (): void =>
        on.run.dispatchOn("own")({ type: "tap", item: "why-now" })
      if (redo) {
        tap()
        await pass(2_000)
        tap()
        await pass()
      }
      on.simulated.mic.script({
        ...SPEAKING,
        finish: { kind: "after", ms: 500 },
      })
      on.simulated.keeping("failed")
      tap()
      await pass(2_000)
      if (stopped) tap()
      leave()
      await pass(1_000)
      expect(on.run.bundle.getSnapshot().busy).toBe(false)
      expect(told).toEqual(["take:interview-week"])
    }
  )

  it("VC6: a take lost as the week closes on it is told, its card gone", async () => {
    const told = notKeptTakes()
    const on = phone(inMemoryStorage())
    on.run.focus("why-now")
    const tap = (): void =>
      on.run.dispatchOn("own")({ type: "tap", item: "why-now" })
    vi.setSystemTime(new Date("2026-11-23T07:58:58Z"))
    on.simulated.keeping("failed")
    tap()
    await pass(2_000)
    expect(on.run.bundle.getSnapshot().busy).toBe(true)
    vi.setSystemTime(new Date("2026-11-23T07:59:01Z"))
    tap()
    await pass(1_000)
    expect(told).toEqual(["take:interview-week"])
  })

  it("VC6: a take whose week closes as the microphone opens ends with nothing in it, and its clock stops with it", async () => {
    const on = phone(inMemoryStorage())
    on.run.focus("why-now")
    on.simulated.mic.script({
      ...SPEAKING,
      open: { kind: "after", ms: 1_000 },
    })
    vi.setSystemTime(new Date("2026-11-23T07:58:58.500Z"))
    const running = new Set<unknown>()
    const { setInterval: every, clearInterval: end } = globalThis
    vi.spyOn(globalThis, "setInterval").mockImplementation((...of) => {
      const id = every(...of)
      running.add(id)
      return id
    })
    vi.spyOn(globalThis, "clearInterval").mockImplementation((id) => {
      running.delete(id)
      end(id)
    })
    onTestFinished(() => {
      vi.restoreAllMocks()
    })
    on.run.dispatchOn("own")({ type: "tap", item: "why-now" })
    vi.setSystemTime(new Date("2026-11-23T07:59:00.500Z"))
    await pass(3_000)
    expect(on.run.bundle.getSnapshot().busy).toBe(false)
    expect(on.simulated.pattern.getSnapshot().ended?.ending).toBe("short")
    expect(running.size).toBe(0)
  })

  it.each([
    ["refused", "failed", "store", ["take:interview-week"]],
    ["lost", "failed", "recorder", ["take:interview-week"]],
    ["kept", "kept", null, []],
  ] as const)(
    "VC6: a take %s as it ends by itself, its week closed meanwhile, is told when it was lost",
    async (_, how, by, expected) => {
      const told = notKeptTakes()
      const on = phone(inMemoryStorage())
      on.run.focus("why-now")
      vi.setSystemTime(new Date("2026-11-23T07:58:00Z"))
      if (by === "store") on.simulated.keeping(how)
      if (by === "recorder")
        on.simulated.mic.script({
          ...SPEAKING,
          finish: { kind: "fail", ms: 0 },
        })
      on.run.dispatchOn("own")({ type: "tap", item: "why-now" })
      await pass(200_000)
      expect(on.run.bundle.getSnapshot().busy).toBe(false)
      expect(on.simulated.pattern.getSnapshot().ended?.ending).toBe(how)
      expect(told).toEqual(expected)
    }
  )

  it("moves a read's band on the recorder's own level, and starts each take from the top (IW9)", async () => {
    const on = phone(inMemoryStorage())
    const band = (): Prompter => on.run.prompter.getSnapshot()
    const words = (): number => {
      const now = band()
      return now.kind === "reading" ? now.words : Number.NaN
    }
    on.simulated.mic.script(
      { ...SPEAKING, finish: { kind: "after", ms: 0 } },
      { ...SPEAKING, level: 0, finish: { kind: "after", ms: 0 } }
    )
    on.run.focus("read:epic-2931")
    on.run.dispatch({ type: "tap", item: "read:epic-2931" })
    await pass(CUE_SECONDS * 1000 + 200)
    expect(band()).toMatchObject({ script: "2026-w47:read:epic-2931" })
    await pass(3_000)
    // Spoken throughout: about the pace's words in three seconds.
    const paced = (3 * DEFAULT_PACE_WPM) / 60
    expect(words()).toBeGreaterThan(paced - 3)
    expect(words()).toBeLessThan(paced + 1)
    const read = words()
    on.run.dispatch({ type: "tap", item: "read:epic-2931" })
    await pass()
    // The take ended: the band stays where it left the script (PB1).
    expect(band()).toMatchObject({
      kind: "held",
      script: "2026-w47:read:epic-2931",
      words: read,
    })
    // A take that hears nothing never moves the band.
    on.run.dispatch({ type: "tap", item: "read:epic-2931" })
    await pass(CUE_SECONDS * 1000 + 3_000)
    expect(words()).toBe(0)
  })
})

/**
 * **RR30** (the interview's half; the claim is declared in
 * `packages/ui/rust-rounds/src/lib/week-play/__tests__/runtime.test.ts`): a
 * closed week says what home had only from home's own record of it.
 */
describe("a closed week reads home's own record (RR30)", () => {
  /** A week sent, then opened closed with the link's memory lost, home saying `said`. */
  async function closedWith(
    said: (sentAt: string) => HomeSent | null
  ): Promise<InterviewAtHome> {
    const storage = inMemoryStorage()
    const open = phone(storage)
    open.run.dispatch({ type: "go", index: 0 })
    await answer(open, "walk-me-through")
    const at = interviewSent(storage).list()?.[0]?.at ?? ""
    vi.setSystemTime(new Date("2026-11-23T09:00:00Z"))
    const home = said(at)
    const on = phone(storage, {
      homeHolds: () => "notHeld",
      homeSent:
        home === null
          ? undefined
          : (): Promise<HomeSent> => Promise.resolve(home),
    })
    await pass()
    return on.run.atHome.getSnapshot()
  }

  it("holds the send home's record names, though the link's memory lost it", async () => {
    const atHome = await closedWith((at) => ({ kind: "sent", at }))
    expect(atHome.homeSaid).toBe(true)
    expect(atHome.holds).not.toBeNull()
    expect(atHome.holds?.at).toBe(atHome.last?.at)
  })

  it("says home had none only on home's word", async () => {
    const atHome = await closedWith(() => ({ kind: "none" }))
    expect(atHome).toMatchObject({ holds: null, homeSaid: true })
    expect(atHome.last).not.toBeNull()
  })

  it("names a send home holds that this phone didn't keep, and counts none", async () => {
    const atHome = await closedWith(() => ({
      kind: "sent",
      at: "2026-11-21T23:59:00.000Z",
    }))
    expect(atHome).toMatchObject({
      holds: null,
      homeSaid: false,
      elsewhere: "2026-11-21T23:59:00.000Z",
    })
    expect(atHome.last).not.toBeNull()
  })

  it("says nothing of home unheard, or with no port", async () => {
    const unknown = (): HomeSent => ({ kind: "unknown" })
    for (const said of [unknown, (): null => null]) {
      const atHome = await closedWith(said)
      expect(atHome).toMatchObject({
        holds: null,
        homeSaid: false,
        elsewhere: null,
      })
    }
  })
})
