/**
 * A take whose write the phone's storage refused is held, and written again
 * (#4224): what is held, kept and lost after each order of refusing, trying
 * and closing, over one screen and several, through both runtimes and the
 * shelf the phone's stores keep takes on.
 */
import type { NotKept, TakeScreen } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"
import type { TakeShelf } from "@voice-capture/lib/blob-shelf"
import { ShelfFullError } from "@voice-capture/lib/blob-shelf"
import type { HeldTakes } from "@voice-capture/lib/held-takes"
import {
  HELD_TAKES_MAX,
  heldTakes,
  holdTake,
  heldOrLost,
  letHeldGo,
  tryHeldAgain,
} from "@voice-capture/lib/held-takes"
import { microphoneOwner } from "@voice-capture/lib/owner"
import { memoryShelf } from "@voice-capture/lib/pattern-testing"
import {
  simulatedMicrophone,
  SPEAKING,
} from "@voice-capture/lib/simulated-microphone"
import type { TakeEnded, TakeKitPorts } from "@voice-capture/lib/take-kit"
import { takeKit } from "@voice-capture/lib/take-kit"
import { ONE_TAKE, takePattern } from "@voice-capture/lib/take-pattern"
import { openShelf, shelveTake } from "@voice-capture/lib/take-shelf"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const SCREEN: TakeScreen = "interview-week"
const held = (screen: TakeScreen = SCREEN): HeldTakes | undefined =>
  heldTakes.getSnapshot().get(screen)

/** Holds a take that each try ends as the next of `ends`, or never answers. */
function hold(
  screen: TakeScreen,
  ...ends: Array<"kept" | "full" | "failed">
): { tries: () => number } {
  let tries = 0
  holdTake(screen, "full", () => {
    const end = ends[tries]
    tries += 1
    return end === undefined
      ? new Promise(() => undefined)
      : Promise.resolve(end)
  })
  return { tries: () => tries }
}

