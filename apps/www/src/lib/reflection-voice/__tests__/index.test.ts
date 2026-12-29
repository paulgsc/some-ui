/**
 * @vitest-environment jsdom
 */

import type { TakeShelf } from "@some-ui/voice-capture"
import type { SimulatedMicrophone } from "@some-ui/voice-capture/testing"
import {
  memorySaving,
  memoryShelf,
  simulatedMicrophone,
} from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { UNREAD_RECORDS } from "@/test-support/unread-record"
import { fillStorage } from "@/lib/held-list/__tests__/storage-quota"
import type { ReflectionVoice } from "@/lib/reflection-voice"
import { reflectionAudioFrom, reflectionVoice } from "@/lib/reflection-voice"
import { reflections } from "@/lib/session-reflection"
import { giveAnswers } from "@/lib/session-reflection/__tests__/give-answers"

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
    refuseWrites()
    expect(phone.letGoReflections(["v1"])).toBe(false)
    vi.restoreAllMocks()

    expect(reflections.getSnapshot().kept).toHaveLength(1)
    expect(await shelf.ids()).toEqual(["v1"])
  })
})

/** Nothing read from home of the other phones. */
const NONE_AT_HOME: Parameters<typeof reflections.fromHome>[0] = {
  held: () => [],
  answers: () => [],
  heldAnswers: () => () => false,
  subscribe: () => () => undefined,
  watch: () => () => undefined,
  sweep: () => true,
  mayHoldAnswers: () => true,
}

