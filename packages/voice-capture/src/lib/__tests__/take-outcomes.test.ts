/**
 * VC6: a take lost once its screen had gone, or refused by its storage, is
 * told, once, by the thing its screen names; every other ending is the
 * screen's own to say.
 */
import type { NotKept, NotKeptWhy } from "@some-ui/intent-kit"
import { onNotKept } from "@some-ui/intent-kit"
import { microphoneOwner } from "@voice-capture/lib/owner"
import type { MicScript } from "@voice-capture/lib/simulated-microphone"
import {
  simulatedMicrophone,
  SPEAKING,
} from "@voice-capture/lib/simulated-microphone"
import type { KeepResult, TakeKitPorts } from "@voice-capture/lib/take-kit"
import { takeKit } from "@voice-capture/lib/take-kit"
import type {
  TakePattern,
  TakePatternOptions,
} from "@voice-capture/lib/take-pattern"
import { takePattern } from "@voice-capture/lib/take-pattern"
import type { TakeEnding } from "@voice-capture/lib/voice-note"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const LIMITS = { minMs: 500, maxMs: 60_000 }

/** How the microphone and the store answer, for each way a take ends. */
type How = {
  readonly mic?: Partial<MicScript>
  readonly keep?: KeepResult
}

const ENDS: Record<TakeEnding, How> = {
  kept: {},
  short: { mic: { durationMs: 100 } },
  early: { mic: { open: { kind: "cue" } } },
  blocked: { mic: { open: { kind: "refuse", reason: "denied", ms: 0 } } },
  failed: { mic: { finish: { kind: "fail", ms: 0 } } },
  full: { keep: { outcome: "full" } },
}

/** Every ending, and a take the store refused beside one the recorder lost. */
const CASES: ReadonlyArray<readonly [string, TakeEnding, How]> = [
  ["kept", "kept", ENDS.kept],
  ["short", "short", ENDS.short],
  ["early", "early", ENDS.early],
  ["blocked", "blocked", ENDS.blocked],
  ["failed", "failed", ENDS.failed],
  ["full", "full", ENDS.full],
  ["long enough, with nothing in it", "failed", { mic: { bytes: 0 } }],
  ["refused by the store", "failed", { keep: { outcome: "failed" } }],
]

const OPTIONS: TakePatternOptions = {
  takes: { per: "one" },
  limits: LIMITS,
  redo: "supersede",
  letGo: "set-aside",
  play: "each",
  clock: "elapsed",
}

type Screen = {
  readonly tap: () => void
  readonly leave: () => void
  readonly ended: () => { ending: TakeEnding; left: boolean } | null
}

const RUNS = {
  kit: (ports: TakeKitPorts): Screen => {
    const kit = takeKit(ports, LIMITS)
    return {
      tap: () => kit.tap("item"),
      leave: kit.leave,
      ended: () => kit.getSnapshot().ended,
    }
  },
  pattern: ({ keep, ...ports }: TakeKitPorts): Screen => {
    const pattern = takePattern(
      {
        ...ports,
        keep: (take, answers, _, done) => keep(take, answers, done),
        setAside: (_, done) => done(true),
        audio: () => Promise.resolve(null),
      },
      OPTIONS
    )
    return {
      tap: () => pattern.tap("item"),
      leave: pattern.leave,
      ended: () => pattern.getSnapshot().ended,
    }
  },
} as const

/** What was told not kept, and why, from here on. */
let told: Array<readonly [NotKept, NotKeptWhy]> = []
let stop = (): void => undefined

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
  told = []
  stop = onNotKept((...each) => told.push(each))
})
afterEach(() => {
  stop()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe.each(["kit", "pattern"] as const)(
  "a take run by the %s that ends once its screen has gone (VC6)",
  (run) => {
    const screen = (how: How): Screen =>
      RUNS[run]({
        screen: "jobs.notes",
        startRecording: simulatedMicrophone({
          now: Date.now,
          fallback: { ...SPEAKING, ...how.mic },
        }).startRecording,
        now: Date.now,
        keep: (_, __, done) => {
          setTimeout(() => done(how.keep ?? { outcome: "kept", id: "k1" }), 100)
        },
        owner: microphoneOwner(),
      })

    it.each(CASES)(
      "is told when it was lost, and only then: %s",
      async (_, ending, how) => {
        const on = screen(how)
        on.tap()
        await vi.advanceTimersByTimeAsync(ending === "early" ? 0 : 1_000)
        on.leave()
        await vi.advanceTimersByTimeAsync(1_000)
        expect(on.ended()?.ending).toBe(ending)
        const lost = ending === "failed" || ending === "full"
        expect(told).toEqual(
          lost
            ? [["take:jobs.notes", ending === "full" ? "full" : "failed"]]
            : []
        )
      }
    )

    it("is told when the screen goes while a stopped take is being kept", async () => {
      const on = screen(ENDS.full)
      on.tap()
      await vi.advanceTimersByTimeAsync(1_000)
      on.tap()
      await vi.advanceTimersByTimeAsync(10)
      on.leave()
      await vi.advanceTimersByTimeAsync(1_000)
      expect(told).toEqual([["take:jobs.notes", "full"]])
    })

    it("is told once, and one said on the next visit is that screen's to say", async () => {
      const on = screen(ENDS.failed)
      on.tap()
      await vi.advanceTimersByTimeAsync(1_000)
      on.leave()
      await vi.advanceTimersByTimeAsync(1_000)
      expect(told).toHaveLength(1)
      on.tap()
      await vi.advanceTimersByTimeAsync(1_000)
      on.tap()
      await vi.advanceTimersByTimeAsync(1_000)
      expect(on.ended()).toMatchObject({ ending: "failed", left: false })
      expect(told).toHaveLength(1)
    })

    it.each(CASES)(
      "is the screen's own to say while it shows, but one its store refused: %s",
      async (_, ending, how) => {
        const on = screen(how)
        on.tap()
        await vi.advanceTimersByTimeAsync(ending === "early" ? 0 : 1_000)
        on.tap()
        await vi.advanceTimersByTimeAsync(1_000)
        expect(on.ended()).toMatchObject({ ending, left: false })
        const refused = how.keep?.outcome
        expect(told).toEqual(
          refused === "full" || refused === "failed"
            ? [["take:jobs.notes", refused]]
            : []
        )
      }
    )
  }
)

describe("a pattern whose page is hidden (VC6)", () => {
  /** A pattern whose takes fail as they finish, on a page a test hides. */
  const failing = (): { pattern: TakePattern; hide: () => void } => {
    let hide = (): void => undefined
    const pattern = takePattern(
      {
        screen: "jobs.notes",
        startRecording: simulatedMicrophone({
          now: Date.now,
          fallback: { ...SPEAKING, ...ENDS.failed.mic },
        }).startRecording,
        now: Date.now,
        keep: () => undefined,
        setAside: (_, done) => done(true),
        audio: () => Promise.resolve(null),
        owner: microphoneOwner(),
        page: (listener): (() => void) => {
          hide = (): void => listener(true)
          listener(false)
          return () => undefined
        },
      },
      OPTIONS
    )
    return { pattern, hide: () => hide() }
  }

  it("tells of a take lost as its page is hidden", async () => {
    const { pattern, hide } = failing()
    pattern.tap("item")
    await vi.advanceTimersByTimeAsync(1_000)
    hide()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(pattern.getSnapshot().ended?.ending).toBe("failed")
    expect(told).toEqual([["take:jobs.notes", "failed"]])
  })
})
