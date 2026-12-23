/**
 * @vitest-environment jsdom
 */

import type { TakeShelf } from "@some-ui/voice-capture"
import {
  memorySaving,
  memoryShelf,
  simulatedMicrophone,
} from "@some-ui/voice-capture/testing"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { UNREAD_RECORDS } from "@/test-support/unread-record"
import type { ReflectionVoice } from "@/lib/reflection-voice"
import { reflectionAudioFrom, reflectionVoice } from "@/lib/reflection-voice"
import { reflections } from "@/lib/session-reflection"

/** The reflections' audio, in memory: jsdom has no IndexedDB. */
let shelf: TakeShelf
/** The voice reflections over that shelf, made anew for each test. */
let phone: ReflectionVoice

/** Puts each id's audio on the shelf. */
async function shelved(...ids: Array<string>): Promise<void> {
  for (const id of ids) await shelf.put(id, new Blob(["opus"]))
}

function voice(id: string): void {
  reflections.keep({
    id,
    sessionId: "s1",
    createdAt: "2026-10-10T09:00:00.000Z",
    atMs: 1_000,
    body: {
      kind: "voice",
      durationMs: 4_000,
      mimeType: "audio/webm",
      bytes: 3,
    },
  })
}

beforeEach(() => {
  localStorage.clear()
  shelf = memoryShelf()
  phone = reflectionVoice(memorySaving(shelf))
  voice("v1")
})

describe("letGoReflections", () => {
  it("removes the reflection, then its audio", async () => {
    await shelved("v1")
    expect(phone.letGoReflections(["v1"])).toBe(true)
    expect(reflections.getSnapshot().kept).toEqual([])
    await vi.waitFor(async () => {
      expect(await shelf.ids()).toEqual([])
    })
  })

  it("keeps the audio when the phone would not store the removal", async () => {
    await shelved("v1")
    fillStorage()
    expect(phone.letGoReflections(["v1"])).toBe(false)
    vi.restoreAllMocks()

    expect(reflections.getSnapshot().kept).toHaveLength(1)
    expect(await shelf.ids()).toEqual(["v1"])
  })
})

/** This phone's storage takes no write until mocks are restored. */
function fillStorage(): void {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError")
  })
}

const said = (): ReadonlyArray<unknown> =>
  reflections
    .getSnapshot()
    .kept.map(({ id, body }) =>
      body.kind === "voice"
        ? [id, body.onHome === true, body.deletedAt !== undefined]
        : [id]
    )

describe("a spoken reflection's audio leaving (LG1, HEARD4, AUL1)", () => {
  it.each([
    ["home holds", "letGo", false, false],
    ["home holds", "letGo", false, true],
    ["home deleted", "letGoDeleted", true, false],
    ["home deleted", "letGoDeleted", true, true],
  ] as const)(
    "goes once %s it, the reflection staying (%s, deleted: %s, storage full: %s)",
    async (_why, how, deleted, full) => {
      await shelved("v1")
      if (full) fillStorage()
      await phone.audio[how](new Set(["v1", "never-kept"]))
      expect(await phone.audio.stored()).toEqual([])
      expect(said()).toEqual([["v1", true, deleted]])

      // A later start, with room or without, never takes it for one lost.
      phone = reflectionVoice(memorySaving(shelf))
      await phone.audio.sweep()
      expect(said()).toEqual([["v1", true, deleted]])
      vi.restoreAllMocks()
      phone = reflectionVoice(memorySaving(shelf))
      await phone.audio.sweep()
      expect(said()).toEqual([["v1", true, deleted]])
    }
  )

  it("plays from home after, and its row says it isn't here", async () => {
    await shelved("v1")
    await phone.audio.letGo(new Set(["v1"]))
    const asked: Array<string> = []
    reflectionAudioFrom((id) => {
      asked.push(id)
      return Promise.resolve(null)
    })
    const takes = phone.phoneVoiceNote("s1")
    expect(takes.getSnapshot()[0]).toMatchObject({ id: "v1", away: true })
    takes.pattern.play("v1")
    await vi.waitFor(() => {
      expect(takes.pattern.getSnapshot().unplayable).toBe("v1")
    })
    expect(asked).toEqual(["v1"])
  })
})

describe("the sweep", () => {
  it("lets go of a voice note with no audio, and keeps audio no reflection names", async () => {
    await shelved("v2", "stray")
    voice("v2")
    await phone.audio.sweep()
    expect(reflections.getSnapshot().kept.map((r) => r.id)).toEqual(["v2"])
    expect(await shelf.ids()).toEqual(["v2", "stray"])
  })

  it("finishes letting go of audio whose removal failed", async () => {
    await shelved("v1")
    vi.spyOn(shelf, "remove").mockRejectedValueOnce(new Error("idb"))
    expect(phone.letGoReflections(["v1"])).toBe(true)
    await phone.audio.sweep()
    expect(await shelf.ids()).toEqual([])
  })

  it.each(UNREAD_RECORDS)(
    "SWP1: removes no audio while the reflections' record %s",
    async (_, spoil) => {
      await shelved("v1", "v2")
      const key = "some-ui:reflections"
      spoil(localStorage, key, `${key}:unreadable:`)
      window.dispatchEvent(new StorageEvent("storage", { key: null }))
      // At each start, over the record begun since at the last.
      for (const start of [1, 2, 3]) {
        if (start === 3) voice("v3")
        await phone.audio.sweep()
        expect(await shelf.ids()).toEqual(["v1", "v2"])
      }
    }
  )
})

describe("onAudioSettled", () => {
  it("tells each listener once a take's audio is written, and not before", async () => {
    vi.useFakeTimers()
    const heard = vi.fn()
    const stop = phone.onAudioSettled(heard)
    const mic = simulatedMicrophone({ now: Date.now })
    const voice = phone.phoneVoiceNote("s1", mic.startRecording)
    voice.tap(null)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(heard).not.toHaveBeenCalled()
    voice.tap(null)
    await vi.advanceTimersByTimeAsync(0)
    expect(heard).toHaveBeenCalledTimes(1)
    stop()
    voice.tap(null)
    await vi.advanceTimersByTimeAsync(3_000)
    voice.tap(null)
    await vi.advanceTimersByTimeAsync(0)
    expect(heard).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