/** This phone's storage takes no write until mocks are restored. */
function refuseWrites(): void {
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
      if (full) refuseWrites()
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

describe("a spoken reflection said just before the app is killed, or on a full phone (KS1)", () => {
  const KEY = "some-ui:reflections"
  let mic: SimulatedMicrophone
  let stop = (): void => undefined
  const pass = async (ms = 0): Promise<void> => {
    await vi.advanceTimersByTimeAsync(ms)
  }
  /** Says one over `supersedes`, through the phone's own takes. */
  const say = async (supersedes: string | null = null): Promise<string> => {
    const takes = phone.phoneVoiceNote("s1", mic.startRecording)
    takes.tap(1_000, supersedes)
    await pass(3_000)
    takes.tap(1_000)
    await pass()
    const { ended } = takes.pattern.getSnapshot()
    expect(ended?.ending).toBe("kept")
    return ended?.id ?? ""
  }
  /** The app opened anew, over `saved` as the list was last saved. */
  const start = async (saved?: string | null): Promise<void> => {
    if (saved === null) localStorage.removeItem(KEY)
    else if (saved !== undefined) localStorage.setItem(KEY, saved)
    // What the last page had read goes with it.
    window.dispatchEvent(new StorageEvent("storage", { key: null }))
    phone = reflectionVoice(memorySaving(shelf))
    void phone.audio.sweep()
    await pass()
  }
  const rows = (): Array<unknown> =>
    reflections
      .getSnapshot()
      .kept.map(({ id, body }) => [
        id,
        body.kind === "voice" ? (body.standing ?? "current") : body.kind,
      ])

  beforeEach(async () => {
    vi.useFakeTimers()
    mic = simulatedMicrophone({ now: Date.now })
    stop = reflections.subscribe(() => undefined)
    await shelved("v1")
  })
  afterEach(() => {
    stop()
    reflections.fromHome(NONE_AT_HOME)
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("is there as it was said when the list was not saved with it", async () => {
    const saved = localStorage.getItem(KEY)
    const id = await say("v1")
    const said = reflections.getSnapshot().kept
    await start(saved)
    expect(reflections.getSnapshot().kept).toEqual(said)
    expect(rows()).toEqual([
      [id, "current"],
      ["v1", "earlier"],
    ])
    expect(said[0]?.atMs).toBe(1_000)
    // Its entry goes at the start that finds the list saved with it.
    await start()
    expect(await shelf.unlisted()).toEqual([])
  })

  it.each([false, true])(
    "stays set aside, and since when, though the list was not saved with that (with it as said: %s)",
    async (had) => {
      const before = localStorage.getItem(KEY)
      const id = await say("v1")
      const saved = had ? localStorage.getItem(KEY) : before
      phone.phoneVoiceNote("s1", mic.startRecording).pattern.letGo(id, "phone")
      await pass()
      const aside = reflections.getSnapshot().kept
      // Home is told of it by when it was (`oweMarks`).
      expect(aside[0]).toMatchObject({
        id,
        body: { standing: "set-aside", setAsideAt: expect.any(String) },
      })
      await start(saved)
      expect(reflections.getSnapshot().kept).toEqual(aside)
    }
  )

  it("is back from a list moved aside for a row an older build couldn't read (#4416)", async () => {
    const id = await say("v1")
    // Listed, its entry is gone; then the list is moved aside, and begun again.
    await start()
    const said = reflections.getSnapshot().kept
    expect(await shelf.unlisted()).toEqual([])
    const whole = localStorage.getItem(KEY) ?? ""
    localStorage.setItem(`${KEY}:unreadable:1`, whole)
    for (const saved of ["[]", undefined, undefined]) {
      await start(saved)
      expect(reflections.getSnapshot().kept).toEqual(said)
    }
    expect(phone.letGoReflections([id])).toBe(true)
    await pass()
    await start()
    expect(rows()).toEqual([["v1", "earlier"]])
  })

  it("stays gone once let go", async () => {
    const saved = localStorage.getItem(KEY)
    const id = await say("v1")
    expect(phone.letGoReflections([id])).toBe(true)
    await pass()
    await start(saved)
    expect(rows()).toEqual([["v1", "earlier"]])
    expect(await shelf.ids()).toEqual(["v1"])
  })

  it("is kept on a phone too full for the list, beside the written ones", async () => {
    const written = {
      id: "w1",
      sessionId: "s1",
      createdAt: "2026-10-10T09:01:00.000Z",
      atMs: null,
      body: { kind: "text", text: "a line" },
    } as const
    expect(reflections.keep(written)).toBe("kept")
    fillStorage()
    const id = await say("v1")
    const all = [
      [id, "current"],
      ["w1", "text"],
      ["v1", "earlier"],
    ]
    expect(rows()).toEqual(all)
    // A written one has nowhere else to be: refused, and not shown.
    expect(reflections.keep({ ...written, id: "w2" })).toBe("failed")
    expect(rows()).toEqual(all)
    await start()
    expect(rows()).toEqual(all)
    vi.restoreAllMocks()
    expect(reflections.standAside(id, "set-aside")).toBe(true)
    await start()
    expect(rows()).toEqual([[id, "set-aside"], ...all.slice(1)])
  })

  it.each(
    [0, 60, 100].flatMap((spare) =>
      [20, 60, 100, 150].map((length) => [spare, length] as const)
    )
  )(
    "RHW1: beside it, a written one let go stays so with %i characters free, its line %i long",
    async (spare, length) => {
      const written = {
        id: crypto.randomUUID(),
        sessionId: "s1",
        createdAt: "2026-10-10T09:01:00.000Z",
        atMs: null,
        body: { kind: "text", text: "w".repeat(length) },
      } as const
      expect(reflections.keep(written)).toBe("kept")
      fillStorage(spare)
      const id = await say()
      // Its id takes the room it leaves, before the spoken one's line does.
      expect(reflections.letGo([written.id])).toBe(true)
      expect(reflections.wasLetGo(written.id)).toBe(true)
      const both = [
        [id, "current"],
        ["v1", "current"],
      ]
      expect(rows()).toEqual(both)
      await start()
      expect(rows()).toEqual(both)
    }
  )

  it.each(
    [0, 1, 2].flatMap((ids) =>
      [0, 20, 40, 60, 80, 100, 140].map((spare) => [spare, ids] as const)
    )
  )(
    "beside it, answers taken back are noted for home, in the room they leave, with %i characters free, home's copy naming %i more ids (C2928)",
    async (spare, ids) => {
      giveAnswers("s1", { worthwhile: "yes" }, null)
      if (ids > 0)
        reflections.fromHome({
          ...NONE_AT_HOME,
          answers: () => [
            {
              note: {
                id: "theirs",
                sessionId: "s1",
                createdAt: "2026-10-01T09:00:00.000Z",
                atMs: null,
                answers: { worthwhile: "no" },
                sessionCreatedAt: "2026-10-01T09:00:00.000Z",
                homeSessionIds: Array.from({ length: ids }, () =>
                  crypto.randomUUID()
                ),
              },
              writtenAt: 1,
            },
          ],
        })
      fillStorage(spare)
      const id = await say()
      // Before the spoken one's line takes that room.
      expect(giveAnswers("s1", {}, null)).toBe("kept")
      const { given, owed } = reflections.answerSets()
      expect(given).toEqual([])
      expect(owed).toMatchObject([{ sessionId: "s1" }])
      expect(reflections.getSnapshot().kept.map((r) => r.id)).toContain(id)
    }
  )

  it.each([
    ["home holds", "letGo", { onHome: true }],
    [
      "home deleted for good",
      "letGoDeleted",
      { deletedAt: expect.any(String) },
    ],
  ] as const)(
    "still shows one %s, though killed before the list said so",
    async (_, how, body) => {
      const saved = localStorage.getItem(KEY)
      const id = await say("v1")
      await phone.audio[how](new Set([id]))
      expect(await phone.audio.stored()).toEqual(["v1"])
      await start(saved)
      expect(reflections.getSnapshot().kept).toMatchObject([
        { id, body },
        { id: "v1", body: { standing: "earlier" } },
      ])
    }
  )
})
