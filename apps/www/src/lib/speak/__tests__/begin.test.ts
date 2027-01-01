/**
 * @vitest-environment jsdom
 *
 * A note asked for from a study reminder ("Not today: say why", #4724,
 * #4756), over the real desk: what was being recorded ends and is kept
 * first, and the note starts once the microphone is free and the page shows.
 */
import { microphoneOwner } from "@some-ui/voice-capture"
import { simulatedMicrophone, SPEAKING } from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { showsMenu, SPEAK_SHAPE, speakPort } from "@/lib/speak"
import type { TestDesk } from "@/lib/takes-desk/__tests__/desk"
import { testDesk } from "@/lib/takes-desk/__tests__/desk"

let desk: TestDesk
let speak: ReturnType<typeof speakPort>
let owner: ReturnType<typeof microphoneOwner>
/** The page, which a test hides and shows. */
let hide: (hidden: boolean) => void

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  showsMenu(true)
  owner = microphoneOwner()
  desk = testDesk(
    simulatedMicrophone({ now: Date.now, fallback: SPEAKING }),
    owner,
    { max: 40, maxMs: 180_000 },
    undefined,
    SPEAK_SHAPE
  )
  let isHidden = false
  const watching = new Set<(hidden: boolean) => void>()
  hide = (hidden): void => {
    isHidden = hidden
    for (const tell of watching) tell(hidden)
  }
  speak = speakPort({ phone: () => desk.phone }, owner, (listener) => {
    listener(isHidden)
    watching.add(listener)
    return (): void => void watching.delete(listener)
  })
})
afterEach(() => {
  vi.useRealTimers()
})

const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const saying = (): string | null => {
  const { take, answers } = desk.phone.pattern.getSnapshot()
  return take.kind === "recording" ? answers : null
}

it("starts at once with nothing under way", async () => {
  speak.begin("practice:not-today")
  await pass(500)
  expect(saying()).toBe("practice:not-today")
})

it("keeps the note under way, and then starts its own", async () => {
  speak.tap("jobs")
  await pass(4_000)
  speak.begin("practice:not-today")
  await pass(1_000)
  expect(desk.listed().map(({ line }) => line)).toEqual(["jobs"])
  expect(saying()).toBe("practice:not-today")
})

it("waits for the take of the screen just left, while it is being kept", async () => {
  const screen = owner.claim("take")
  speak.begin("practice:not-today")
  await pass(2_000)
  expect(saying()).toBeNull()
  screen?.release()
  await pass(500)
  expect(saying()).toBe("practice:not-today")
})

it("starts though the last note ended a moment ago, by a tap or by its time", async () => {
  speak.tap("jobs")
  await pass(4_000)
  speak.tap("jobs")
  await pass(100)
  speak.begin("practice:not-today")
  await pass(500)
  expect(saying()).toBe("practice:not-today")

  await pass(179_800)
  speak.begin("practice:again")
  await pass(1_000)
  expect(saying()).toBe("practice:again")
})

it("starts nothing on a page hidden while it waited, until it shows", async () => {
  const screen = owner.claim("take")
  speak.begin("practice:not-today")
  await pass(1_000)
  hide(true)
  screen?.release()
  await pass(1_000)
  expect(saying()).toBeNull()
  hide(false)
  await pass(500)
  expect(saying()).toBe("practice:not-today")
})

it.each([
  ["a moment", 2_000, "practice:not-today"],
  ["three hours", 10_800_000, null],
])(
  "waits for the page to show for a few seconds alone: hidden for %s",
  async (_what, ms, said) => {
    hide(true)
    speak.begin("practice:not-today")
    await pass(ms)
    expect(saying()).toBeNull()
    hide(false)
    await pass(500)
    expect(saying()).toBe(said)
    expect(desk.phone.pattern.getSnapshot().take.kind).toBe(
      said === null ? "idle" : "recording"
    )
  }
)

it("starts nothing where the page has no menu by then", async () => {
  const screen = owner.claim("take")
  speak.begin("practice:not-today")
  await pass(1_000)
  showsMenu(false)
  screen?.release()
  await pass(1_000)
  expect(desk.phone.pattern.getSnapshot().take.kind).toBe("idle")
})
