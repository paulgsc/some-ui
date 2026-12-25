import { microphoneOwner } from "@voice-capture/lib/owner"
import type { Recording, Take } from "@voice-capture/lib/recorder"
import { claimedRoom, setStorageRoom, withRoom } from "@voice-capture/lib/room"
import type { TakeDeadlines } from "@voice-capture/lib/take"
import type { TakeEnded } from "@voice-capture/lib/take-kit"
import {
  TAKE_ENDING_WORDS,
  takeEndingSaid,
  takeKit,
} from "@voice-capture/lib/take-kit"
import { ONE_TAKE, takePattern } from "@voice-capture/lib/take-pattern"
import { afterEach, describe, expect, it, vi } from "vitest"

afterEach(() => {
  setStorageRoom(null)
})

const full = (): Error => new Error("full")

describe("withRoom", () => {
  it("writes only when the check passes, asked for the write's growth", async () => {
    const asked: Array<number> = []
    setStorageRoom((bytes) => {
      asked.push(bytes)
      return Promise.resolve(bytes <= 100)
    })
    await expect(
      withRoom(100, () => Promise.resolve("kept"), full)
    ).resolves.toBe("kept")
    let wrote = false
    await expect(
      withRoom(
        101,
        () => {
          wrote = true
          return Promise.resolve()
        },
        full
      )
    ).rejects.toThrow("full")
    expect(wrote).toBe(false)
    expect(asked).toEqual([100, 101])
  })

  it("runs a write that grows nothing without asking, even on a full device", async () => {
    let asked = 0
    setStorageRoom(() => {
      asked += 1
      return Promise.resolve(false)
    })
    const claims: Array<number> = []
    await withRoom(-50, (claim) => Promise.resolve(claims.push(claim)), full)
    await withRoom(0, (claim) => Promise.resolve(claims.push(claim)), full)
    expect(claims).toEqual([0, 0])
    expect(asked).toBe(0)
  })

  it("counts what overlapping writes claimed, until each settles", async () => {
    const asked: Array<number> = []
    setStorageRoom((bytes) => {
      asked.push(bytes)
      return Promise.resolve(true)
    })
    let settle: () => void = () => undefined
    const first = withRoom(
      30,
      () =>
        new Promise<void>((resolve) => {
          settle = resolve
        }),
      full
    )
    await Promise.resolve()
    expect(claimedRoom()).toBe(30)
    await withRoom(20, () => Promise.resolve(), full)
    expect(asked).toEqual([30, 50])
    settle()
    await first
    expect(claimedRoom()).toBe(0)
  })

  it("lets a write through when the check cannot measure", async () => {
    setStorageRoom(() => Promise.reject(new Error("no database")))
    await expect(withRoom(1, () => Promise.resolve(1), full)).resolves.toBe(1)
    expect(claimedRoom()).toBe(0)
  })
})

/** A runtime on a microphone that opens at once; `opened` counts openings. */
function driven(
  over: "kit" | "pattern",
  maxMs: number,
  deadlines?: TakeDeadlines
): {
  readonly opened: () => number
  readonly tap: () => void
  readonly leave: () => void
  readonly ended: () => TakeEnded | null
} {
  let opened = 0
  const ports = {
    screen: "jobs.notes" as const,
    startRecording: (): Promise<Recording> => {
      opened += 1
      return Promise.resolve({
        level: (): number => 0.5,
        finish: (): Promise<Take> =>
          Promise.resolve({
            blob: new Blob(["said"]),
            mimeType: "audio/webm",
            durationMs: 3_000,
          }),
        discard: (): void => undefined,
      })
    },
    now: Date.now,
    owner: microphoneOwner(),
    deadlines,
  }
  const limits = { minMs: 1_000, maxMs }
  if (over === "kit") {
    const kit = takeKit(
      { ...ports, keep: (_t, _a, done) => done({ outcome: "kept", id: "k" }) },
      limits
    )
    return {
      opened: () => opened,
      tap: () => kit.tap("item"),
      leave: kit.leave,
      ended: () => kit.getSnapshot().ended,
    }
  }
  const pattern = takePattern(
    {
      ...ports,
      keep: (_t, _a, _s, done) => done({ outcome: "kept", id: "k" }),
      setAside: () => undefined,
      audio: () => Promise.resolve(null),
    },
    { ...ONE_TAKE, limits }
  )
  return {
    opened: () => opened,
    tap: () => pattern.tap("item"),
    leave: pattern.leave,
    ended: () => pattern.getSnapshot().ended,
  }
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve()
}

describe.each(["kit", "pattern"] as const)(
  "FP1: a take started through the %s",
  (over) => {
    it.each([
      [60_000, 300_000],
      [180_000, 900_000],
      // A longer one still asks for three minutes'.
      [1_800_000, 900_000],
    ])(
      "of %i ms at most opens no microphone without %i bytes of room, and says the phone is full",
      async (maxMs, bytes) => {
        let left = bytes - 1
        const asked: Array<string> = []
        setStorageRoom((need, why) => {
          asked.push(why)
          return Promise.resolve(need <= left)
        })
        const take = driven(over, maxMs)
        take.tap()
        await settle()
        expect(take.opened()).toBe(0)
        const ended = take.ended()
        expect(ended).toMatchObject({ ending: "blocked", reason: "full" })
        expect(ended && takeEndingSaid(TAKE_ENDING_WORDS, ended)).toMatch(
          /phone is full/
        )
        expect(asked).toEqual(["start"])

        left = bytes
        take.tap()
        await settle()
        expect(take.opened()).toBe(1)
        take.tap()
        await settle()
        expect(take.ended()).toMatchObject({ ending: "kept" })
      }
    )

    it("starts when the room can't be measured", async () => {
      setStorageRoom(() => Promise.reject(new Error("no database")))
      const take = driven(over, 60_000)
      take.tap()
      await settle()
      expect(take.opened()).toBe(1)
    })

    it("opens nothing once its deadline passed while the room was measured, and frees the microphone", async () => {
      let measured: (fits: boolean) => void = () => undefined
      setStorageRoom(
        () =>
          new Promise((resolve) => {
            measured = resolve
          })
      )
      const take = driven(over, 60_000, { openMs: 20, finishMs: 20 })
      take.tap()
      await vi.waitFor(() => {
        expect(take.ended()).toMatchObject({
          ending: "blocked",
          reason: "failed",
        })
      })
      measured(true)
      await settle()
      expect(take.opened()).toBe(0)
      setStorageRoom(null)
      take.tap()
      await settle()
      expect(take.opened()).toBe(1)
    })

    it("opens nothing for one let go while the room is measured, and frees the microphone", async () => {
      let measured: (fits: boolean) => void = () => undefined
      setStorageRoom(
        () =>
          new Promise((resolve) => {
            measured = resolve
          })
      )
      const take = driven(over, 60_000)
      take.tap()
      await settle()
      take.leave()
      measured(true)
      await settle()
      expect(take.opened()).toBe(0)
      expect(take.ended()).toMatchObject({ ending: "early" })
      setStorageRoom(() => Promise.resolve(true))
      take.tap()
      await settle()
      expect(take.opened()).toBe(1)
    })
  }
)
