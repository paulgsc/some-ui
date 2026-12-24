/**
 * The game bites and the voice record as the app makes them, over audio held
 * in memory (jsdom has no IndexedDB): what a test's `vi.mock` of
 * `@/lib/game-bites` and `@/lib/voice-home` hands out.
 */
import { fakeClock } from "@/test-support/fake-clock"
import type { KeptBite } from "@some-ui/game-week"
import { memoryShelf } from "@some-ui/voice-capture/testing"

import type { GameBites } from "@/lib/game-bites/runtime"
import { createGameBites } from "@/lib/game-bites/runtime"
import type { VoiceHome } from "@/lib/voice-home/runtime"
import { createVoiceHome } from "@/lib/voice-home/runtime"

export function gameBitesInMemory(): { phoneGameBites: () => GameBites } {
  const clock = fakeClock(Date.now())
  const bites = createGameBites({
    storage: localStorage,
    shelf: memoryShelf(),
    now: clock.now,
    after: clock.after,
    onVisibility: () => (): void => undefined,
  })
  return { phoneGameBites: () => bites }
}

export function voiceHomeInMemory(): { phoneVoiceHome: () => VoiceHome } {
  const home = createVoiceHome({
    storage: localStorage,
    shelf: memoryShelf(),
    encode: () => Promise.resolve({ base64: "YQ==", sha256: "a" }),
    now: () => Date.now(),
  })
  return { phoneVoiceHome: () => home }
}

/** A bite said at a game, let go home at once. */
export const biteOf = (id: string): KeptBite => ({
  id,
  gameId: "401772981",
  at: "2026-12-22T01:00:00.000Z",
  contentType: "audio/webm",
  durationMs: 4_000,
  fields: { how: "said-first", strip: "", watching: "1" },
  holdUntil: 0,
})
