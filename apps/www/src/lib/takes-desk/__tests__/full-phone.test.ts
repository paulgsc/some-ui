/**
 * @vitest-environment jsdom
 *
 * FP1 (#4253) over both desks: a shelf with no room, and a list the
 * browser's storage refuses, lose nothing said. It is held, and once there is
 * room it is kept on its item, with its audio and when it was said.
 */
import type { BlobShelf } from "@some-ui/voice-capture"
import {
  heldTakes,
  microphoneOwner,
  ON_PHONE,
  ShelfFullError,
} from "@some-ui/voice-capture"
import {
  memoryShelf,
  simulatedMicrophone,
  throwHeldAway,
} from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { deskList } from "@/lib/takes-desk"
import { createPatternTakes } from "@/lib/takes-desk/pattern"
import { createTakes } from "@/lib/takes-desk/runtime"

const LIMITS = { max: 10, maxMs: 60_000 }
const KEY = "full-phone"

type Say = () => Promise<void>

/** One desk over `shelf`, on the simulated microphone; `say` records a take. */
function deskOver(kind: "kit" | "pattern", shelf: BlobShelf): Say {
  const mic = simulatedMicrophone({ now: Date.now })
  const ports = {
    screen: "test",
    startRecording: mic.startRecording,
    audio: shelf,
    takes: deskList(KEY, LIMITS.max),
    saving: (): void => undefined,
    now: Date.now,
    newId: (): string => crypto.randomUUID(),
    owner: microphoneOwner(),
  }
  if (kind === "kit") {
    const desk = createTakes({ ...ports, atHome: () => "notHeld" }, LIMITS)
    return async () => {
      desk.start("line")
      await vi.advanceTimersByTimeAsync(4_000)
      desk.stop()
      await vi.advanceTimersByTimeAsync(100)
    }
  }
  const { pattern } = createPatternTakes(
    { ...ports, kept: () => ON_PHONE, from: null },
    LIMITS
  )
  return async () => {
    pattern.tap("line")
    await vi.advanceTimersByTimeAsync(4_000)
    pattern.tap("line")
    await vi.advanceTimersByTimeAsync(100)
  }
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
})

afterEach(() => {
  throwHeldAway()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe.each(["kit", "pattern"] as const)("FP1 on a %s desk", (kind) => {
  it.each([
    {
      what: "the shelf has no room",
      why: "full",
      refuse: (shelf: BlobShelf): void => {
        vi.spyOn(shelf, "put").mockRejectedValueOnce(new ShelfFullError())
      },
    },
    {
      what: "the browser's storage refuses the list",
      why: "failed",
      refuse: (): void => {
        vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
          throw new DOMException("full", "QuotaExceededError")
        })
      },
    },
  ])(
    "keeps what was said when $what, once asked again",
    async ({ why, refuse }) => {
      const shelf = memoryShelf()
      refuse(shelf)
      const say = deskOver(kind, shelf)
      await say()
      const saidBy = Date.now()
      const list = deskList(KEY, LIMITS.max)
      expect(list.read()).toEqual([])
      const held = heldTakes.getSnapshot().at(0)
      expect(held).toMatchObject({ why, trying: false })

      // An hour on, with room made.
      await vi.advanceTimersByTimeAsync(3_600_000)
      heldTakes.keep(held?.id ?? 0)
      await vi.advanceTimersByTimeAsync(100)
      expect(heldTakes.getSnapshot()).toEqual([])
      const kept = list.read().at(0)
      expect(kept).toMatchObject({ line: "line" })
      expect(kept?.takenAt).toBeLessThanOrEqual(saidBy)
      expect(await shelf.ids()).toEqual([kept?.id])
    }
  )
})
