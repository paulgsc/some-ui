/**
 * A take the phone's storage refused is held, and tried again (#4224): what
 * is held after each order of refusing, trying, saying again and closing,
 * through both runtimes, and that its screen hears of one kept late.
 */
import type { TakeScreen } from "@some-ui/intent-kit"
import type { HeldTake } from "@voice-capture/lib/held-takes"
import {
  HELD_TAKES_MAX,
  heldTakes,
  letHeldGo,
  tryHeldAgain,
} from "@voice-capture/lib/held-takes"
import { microphoneOwner } from "@voice-capture/lib/owner"
import type { Take } from "@voice-capture/lib/recorder"
import {
  simulatedMicrophone,
  SPEAKING,
} from "@voice-capture/lib/simulated-microphone"
import type { KeepResult } from "@voice-capture/lib/take-kit"
import { takeKit } from "@voice-capture/lib/take-kit"
import type { TakePatternOptions } from "@voice-capture/lib/take-pattern"
import { ONE_TAKE, takePattern } from "@voice-capture/lib/take-pattern"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const SCREEN = "jobs.notes"
const FULL: KeepResult = { outcome: "full" }
const FAILED: KeepResult = { outcome: "failed" }
const kept = (id: string): KeepResult => ({ outcome: "kept", id })

const held = (screen: TakeScreen = SCREEN): HeldTake | undefined =>
  heldTakes.getSnapshot().get(screen)

/** A screen recording takes its store answers one by one, from `answers`. */
function screenOf(
  run: "kit" | "pattern",
  answers: Array<KeepResult>,
  screen: TakeScreen = SCREEN,
  options: TakePatternOptions = ONE_TAKE
): {
  say: (item: string) => Promise<void>
  ended: () => unknown
  given: Array<{ take: Take; item: string; supersedes?: string | null }>
} {
  const given: Array<{
    take: Take
    item: string
    supersedes?: string | null
  }> = []
  const ports = {
    screen,
    startRecording: simulatedMicrophone({
      now: Date.now,
      fallback: { ...SPEAKING },
    }).startRecording,
    now: Date.now,
    owner: microphoneOwner(),
  }
  const answer = (done: (result: KeepResult) => void): void => {
    const next = answers.shift()
    if (next !== undefined) setTimeout(() => done(next), 10)
  }
  const on =
    run === "kit"
      ? takeKit(
          {
            ...ports,
            keep: (take, item, done) => {
              given.push({ take, item })
              answer(done)
            },
          },
          ONE_TAKE.limits
        )
      : takePattern(
          {
            ...ports,
            keep: (take, item, supersedes, done) => {
              given.push({ take, item, supersedes })
              answer(done)
            },
            setAside: (_, done) => done(true),
            audio: () => Promise.resolve(null),
          },
          options
        )
  return {
    given,
    ended: () => on.getSnapshot().ended,
    say: async (item): Promise<void> => {
      on.tap(item)
      await vi.advanceTimersByTimeAsync(2_000)
      on.tap(item)
      await vi.advanceTimersByTimeAsync(1_000)
    },
  }
}

const again = async (screen: TakeScreen = SCREEN): Promise<void> => {
  tryHeldAgain(screen)
  await vi.advanceTimersByTimeAsync(100)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
})
afterEach(() => {
  for (const screen of heldTakes.getSnapshot().keys()) letHeldGo(screen)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe.each(["kit", "pattern"] as const)("a take run by the %s", (run) => {
  it("is held when refused, and the same take is kept by a later try, which its screen hears of", async () => {
    const on = screenOf(run, [FULL, FAILED, kept("k1")])
    await on.say("item")
    expect(on.ended()).toMatchObject({ ending: "full", held: true, seq: 1 })
    expect(held()).toEqual({ at: "held", why: "full", tries: 0 })
    await again()
    expect(held()).toEqual({ at: "held", why: "failed", tries: 1 })
    tryHeldAgain(SCREEN)
    expect(held()?.at).toBe("trying")
    // Pressed again as it tries: once is all.
    await again()
    expect(held()?.at).toBe("kept")
    expect(on.given).toHaveLength(3)
    expect(new Set(on.given.map(({ take }) => take)).size).toBe(1)
    expect(on.ended()).toMatchObject({
      ending: "kept",
      id: "k1",
      answers: "item",
      seq: 2,
    })
    // Kept, it holds no audio to try with.
    await again()
    expect(on.given).toHaveLength(3)
  })

  it("lets go of one said again, and of none for another item", async () => {
    const on = screenOf(run, [FULL, kept("k1"), kept("k2")])
    await on.say("a")
    await on.say("b")
    expect(held()?.at).toBe("held")
    await on.say("a")
    expect(held()).toBeUndefined()
    await again()
    expect(on.given).toHaveLength(3)
  })

  it("lets go of one the person closed, even as it is tried", async () => {
    const on = screenOf(run, [FULL, kept("k1")])
    await on.say("item")
    tryHeldAgain(SCREEN)
    letHeldGo(SCREEN)
    await vi.advanceTimersByTimeAsync(100)
    expect(held()).toBeUndefined()
    expect(on.ended()).toMatchObject({ ending: "kept", id: "k1" })
  })
})

it("is still held where an item keeps many takes and says another", async () => {
  const on = screenOf("pattern", [FULL, kept("k1"), kept("k2")], SCREEN, {
    ...ONE_TAKE,
    takes: { per: "many", max: 6, full: "refuse" },
  })
  await on.say("item")
  await on.say("item")
  expect(held()?.at).toBe("held")
  await again()
  expect(held()?.at).toBe("kept")
})

it("hears of one kept late only once the take under way has ended its own way", async () => {
  const on = screenOf("kit", [FULL, kept("late"), kept("next")])
  await on.say("a")
  const saying = on.say("b")
  await vi.advanceTimersByTimeAsync(500)
  await again()
  expect(held()?.at).toBe("kept")
  expect(on.ended()).toMatchObject({ ending: "full" })
  await saying
  expect(on.ended()).toMatchObject({ ending: "kept", id: "next", seq: 2 })
})

it("holds the last three screens' alone, the last refused on each", async () => {
  const screens: ReadonlyArray<TakeScreen> = [
    "jobs.notes",
    "soundbites",
    "topik.shop",
    "clock.today",
  ]
  for (const screen of screens)
    await screenOf("kit", [FULL], screen).say("item")
  expect(screens.map((screen) => held(screen)?.at)).toEqual([
    "dropped",
    ...Array.from({ length: HELD_TAKES_MAX }, () => "held"),
  ])
  await again("jobs.notes")
  expect(held("jobs.notes")?.at).toBe("dropped")
  await screenOf("kit", [FAILED], "topik.shop").say("other")
  expect(held("topik.shop")).toMatchObject({ at: "held", why: "failed" })
  expect(held("soundbites")?.at).toBe("held")
})
