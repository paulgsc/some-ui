/**
 * @vitest-environment jsdom
 *
 * The way-in runtime on the page (RD3b): what it stamps, what a reminder's
 * reload hands on, and what the page and MainActivity tell it.
 */
import type { EngagementEvent } from "@some-ui/engagement"
import { setEngagementSink } from "@some-ui/engagement"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type * as EntryModule from "@/lib/practice-entry"
import { createPracticeEntry } from "@/lib/practice-entry"
import {
  HAND_OFF_MS,
  handOff,
  takeHandOff,
  warmHandOff,
} from "@/lib/practice-entry/hand-off"

const AT = "2026-12-16T12:00:00.000Z"
const read = {
  pipeline: "topik",
  affordance: "routine-read-aloud",
  surface: "apk",
  at: AT,
} as const

describe("ENT2: the practice's own evidence carries its way in", () => {
  it("stamps a practice's taken and left, and nothing else", () => {
    const entry = createPracticeEntry(
      () => {},
      () => "w1"
    )
    // No way in yet: unknown, so nothing is stamped.
    expect(entry.stamp({ ...read, kind: "taken" })).toEqual({
      ...read,
      kind: "taken",
    })
    entry.feed({ k: "began", launch: "cold", mark: null })
    entry.feed({ k: "at", path: "/foyer" })
    entry.feed({ k: "at", path: "/practice" })
    expect(entry.stamp({ ...read, kind: "taken" })).toEqual({
      ...read,
      kind: "taken",
      entry: "w1",
    })
    const left: EngagementEvent = {
      ...read,
      kind: "left",
      startedAt: AT,
      place: "echo",
    }
    expect(entry.stamp(left)).toEqual({ ...left, entry: "w1" })
    // An offer of TOPIK's, Clock's own open, another practice's card.
    for (const other of [
      { ...read, kind: "offered" },
      { ...read, affordance: "next-lesson", kind: "taken" },
      {
        pipeline: "clock",
        affordance: "practice-offer",
        surface: "apk",
        at: AT,
        kind: "taken",
      },
      {
        pipeline: "rust-rounds",
        affordance: "card",
        surface: "apk",
        at: AT,
        kind: "taken",
      },
    ] as const satisfies ReadonlyArray<EngagementEvent>)
      expect(entry.stamp(other)).toEqual(other)
  })
})

describe("ENT2: a reminder's reload hands on its way in", () => {
  beforeEach(() => sessionStorage.clear())

  it("hands the next page a reminder, launched as the tap was, once", () => {
    handOff("warm", 1_000)
    expect(takeHandOff(1_500)).toEqual({
      launch: "warm",
      mark: { practice: null, way: { route: "reminder" } },
    })
    expect(takeHandOff(1_600)).toBeNull()
  })

  it("is no hand-off once it has waited too long, or isn't one", () => {
    handOff("cold", 1_000)
    expect(takeHandOff(1_000 + HAND_OFF_MS + 1)).toBeNull()
    sessionStorage.setItem("some-ui:practice-entry-hand-off", "{nope")
    expect(takeHandOff()).toBeNull()
    sessionStorage.setItem(
      "some-ui:practice-entry-hand-off",
      JSON.stringify({ launch: "hot", at: Date.now() })
    )
    expect(takeHandOff()).toBeNull()
  })

  it("is made warm by a later word that the app was open, only while it waits", () => {
    handOff("cold", 1_000)
    warmHandOff(1_200)
    expect(takeHandOff(1_300)?.launch).toBe("warm")
    // None waiting, or one too old: nothing is written.
    warmHandOff(2_000)
    expect(takeHandOff(2_000)).toBeNull()
    handOff("cold", 1_000)
    warmHandOff(1_000 + HAND_OFF_MS + 1)
    expect(takeHandOff(1_000)?.launch).toBe("cold")
  })
})

describe("ENT2: the page's runtime, as main.tsx installs it", () => {
  let state: DocumentVisibilityState = "visible"
  beforeEach(() => {
    vi.resetModules()
    sessionStorage.clear()
    state = "visible"
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => state,
    })
  })
  afterEach(() => {
    Reflect.deleteProperty(document, "visibilityState")
    setEngagementSink(null)
  })

  /** A fresh page: the runtime installed over a router at `first`. */
  async function page(first: string): Promise<{
    sent: Array<EngagementEvent>
    go: (path: string) => void
    module: typeof EntryModule
  }> {
    const engagement = await import("@some-ui/engagement")
    const sent: Array<EngagementEvent> = []
    engagement.setEngagementSink((e) => sent.push(e))
    const module = await import("@/lib/practice-entry")
    let path = first
    let listener: ((p: string) => void) | null = null
    module.installPracticeEntry({
      pathname: () => path,
      onPlace: (l): (() => void) => {
        listener = l
        return (): void => {}
      },
    })
    return {
      sent,
      go: (to): void => {
        path = to
        listener?.(to)
      },
      module,
    }
  }

  const ways = (
    sent: ReadonlyArray<EngagementEvent>
  ): Array<ReadonlyArray<string | undefined>> =>
    sent.flatMap((e) =>
      e.kind === "entered" ? [[e.route, e.launch, e.offer]] : []
    )

  it("a page a wing's icon started at Practice Home is a direct way in, cold", async () => {
    const { sent } = await page("/practice")
    expect(ways(sent)).toEqual([["direct", "cold", undefined]])
  })

  it("Now's Open marks Clock's suggestion with its offer", async () => {
    const { sent, go, module } = await page("/clock")
    module.markWayIn("topik", { route: "clock-offer", offer: "o-1" })
    go("/practice")
    expect(ways(sent)).toEqual([["clock-offer", "cold", "o-1"]])
  })

  it("back at the front, or brought there by a notification, the next way in is warm", async () => {
    const { sent, go } = await page("/clock")
    state = "hidden"
    document.dispatchEvent(new Event("visibilitychange"))
    state = "visible"
    document.dispatchEvent(new Event("visibilitychange"))
    go("/foyer")
    go("/rust-rounds")
    expect(ways(sent)).toEqual([["direct", "warm", undefined]])
  })

  it("a wing's icon on the open app is a direct way in, warm, before the page hears it come to the front", async () => {
    const { sent, go, module } = await page("/clock")
    module.markWingIcon("/practice")
    go("/practice")
    expect(ways(sent)).toEqual([["direct", "warm", undefined]])
  })

  it("a wing's icon on the screen it opens leaves no mark for the next step to take", async () => {
    const { sent, go, module } = await page("/clock")
    go("/foyer")
    go("/practice")
    module.markWingIcon("/practice")
    go("/sessions/s1")
    expect(ways(sent)).toEqual([["direct", "cold", undefined]])
  })

  // MainActivity's event is posted to a later turn and the plugin's tap is
  // sent at once, so on a device the page can hear them in either order.
  it.each([
    ["the word before the tap", ["launch", "tap"]],
    ["the tap before the word", ["tap", "launch"]],
  ] as const)(
    "MainActivity's someui:launch makes a reminder's reload warm, %s",
    async (_, order) => {
      const first = await page("/clock")
      for (const step of order)
        if (step === "launch") window.dispatchEvent(new Event("someui:launch"))
        else first.module.handOffReminder()
      // The reload: a new page at what the reminder opens.
      vi.resetModules()
      const second = await page("/practice")
      expect(ways(second.sent)).toEqual([["reminder", "warm", undefined]])
    }
  )
})
