/**
 * VO5: what home answers of a recording this phone has the audio of nowhere.
 */
import type { HomeCall } from "@some-ui/core-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type * as StillOnHome from "@/lib/home-link/still-on-home"
import type { VoiceOut } from "@/lib/voice-home/model"

const note = (id: string, of: VoiceOut["of"] = "jobs"): VoiceOut => ({
  id,
  of,
  ref: "r",
  at: "2026-10-25T03:10:00.000Z",
  contentType: "audio/webm",
})

const listing = (...ids: Array<string>): string =>
  JSON.stringify({ notes: ids.map((id) => ({ id })) })

/** What the voice record says: the pairing it is under, and what that home lost (HLS1). */
const record = vi.hoisted(
  (): { pairing: string; lost?: Record<string, string | null> } => ({
    pairing: "p1",
  })
)
vi.mock("@/lib/voice-home", () => ({
  phoneVoiceHome: (): object => ({ getSnapshot: () => record }),
}))

let module: typeof StillOnHome

beforeEach(async () => {
  vi.resetModules()
  module = await import("@/lib/home-link/still-on-home")
})

describe("asking home whether it has a recording (VO5)", () => {
  it.each([
    { says: "lists it", status: 200, body: listing("n1"), had: true },
    { says: "lists others", status: 200, body: listing("n2"), had: false },
    { says: "lists none", status: 200, body: listing(), had: false },
    {
      says: "can't be read",
      status: 200,
      body: "<html>",
      had: { status: 200 },
    },
    { says: "refuses", status: 422, body: "{}", had: { status: 422 } },
    {
      says: "fails",
      status: 503,
      body: listing("n1"),
      had: { status: 503 },
    },
  ])(
    "home $says: $had, kept for the launch only when it is an answer",
    async ({ status, body, had }) => {
      const send = vi.fn<HomeCall>(() => Promise.resolve({ status, body }))
      const ask = module.askHomeOf(send, "p1")
      expect(await ask(note("n1", "soundbite"))).toEqual(had)
      expect(send).toHaveBeenCalledWith(
        "GET",
        "/voice-notes/kept?of=soundbite&note=n1"
      )
      await ask(note("n1", "soundbite"))
      const known = typeof had === "boolean"
      expect(send).toHaveBeenCalledTimes(known ? 1 : 2)
      expect(module.homeHas({ kind: "paired", id: "p1" }, "n1")).toBe(
        known ? had : undefined
      )
      // Another home's word, and none while unpaired (HP1).
      expect(module.homeHas({ kind: "paired", id: "p2" }, "n1")).toBeUndefined()
      expect(module.homeHas({ kind: "unpaired" }, "n1")).toBeUndefined()
    }
  )

  it("one home answered it has no sound for it lacks, unasked, whatever its list names; another home is asked (HLS1)", async () => {
    const send = vi.fn<HomeCall>(() =>
      Promise.resolve({ status: 200, body: listing("n1") })
    )
    record.lost = { n1: null }
    try {
      expect(await module.askHomeOf(send, "p1")(note("n1"))).toBe(false)
      expect(module.homeHas({ kind: "paired", id: "p1" }, "n1")).toBe(false)
      expect(send).not.toHaveBeenCalled()
      expect(await module.askHomeOf(send, "p2")(note("n1"))).toBe(true)
      expect(module.homeHas({ kind: "paired", id: "p2" }, "n1")).toBe(true)
      expect(send).toHaveBeenCalledTimes(1)
    } finally {
      delete record.lost
    }
  })

  it.each([
    { status: 503, asked: ["a", "b", "c"] },
    { status: 422, asked: ["a", "b", "c"] },
    { status: 429, asked: ["a", "b"] },
    { status: 401, asked: ["a", "b"] },
  ])(
    "asks of each gone in turn, on past a $status but where home answers none of them",
    async ({ status, asked }) => {
      const of: Array<string> = []
      await module.askOfGone([note("a"), note("b"), note("c")], ({ id }) => {
        of.push(id)
        return Promise.resolve(id === "b" ? { status } : false)
      })
      expect(of).toEqual(asked)
    }
  )
})
