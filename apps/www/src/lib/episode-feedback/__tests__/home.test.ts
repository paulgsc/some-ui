import { describe, expect, it } from "vitest"
/**
 * @vitest-environment node
 *
 * SFEED6 (#2745), #4269: the notes home keeps on a feed's episodes
 * (`GET /feeds/:feed/notes`), read and laid beside this phone's.
 */
import type { Held } from "@/lib/home-link/home-copy"

import type { Note } from "@/lib/episode-feedback"
import {
  everyNote,
  noteFromHome,
  waitingFeeds,
} from "@/lib/episode-feedback/home"
import { notesOf } from "@/lib/episode-feedback/home-notes"

/** One of home's records on the call, as `notesOf` keeps it: `writtenAt` at `minute` past three. */
const atHome = (id: string, minute: number, over: object = {}): Held => ({
  id,
  feed: "call",
  episode: "2026-11-13",
  atMs: 1,
  categories: ["pacing"],
  take: null,
  writtenAt: `2026-11-14T03:0${String(minute)}:00.000Z`,
  storedAt: "2026-11-14T04:00:00.000Z",
  ...over,
})

describe("every note the owner left, whichever phone left it (#4269)", () => {
  it("keeps home's list as given, each with the feed it was asked for", () => {
    const { feed: _asked, ...given } = atHome("a", 1)
    expect(notesOf("report").parse({ notes: [given, { noId: true }] })).toEqual(
      [{ ...given, feed: "report" }]
    )
    expect(notesOf("call").safeParse({ notes: "none" }).success).toBe(false)
  })

  it("reads one of home's as the phone keeps a note, spoken or not", () => {
    const { storedAt, take: _none, ...kept } = atHome("a", 1)
    expect(noteFromHome(atHome("a", 1))).toEqual({ note: kept, storedAt })
    expect(noteFromHome(atHome("a", 1, { take: "t" }))?.note.take).toBe("t")
  })

  it("passes over one this build can't read", () => {
    for (const over of [{ categories: ["aLaterOne"] }, { storedAt: "" }])
      expect(noteFromHome(atHome("a", 1, over))).toBeNull()
  })

  it("lists home's and what home doesn't list yet, each once, oldest written first", () => {
    const mine = [atHome("both", 1), atHome("unsent", 2)].flatMap(
      (record): ReadonlyArray<Note> => {
        const read = noteFromHome(record)
        return read === null ? [] : [read.note]
      }
    )
    const home = [atHome("theirs", 3), atHome("both", 1)]
    const ids = (held: ReadonlyArray<Held>, own = mine): Array<string> =>
      everyNote(own, held).notes.map(({ id }) => id)
    expect(ids(home)).toEqual(["both", "unsent", "theirs"])
    expect(ids([])).toEqual(["both", "unsent"])
    expect(ids(home, [])).toEqual(["both", "theirs"])
    expect([...everyNote(mine, home).storedAt.keys()].sort()).toEqual([
      "both",
      "theirs",
    ])
  })
})

describe("the feeds whose notes wait on an older home (#3035)", () => {
  it("names only feeds home keeps none on yet that have a note, in the feeds' order", () => {
    const notYet = new Set([
      "rust-essay",
      "cards-essay",
      "interview-essay",
    ] as const)
    expect(
      waitingFeeds(notYet, [
        { feed: "rust-essay" },
        { feed: "call" },
        { feed: "cards-essay" },
        { feed: "rust-essay" },
      ])
    ).toEqual(["cards-essay", "rust-essay"])
    expect(waitingFeeds(notYet, [{ feed: "call" }])).toEqual([])
  })
})
