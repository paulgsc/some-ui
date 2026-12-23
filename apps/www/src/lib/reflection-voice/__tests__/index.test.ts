/**
 * @vitest-environment jsdom
 */

import type { BlobShelf } from "@some-ui/voice-capture"
import {
  memorySaving,
  memoryShelf,
  simulatedMicrophone,
} from "@some-ui/voice-capture/testing"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { UNREAD_RECORDS } from "@/test-support/unread-record"
import type { ReflectionVoice } from "@/lib/reflection-voice"
import { reflectionVoice } from "@/lib/reflection-voice"
import { reflections } from "@/lib/session-reflection"

/** The reflections' audio, in memory: jsdom has no IndexedDB. */
let shelf: BlobShelf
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
    expect(await shelf.ids()).toEqual([])
  })

  it("keeps the audio when the phone would not store the removal", async () => {
    await shelved("v1")
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    expect(phone.letGoReflections(["v1"])).toBe(false)
    vi.restoreAllMocks()

    expect(reflections.getSnapshot().kept).toHaveLength(1)
    expect(await shelf.ids()).toEqual(["v1"])
  })
})

describe("letGoDeletedReflections (HEARD4)", () => {
  it("keeps the reflection, marked, and lets its audio go", async () => {
    await shelved("v1")
    expect(phone.letGoDeletedReflections(["v1", "never-kept"])).toBe(true)
    const [kept] = reflections.getSnapshot().kept
    expect(kept.body).toMatchObject({
      kind: "voice",
      deletedAt: expect.any(String),
    })
    expect(await shelf.ids()).toEqual([])
  })

  it("keeps the audio when the phone would not store the mark", async () => {
    await shelved("v1")
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    expect(phone.letGoDeletedReflections(["v1"])).toBe(false)
    vi.restoreAllMocks()
    expect(reflections.getSnapshot().kept[0].body).not.toHaveProperty(
      "deletedAt"
    )
    expect(await shelf.ids()).toEqual(["v1"])
  })
})

describe("sweepOrphans", () => {
  it("clears the audio of a reflection home deleted, and keeps the reflection (HEARD4)", async () => {
    await shelved("v1")
    expect(reflections.markDeleted(["v1"], "2026-11-16T12:00:00.000Z")).toBe(
      true
    )
    phone.sweepOrphans()
    await vi.waitFor(async () => {
      expect(await shelf.ids()).toEqual([])
    })
    expect(reflections.getSnapshot().kept.map((r) => r.id)).toEqual(["v1"])
  })

  it("lets go of a voice note with no audio, and keeps audio no reflection names", async () => {
    await shelved("v2", "stray")
    voice("v2")

    phone.sweepOrphans()
    await vi.waitFor(() => {
      expect(reflections.getSnapshot().kept.map((r) => r.id)).toEqual(["v2"])
    })
    expect(await shelf.ids()).toEqual(["v2", "stray"])
  })

  it("finishes letting go of audio whose removal failed", async () => {
    await shelved("v1")
    vi.spyOn(shelf, "remove").mockRejectedValueOnce(new Error("idb"))
    expect(phone.letGoReflections(["v1"])).toBe(true)
    phone.sweepOrphans()
    await vi.waitFor(async () => {
      expect(await shelf.ids()).toEqual([])
    })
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
        phone.sweepOrphans()
        await new Promise((resolve) => {
          setTimeout(resolve, 5)
        })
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
