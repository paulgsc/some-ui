/**
 * @vitest-environment jsdom
 *
 * A reminder tapped from the notifications pulled down over the app, a note
 * under way (#4724): the page is never hidden, and the reload that opens the
 * reminder's page would lose it. The note is ended and kept first, over the
 * real desk and the real tap.
 */
import { microphoneOwner } from "@some-ui/voice-capture"
import { simulatedMicrophone, SPEAKING } from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const at = vi.hoisted(
  (): { tapped: ((event: unknown) => void) | null; speak: unknown } => ({
    tapped: null,
    speak: null,
  })
)
vi.mock("virtual:build-profile", () => ({
  profile: "native-test",
  audiences: [],
  hasAudience: (): boolean => true,
}))
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    addListener: (_name: string, listener: (event: unknown) => void): void => {
      at.tapped = listener
    },
  },
}))
vi.mock("@/lib/speak", async (actual) => ({
  ...(await actual<object>()),
  phoneSpeak: (): unknown => at.speak,
}))

const { SPEAK_SHAPE, speakPort } = await import("@/lib/speak")
const { testDesk } = await import("@/lib/takes-desk/__tests__/desk")
const { listenForNudgeTaps } = await import("@/lib/study-nudge/native")

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
})
afterEach(() => {
  vi.useRealTimers()
})

it("keeps the note before the page reloads, and reloads at once with none under way", async () => {
  const desk = testDesk(
    simulatedMicrophone({ now: Date.now, fallback: SPEAKING }),
    microphoneOwner(),
    { max: 40, maxMs: 180_000 },
    undefined,
    SPEAK_SHAPE
  )
  const speak = speakPort({ phone: () => desk.phone })
  at.speak = speak
  // What is kept as the page goes: a reload takes the rest.
  const reloads: Array<readonly [url: string, kept: number]> = []
  listenForNudgeTaps((url) => reloads.push([url, desk.listed().length]))
  const notToday = { actionId: "not-today", notification: { extra: {} } }

  speak.tap("jobs")
  await vi.advanceTimersByTimeAsync(4_000)
  expect(speak.isUnderWay()).toBe(true)
  at.tapped?.(notToday)
  await vi.advanceTimersByTimeAsync(1_000)
  expect(reloads).toEqual([["/practice?say=not-today", 1]])
  expect(desk.listed().map(({ line }) => line)).toEqual(["jobs"])

  at.tapped?.(notToday)
  await vi.advanceTimersByTimeAsync(0)
  expect(reloads).toHaveLength(2)
})
