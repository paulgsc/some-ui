/**
 * @vitest-environment jsdom
 *
 * The voice lane while a note let go before home had it waits for a home that
 * takes it with its mark (LA13): it holds no place and asks for no run until
 * then, and asks for one as home says it can.
 */
import { describe, expect, it, vi } from "vitest"

import type { Serves } from "@/lib/home-link/serves-model"
import { voiceLane } from "@/lib/home-link/voice"
import { phoneVoiceHome } from "@/lib/voice-home"
import type { VoiceOut } from "@/lib/voice-home/model"

const fakes = vi.hoisted((): { serves: Serves; told: Set<() => void> } => ({
  serves: "not-yet",
  told: new Set(),
}))
vi.mock("@/lib/home-link/serves-now", async (actual) => ({
  ...(await actual<object>()),
  servesNow: (): Serves => fakes.serves,
  onServes: (listener: () => void): (() => void) => {
    fakes.told.add(listener)
    return (): void => {
      fakes.told.delete(listener)
    }
  },
}))
vi.mock("@some-ui/server-routes", async (actual) => ({
  ...(await actual<object>()),
  SERVER_CONTRACT_EPOCH: 53,
}))

const note = (id: string): VoiceOut => ({
  id,
  of: "lens",
  ref: "line",
  at: "2026-12-25T00:00:00.000Z",
  contentType: "audio/webm",
})

describe("the voice lane, for a note let go before home had it (LA13)", () => {
  it.each(["a copy of it waiting", "no room for a copy"])(
    "neither goes first nor asks for a run until home can take it with its mark, %s",
    (how) => {
      fakes.serves = "not-yet"
      const home = phoneVoiceHome()
      const id = `n-${how}`
      const was = voiceLane.revision()
      expect(home.owe(id, "2026-12-25T00:01:00.000Z", "lens")).toBe(true)
      const state = home.getSnapshot()
      const kept = vi
        .spyOn(home, "getSnapshot")
        .mockReturnValue(
          how === "no room for a copy"
            ? { ...state, roomless: [id] }
            : { ...state, waiting: [note(id)] }
        )
      const heard = vi.fn()
      const stop = voiceLane.subscribe(heard)
      // Its mark is owed, as before; the note itself isn't counted.
      expect(voiceLane.revision()).toBe(was + 1)
      expect(voiceLane.goesFirst?.()).toBe(false)
      fakes.serves = "fits"
      for (const listener of fakes.told) listener()
      expect(heard).toHaveBeenCalled()
      expect(voiceLane.revision()).toBe(was + 2)
      expect(voiceLane.goesFirst?.()).toBe(true)
      stop()
      kept.mockRestore()
    }
  )
})
