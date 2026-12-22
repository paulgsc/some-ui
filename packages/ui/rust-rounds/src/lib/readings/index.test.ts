/**
 * The readings a phone keeps (RR40, #4156). The family: what the phone holds
 * of the week (nothing, all of it, or all but a folded-in ticket's), what
 * asking comes to (the file, another week's, one that isn't readings,
 * nothing), how full the phone is, and a second ask while one is out.
 */
import type { ReadingsFile } from "@rust-rounds/lib/formats/chapter"
import { readingsFile } from "@rust-rounds/lib/formats/chapter"
import type { Week } from "@rust-rounds/lib/formats/week"
import type { AskReadings } from "@rust-rounds/lib/readings"
import {
  chapterIn,
  readingsKept,
  takeAllReadings,
  weekReadings,
} from "@rust-rounds/lib/readings"
import { TALLOWBROOK_WEEK_FILE } from "@rust-rounds/lib/sample-week/tallowbrook"
import { readWeek } from "@rust-rounds/lib/week-check"
import { CONTENT_CACHES, inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it, vi } from "vitest"

const sample = readWeek(TALLOWBROOK_WEEK_FILE)
if (!sample.ok) throw new Error("the sample week doesn't read")

/** The sample week as `id`, its first ticket pointing at `chapters`. */
const week = (id: string, ...chapters: Array<string>): Week => ({
  ...sample.week,
  id,
  tickets: sample.week.tickets.map((ticket, i) =>
    i > 0
      ? ticket
      : {
          ...ticket,
          readings: chapters.map((chapter) => ({
            for: { kind: "ticket" },
            source: "std",
            what: "What",
            part: "Part",
            why: "Why",
            minutes: 1,
            url: "https://doc.rust-lang.org/std/",
            chapter,
          })),
        }
  ),
})

const file = (id: string, ...chapters: Array<string>): ReadingsFile =>
  readingsFile(
    id,
    chapters.map((chapter) => ({
      id: chapter,
      what: "What",
      passage: [{ kind: "text", text: "Words.", depth: 0 }],
      credit: "Whose.",
      url: "https://doc.rust-lang.org/std/",
      plain: ["Plainly."],
    }))
  )

const serves =
  (...files: Array<ReadingsFile>): AskReadings =>
  (id) => {
    const body = files.find((each) => each.week === id)
    return Promise.resolve(
      body === undefined ? { kind: "missed" } : { kind: "file", body }
    )
  }

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0)
  })

describe("a week's readings on the phone", () => {
  it("are asked for once, kept, and open with no connection after", async () => {
    const storage = inMemoryStorage()
    const ask = vi.fn(serves(file("2027-w02", "rr-101-1")))
    const open = week("2027-w02", "rr-101-1")
    const first = weekReadings(open, storage, ask)
    first.ask()
    first.ask()
    expect(first.getSnapshot().asked).toBe("asking")
    await settle()
    expect(ask).toHaveBeenCalledTimes(1)
    expect(first.getSnapshot().asked).toBeNull()
    const again = weekReadings(open, storage, serves())
    again.ask()
    expect(again.getSnapshot().asked).toBeNull()
    expect(chapterIn(again.getSnapshot().file, "rr-101-1")?.what).toBe("What")
  })

  it("are asked for again when a folded-in ticket names a chapter they lack", async () => {
    const storage = inMemoryStorage()
    const before = week("2027-w02", "a-1")
    await takeAllReadings(storage, [before], serves(file("2027-w02", "a-1")))
    const grown = weekReadings(
      week("2027-w02", "a-1", "b-1"),
      storage,
      serves(file("2027-w02", "a-1", "b-1"))
    )
    expect(chapterIn(grown.getSnapshot().file, "a-1")).not.toBeNull()
    grown.ask()
    await settle()
    expect(chapterIn(grown.getSnapshot().file, "b-1")).not.toBeNull()
  })

  it.each([
    ["no answer", serves()],
    [
      "another week's",
      (): ReturnType<AskReadings> =>
        Promise.resolve({ kind: "file", body: file("2027-w03", "a-1") }),
    ],
    [
      "what isn't readings",
      (): ReturnType<AskReadings> =>
        Promise.resolve({ kind: "file", body: { chapters: 1 } }),
    ],
  ])(
    "say they aren't here after %s, and can be asked for again",
    async (_, ask) => {
      const storage = inMemoryStorage()
      const readings = weekReadings(week("2027-w02", "a-1"), storage, ask)
      readings.ask()
      await settle()
      expect(readings.getSnapshot()).toEqual({ file: null, asked: "missed" })
      expect(readingsKept(storage)).toEqual([])
      readings.ask()
      expect(readings.getSnapshot().asked).toBe("asking")
    }
  )

  it("let the oldest week go at the cap, and ask nothing for a week with none", async () => {
    const storage = inMemoryStorage()
    const { cap } = CONTENT_CACHES.readings
    const ids = Array.from({ length: cap + 1 }, (_, i) => `2027-w${10 + i}`)
    for (const id of ids)
      await takeAllReadings(storage, [week(id, "a-1")], serves(file(id, "a-1")))
    expect(readingsKept(storage).map((each) => each.week)).toEqual(ids.slice(1))
    const ask = vi.fn(serves())
    await takeAllReadings(storage, [sample.week], ask)
    expect(ask).not.toHaveBeenCalled()
  })
})