beforeEach(() => {
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
})
afterEach(() => {
  for (const screen of heldTakes.getSnapshot().keys()) letHeldGo(screen)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("what is held", () => {
  it("is every take a screen was refused, each tried, and said kept once none is left", async () => {
    hold(SCREEN, "kept")
    const second = hold(SCREEN, "failed", "kept")
    expect(held()).toMatchObject({ held: 2, why: "full", trying: false })
    const trying = tryHeldAgain(SCREEN)
    expect(held()?.trying).toBe(true)
    // Pressed again as it tries: once is all.
    await tryHeldAgain(SCREEN)
    await trying
    expect(second.tries()).toBe(1)
    expect(held()).toMatchObject({
      held: 1,
      kept: 1,
      why: "failed",
      refusedAgain: true,
      trying: false,
    })
    await tryHeldAgain(SCREEN)
    expect(held()).toMatchObject({ held: 0, kept: 2, dropped: 0 })
  })

  it("is the last three over every screen, and says what went for them", () => {
    hold(SCREEN)
    hold(SCREEN)
    hold("soundbites")
    expect(HELD_TAKES_MAX).toBe(3)
    hold("topik.shop")
    expect(held()).toMatchObject({ held: 1, dropped: 1 })
    hold("topik.shop")
    expect(held()).toMatchObject({ held: 0, dropped: 2 })
    expect(held("soundbites")).toMatchObject({ held: 1, dropped: 0 })
    expect(held("topik.shop")).toMatchObject({ held: 2, dropped: 0 })
  })

  it("goes once closed, and one written as it is dropped isn't lost", async () => {
    const closed = hold(SCREEN, "kept")
    letHeldGo(SCREEN)
    expect(held()).toBeUndefined()
    await tryHeldAgain(SCREEN)
    expect(closed.tries()).toBe(0)

    let land = (): void => undefined
    holdTake(
      SCREEN,
      "full",
      () => new Promise((done) => (land = (): void => done("kept")))
    )
    const trying = tryHeldAgain(SCREEN)
    for (let n = 0; n < HELD_TAKES_MAX; n += 1) hold("soundbites")
    expect(held()).toMatchObject({ held: 0, dropped: 1 })
    land()
    await trying
    expect(held()).toMatchObject({ held: 0, dropped: 0, kept: 1 })
  })

  it("says a try was refused of the takes held then, never of one refused since", async () => {
    hold(SCREEN, "failed", "kept")
    await tryHeldAgain(SCREEN)
    expect(held()?.refusedAgain).toBe(true)
    await tryHeldAgain(SCREEN)
    hold(SCREEN)
    expect(held()).toMatchObject({ held: 1, kept: 1, refusedAgain: false })
    letHeldGo(SCREEN)

    let refuse = (): void => undefined
    holdTake(
      SCREEN,
      "failed",
      () => new Promise((done) => (refuse = (): void => done("failed")))
    )
    const trying = tryHeldAgain(SCREEN)
    letHeldGo(SCREEN)
    hold(SCREEN)
    refuse()
    await trying
    expect(held()).toMatchObject({
      held: 1,
      why: "full",
      refusedAgain: false,
      trying: false,
    })
  })

  it("ends a try with its notice, so a later one's is its own", async () => {
    const ends: Array<(end: "kept" | "failed") => void> = []
    const slow = (): void =>
      holdTake(SCREEN, "full", () => new Promise((done) => ends.push(done)))
    slow()
    const first = tryHeldAgain(SCREEN)
    letHeldGo(SCREEN)
    slow()
    const second = tryHeldAgain(SCREEN)
    ends[0]?.("kept")
    await first
    expect(held()).toMatchObject({ held: 1, kept: 0, trying: true })
    // The first has ended, and the second's is still the one under way.
    await tryHeldAgain(SCREEN)
    expect(ends).toHaveLength(2)
    ends[1]?.("kept")
    await second
    expect(held()).toMatchObject({ held: 0, kept: 1, trying: false })
  })

  it("says nothing was tried of those left when one dropped mid-try fails", async () => {
    let end = (_: "failed"): void => undefined
    holdTake(SCREEN, "failed", () => new Promise((done) => (end = done)))
    const trying = tryHeldAgain(SCREEN)
    for (let n = 0; n < HELD_TAKES_MAX; n += 1) hold(SCREEN)
    end("failed")
    await trying
    expect(held()).toMatchObject({
      held: HELD_TAKES_MAX,
      dropped: 1,
      why: "full",
      refusedAgain: false,
      trying: false,
    })
  })

  it("is nothing on a screen a late take could be put wrong on", () => {
    const again = (): Promise<"kept"> => Promise.resolve("kept")
    expect(heldOrLost("jobs.notes", { outcome: "full", again })).toEqual({
      outcome: "full",
    })
    expect(held("jobs.notes")).toBeUndefined()
    expect(heldOrLost(SCREEN, { outcome: "full" })).toEqual({ outcome: "full" })
    expect(held()).toBeUndefined()
  })

  it("says nothing of one closed as it is written", async () => {
    let land = (): void => undefined
    holdTake(
      SCREEN,
      "full",
      () => new Promise((done) => (land = (): void => done("kept")))
    )
    const trying = tryHeldAgain(SCREEN)
    letHeldGo(SCREEN)
    land()
    await trying
    expect(held()).toBeUndefined()
  })
})

describe.each(["kit", "pattern"] as const)(
  "a take the %s's store was refused",
  (run) => {
    /** A screen on a shelf that is full until `room`. */
    const screen = (): {
      say: (left?: boolean) => Promise<TakeEnded | null>
      shelf: TakeShelf
      room: () => void
      listed: Array<string>
    } => {
      const shelf = memoryShelf()
      let isFull = true
      const audio: TakeShelf = {
        ...shelf,
        put: (id, blob, entry) =>
          isFull
            ? Promise.reject(new ShelfFullError())
            : shelf.put(id, blob, entry),
      }
      const listed: Array<string> = []
      let made = 0
      const ports: TakeKitPorts = {
        screen: SCREEN,
        startRecording: simulatedMicrophone({
          now: Date.now,
          fallback: SPEAKING,
        }).startRecording,
        now: Date.now,
        owner: microphoneOwner(),
        keep: (take, answers, done) => {
          made += 1
          const id = `t${made}`
          shelveTake(
            { audio, saving: () => undefined },
            id,
            take,
            { id, answers, at: Date.now() },
            () => listed.push(id),
            done
          )
        },
      }
      const { keep, ...rest } = ports
      const on =
        run === "kit"
          ? takeKit(ports, ONE_TAKE.limits)
          : takePattern(
              {
                ...rest,
                keep: (take, answers, _, done) => keep(take, answers, done),
                setAside: (_, done) => done(true),
                audio: () => Promise.resolve(null),
              },
              ONE_TAKE
            )
      return {
        shelf,
        listed,
        room: () => (isFull = false),
        say: async (left = false): Promise<TakeEnded | null> => {
          on.tap("item")
          await vi.advanceTimersByTimeAsync(2_000)
          if (left) on.leave()
          else on.tap("item")
          await vi.advanceTimersByTimeAsync(1_000)
          return on.getSnapshot().ended
        },
      }
    }

    it.each([false, true])(
      "is held, never told as lost, and written later as it was said, for the next start to find (its screen gone: %s)",
      async (left) => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-12-29T09:00:00Z"))
        const told: Array<NotKept> = []
        const stop = onNotKept((thing) => told.push(thing))
        const on = screen()
        expect(await on.say(left)).toMatchObject({
          ending: "full",
          held: true,
          left,
        })
        expect(told).toEqual([])
        expect(held()).toMatchObject({ held: 1, why: "full" })
        on.room()
        // Another is said and kept first, and hours pass.
        await on.say()
        vi.setSystemTime(new Date("2026-12-29T20:00:00Z"))
        await tryHeldAgain(SCREEN)
        expect(held()).toMatchObject({ held: 0, kept: 1 })
        // Nothing is told to a screen that has gone on.
        expect(on.listed).toEqual(["t2"])
        const found: Array<unknown> = []
        await openShelf({
          audio: on.shelf,
          named: () => ["t2"],
          fresh: () => false,
          hold: (entry) => found.push(entry),
        })
        expect(found).toHaveLength(1)
        expect(found[0]).toMatchObject({ id: "t1", answers: "item" })
        expect(found[0]).toHaveProperty(
          "at",
          expect.toSatisfy(
            (at) => Number(at) < Date.parse("2026-12-29T10:00:00Z")
          )
        )
        stop()
      }
    )
  }
)
