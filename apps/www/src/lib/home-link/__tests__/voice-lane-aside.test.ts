/**
 * @vitest-environment jsdom
 *
 * The voice lane while a note let go before home had it waits, for a home that
 * takes it with its mark or for its store to keep that it was let go (LA13):
 * it holds no place and asks for no run until then, and asks for one once
 * either comes.
 */
import type { Soundbite } from "@some-ui/soundbites"
import { describe, expect, it, vi } from "vitest"

import type { Serves } from "@/lib/home-link/serves-model"
import { voiceLane } from "@/lib/home-link/voice"
import { readStores } from "@/lib/home-link/voice-candidates"
import { letGoMarks } from "@/lib/home-link/voice-marks-owed"
import { keepSoundbites } from "@/lib/soundbite-keeping"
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

const bite = (id: string): Soundbite => ({
  id,
  recordedAt: "2026-12-25T00:00:00.000Z",
  durationMs: 5000,
  mimeType: "audio/webm",
  bytes: 4,
  context: {
    source: "reminder",
    lastSessionAt: null,
    openSessions: 0,
    timeZone: "UTC",
  },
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
      expect(voiceLane.urgency()).toBe("awaited")
      fakes.serves = "fits"
      for (const listener of fakes.told) listener()
      expect(heard).toHaveBeenCalled()
      expect(voiceLane.revision()).toBe(was + 2)
      expect(voiceLane.urgency()).toBe("losable")
      stop()
      kept.mockRestore()
    }
  )

  it("moves what asks for a run once the soundbites' store is read to have kept a let-go, with none of their pages opened (#4437)", async () => {
    fakes.serves = "fits"
    const LET_GO = "2026-12-25T00:01:00.000Z"
    let bites: Array<Soundbite> = [bite("b1"), bite("b2")]
    // As the app's start hands it in (`_apk/-phone-stores.ts`).
    keepSoundbites({
      store: {
        list: () => Promise.resolve(bites),
        audio: () => Promise.resolve(null),
        subscribe: () => (): void => undefined,
        letGoDeleted: () => Promise.resolve(),
        letGoOnHome: () => Promise.resolve(),
      },
      atHome: () => undefined,
      keptWhere: () => undefined,
      audioFrom: () => undefined,
    })
    const home = phoneVoiceHome()
    // b1 waits to go; home holds b2, which only its mark is owed for.
    expect(letGoMarks.owe("b1", LET_GO, "soundbite")).toBe(true)
    expect(letGoMarks.owe("b2", LET_GO, "soundbite")).toBe(true)
    const state = home.getSnapshot()
    const kept = vi
      .spyOn(home, "getSnapshot")
      .mockReturnValue({ ...state, waiting: [note("b1")], held: ["b2"] })
    await readStores()
    const before = voiceLane.revision()
    expect(voiceLane.urgency()).toBe("awaited")

    bites = bites.map((each) => ({
      ...each,
      standing: "set-aside",
      setAsideAt: LET_GO,
    }))
    // What the watch hears as the store is read, however the pass goes on.
    const heard: Array<number> = []
    const stop = voiceLane.subscribe(() => heard.push(voiceLane.revision()))
    await readStores()
    stop()
    expect(heard).toContain(before + 3)
    // The note, its mark, and the other's mark.
    expect(voiceLane.revision()).toBe(before + 3)
    expect(voiceLane.urgency()).toBe("losable")

    // Their rows gone, each read of the store says the same all through, so
    // no run's own pass asks for another.
    bites = []
    await readStores()
    const gone: Array<number> = []
    const stopAgain = voiceLane.subscribe(() => gone.push(voiceLane.revision()))
    const reading = readStores()
    gone.push(voiceLane.revision())
    await reading
    stopAgain()
    expect(new Set(gone)).toEqual(new Set([before + 3]))
    kept.mockRestore()
  })
})
