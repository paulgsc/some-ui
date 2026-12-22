/**
 * @vitest-environment jsdom
 *
 * When the phone downloads the open week's readings (RR40, #4156). The
 * family: the app opened in view or not, with a week or none, a week kept
 * while it is open, and one missed, then asked again as it comes back in
 * view, until this phone lacks none.
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import type { AskReadings, WeeksHeld, WeeksStore } from "@some-ui/rust-rounds"
import { QUILLMOSS_WEEK, readingsKept } from "@some-ui/rust-rounds"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { followReadings } from "@/lib/rust-rounds/readings"

const CHAPTER = "rr-1-1"

const WEEK = {
  ...QUILLMOSS_WEEK,
  tickets: QUILLMOSS_WEEK.tickets.map((ticket) => ({
    ...ticket,
    readings: [
      {
        for: { kind: "ticket" as const },
        source: "std" as const,
        what: "What",
        part: "Part",
        why: "Why",
        minutes: 1,
        url: "https://doc.rust-lang.org/std/",
        chapter: CHAPTER,
      },
    ],
  })),
}

const HELD: WeeksHeld = {
  weeks: [{ week: WEEK, sha256: "a", runs: {}, ended: [] }],
  unread: [],
}

const BODY = {
  schema: "some-ui.rust-readings/1",
  week: WEEK.id,
  chapters: [
    {
      id: CHAPTER,
      what: "What",
      passage: [{ kind: "text", text: "Words.", depth: 0 }],
      credit: "Whose.",
      url: "https://doc.rust-lang.org/std/",
      plain: ["Plainly."],
    },
  ],
}

/** A store the test keeps weeks in, as the exchange does. */
function weeksStore(first: WeeksHeld): WeeksStore {
  let held = first
  const listeners = new Set<() => void>()
  return {
    held: () => held,
    hold: (next): boolean => {
      held = next
      for (const listener of listeners) listener()
      return true
    },
    subscribe: (listener): (() => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

const show = (state: DocumentVisibilityState): void => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state)
  document.dispatchEvent(new Event("visibilitychange"))
}

const answers = (body: unknown): AskReadings =>
  vi.fn<AskReadings>().mockResolvedValue({ kind: "file", body })

let stop = (): void => undefined

describe("downloading the open week's readings", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(WEEK.opens) })
    show("visible")
  })
  afterEach(() => {
    stop()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("asks as the app opens in view, and no more once this phone has them", async () => {
    const storage = inMemoryStorage()
    const ask = answers(BODY)
    stop = followReadings(weeksStore(HELD), storage, ask)
    await vi.waitFor(() => expect(readingsKept(storage)).toHaveLength(1))
    show("hidden")
    show("visible")
    expect(ask).toHaveBeenCalledOnce()
  })

  it("asks as a week is kept, whether or not the app is in view", () => {
    show("hidden")
    const ask = answers(BODY)
    const weeks = weeksStore({ weeks: [], unread: [] })
    stop = followReadings(weeks, inMemoryStorage(), ask)
    expect(ask).not.toHaveBeenCalled()
    weeks.hold(HELD)
    expect(ask).toHaveBeenCalledExactlyOnceWith(WEEK.id)
  })

  it("asks again for one that was missed as the app comes back in view, until stopped", async () => {
    const storage = inMemoryStorage()
    const ask = vi.fn<AskReadings>().mockResolvedValue({ kind: "missed" })
    stop = followReadings(weeksStore(HELD), storage, ask)
    await Promise.resolve()
    show("hidden")
    expect(ask).toHaveBeenCalledTimes(1)
    show("visible")
    expect(ask).toHaveBeenCalledTimes(2)
    stop()
    show("visible")
    expect(ask).toHaveBeenCalledTimes(2)
  })
})
