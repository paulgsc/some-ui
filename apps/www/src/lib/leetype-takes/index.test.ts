/**
 * @vitest-environment jsdom
 */

import type { TakeShelf, HomeHolds } from "@some-ui/voice-capture"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { memorySaving, memoryShelf } from "@some-ui/voice-capture/testing"

import {
  leetypeDesk,
  leetypeNotesAtHome,
  spokenTakesOn,
} from "@/lib/leetype-takes"

/** The takes' audio, in memory: jsdom has no IndexedDB. */
let shelf: TakeShelf
/** The port and export over a desk on that shelf, made anew for each test. */
let spoken: ReturnType<typeof spokenTakesOn>

const NOTE = {
  take: null,
  file: "t1-01",
  screen: "s15",
  prompt: "Tell it to a colleague.",
  rubric: ["one", "two"],
  ticks: ["one"],
  typed: "on the bus",
}

beforeEach(() => {
  localStorage.clear()
  leetypeNotesAtHome(() => (): HomeHolds => "notHeld")
  shelf = memoryShelf()
  spoken = spokenTakesOn(leetypeDesk(memorySaving(shelf)))
})

describe("phoneSpokenTakes", () => {
  it("keeps each answer's note for the export", () => {
    spoken.phoneSpokenTakes().note(NOTE)
    const { notes } = spoken.leetypeTakesForExport()
    expect(notes).toEqual([
      expect.objectContaining({ ...NOTE, id: expect.any(String) }),
    ])
  })

  it("refuses a note past forty while home holds none, and says it is full, evicting none", () => {
    const takes = spoken.phoneSpokenTakes()
    for (let index = 0; index < 40; index++) {
      takes.note({ ...NOTE, typed: String(index) })
    }
    expect(takes.getSnapshot()).toMatchObject({
      noRoom: "untilHome",
      noNoteRoom: "untilHome",
    })
    takes.note({ ...NOTE, typed: "one too many" })
    const { notes } = spoken.leetypeTakesForExport()
    expect(notes).toHaveLength(40)
    expect(notes.map(({ typed }) => typed)).not.toContain("one too many")
    expect(notes.map(({ typed }) => typed)).toContain("0")
  })

  it("has a note this build couldn't read back once it can, in the place of one home has just said it holds where forty are kept (UR1)", () => {
    const KEY = "some-ui:leetype-take-notes"
    const noted = (id: string, notedAt: number): object => ({
      ...NOTE,
      id,
      notedAt,
    })
    const held = new Set<string>()
    const homeSays = (now: ReadonlyArray<string> = []): void =>
      leetypeNotesAtHome(
        () =>
          (id): HomeHolds =>
            held.has(id) ? "held" : "notHeld",
        () => (id) => now.includes(id)
      )
    const ids = (): ReadonlyArray<string> =>
      spoken.leetypeTakesForExport().notes.map(({ id }) => id)
    homeSays()
    localStorage.setItem(
      KEY,
      JSON.stringify([
        { ...noted("later", 2), notedAt: "2" },
        { ...noted("on-home", 1), notedAt: "1" },
        noted("old", 0),
      ])
    )
    const takes = spoken.phoneSpokenTakes()
    for (let index = 0; index < 39; index++) takes.note(NOTE)
    expect(ids()).toHaveLength(40)

    // The build that wrote them, again.
    for (const key of Object.keys(localStorage))
      localStorage.setItem(
        key,
        (localStorage.getItem(key) ?? "").replaceAll(
          /"notedAt":"(\d)"/g,
          '"notedAt":$1'
        )
      )
    // Home said so on an earlier launch, and may have lost it since.
    held.add("on-home").add("old")
    homeSays()
    expect(ids()).toHaveLength(40)
    expect(ids()).toContain("old")
    expect(ids()).not.toContain("later")
    // It holds the oldest, asked again: that one makes room.
    homeSays(["old"])
    expect(ids()).toHaveLength(40)
    expect(ids()).toContain("later")
    expect(ids()).not.toContain("old")
    // One home holds waits as any other, and isn't dropped for that.
    expect(ids()).not.toContain("on-home")
    expect(localStorage.getItem(`${KEY}:unread`)).toContain('"on-home"')
  })

  it.each([
    ["older than the rest", 0],
    ["newer than the rest", Date.UTC(2100, 0, 1)],
  ])(
    "keeps one that waits to come back, %s, and every other but the one a new answer takes the place of (UR1)",
    (_, notedAt) => {
      const KEY = "some-ui:leetype-take-notes"
      const takes = spoken.phoneSpokenTakes()
      for (let index = 0; index < 40; index++) takes.note(NOTE)
      const ids = (): ReadonlyArray<string> =>
        spoken.leetypeTakesForExport().notes.map(({ id }) => id)
      const [, , , leaves, ...others] = ids()
      localStorage.setItem(
        `${KEY}:unread`,
        JSON.stringify({
          copies: 0,
          rows: [{ ...NOTE, id: "waits", notedAt }],
        })
      )
      // Home said so on an earlier launch: room for a new answer, no more.
      leetypeNotesAtHome(
        () =>
          (id): HomeHolds =>
            id === leaves ? "held" : "notHeld"
      )
      expect(ids()).not.toContain("waits")
      expect(takes.note({ ...NOTE, typed: "new" })).toBe(true)
      expect(ids()).toHaveLength(40)
      expect(ids()).toEqual(expect.arrayContaining(others))
      expect(ids()).not.toContain(leaves)
      expect(
        spoken.leetypeTakesForExport().notes.map(({ typed }) => typed)
      ).toContain("new")
      expect(localStorage.getItem(`${KEY}:unread`)).toContain('"waits"')
    }
  )

  it("makes room past forty by letting go the oldest note home holds, and only one it holds (HF5)", () => {
    const takes = spoken.phoneSpokenTakes()
    const now = vi.spyOn(Date, "now")
    for (let index = 0; index < 40; index++) {
      now.mockReturnValue(1_000 + index)
      takes.note({ ...NOTE, typed: String(index) })
    }
    now.mockRestore()
    const before = spoken.leetypeTakesForExport().notes
    const home = new Set(
      before
        .filter(({ typed }) => typed === "3" || typed === "7")
        .map(({ id }) => id)
    )
    leetypeNotesAtHome(
      () =>
        (id): HomeHolds =>
          home.has(id) ? "held" : "notHeld"
    )
    expect(takes.getSnapshot()).toMatchObject({ noNoteRoom: null })
    expect(takes.note({ ...NOTE, typed: "forty-one" })).toBe(true)
    const typed = spoken.leetypeTakesForExport().notes.map(({ typed: t }) => t)
    expect(typed).toHaveLength(40)
    expect(typed).toContain("forty-one")
    expect(typed).not.toContain("3")
    expect(typed).toContain("7")
    expect(typed).toContain("0")
  })

  it("says it is checking while the phone doesn't know what home holds, and lets none go (PO1, #4198)", () => {
    leetypeNotesAtHome(() => (): HomeHolds => "unread")
    const takes = spoken.phoneSpokenTakes()
    for (let index = 0; index < 40; index++) {
      takes.note({ ...NOTE, typed: String(index) })
    }
    expect(takes.getSnapshot()).toMatchObject({
      noRoom: "checking",
      noNoteRoom: "checking",
    })
    expect(takes.note({ ...NOTE, typed: "one too many" })).toBe(false)
    const { notes } = spoken.leetypeTakesForExport()
    expect(notes.map(({ typed }) => typed)).toContain("0")
    leetypeNotesAtHome(() => (): HomeHolds => "held")
    expect(takes.getSnapshot()).toMatchObject({ noRoom: null })
  })

  it("tells a screen reading it when home comes to hold notes, so a full record takes an answer again (HF5)", () => {
    const takes = spoken.phoneSpokenTakes()
    for (let index = 0; index < 40; index++) {
      takes.note({ ...NOTE, typed: String(index) })
    }
    const heard = vi.fn()
    const stop = takes.subscribe(heard)
    expect(takes.getSnapshot()).toMatchObject({
      noNoteRoom: "untilHome",
    })
    leetypeNotesAtHome(() => (): HomeHolds => "held")
    expect(heard).toHaveBeenCalled()
    expect(takes.getSnapshot()).toMatchObject({ noNoteRoom: null })
    stop()
    heard.mockClear()
    leetypeNotesAtHome(() => (): HomeHolds => "notHeld")
    expect(heard).not.toHaveBeenCalled()
  })

  it("gives the same snapshot until something changes", () => {
    const takes = spoken.phoneSpokenTakes()
    expect(takes.getSnapshot()).toBe(takes.getSnapshot())
    expect(takes.getSnapshot()).toEqual({
      takes: [],
      noRoom: null,
      noNoteRoom: null,
    })
  })
})

describe("leetypeTakesForExport", () => {
  it("exports neither a take out of view nor the note of what it answered (D2, D3)", async () => {
    localStorage.setItem(
      "some-ui:leetype-takes",
      JSON.stringify([
        {
          id: "kept",
          line: "t1-01#s15",
          takenAt: 2,
          durationMs: 3_000,
          mimeType: "audio/webm",
        },
        {
          id: "aside",
          line: "t1-01#s15",
          takenAt: 1,
          durationMs: 3_000,
          mimeType: "audio/webm",
          standing: "set-aside",
        },
      ])
    )
    await shelf.put("kept", new Blob(["opus"]))
    await shelf.put("aside", new Blob(["opus"]))
    spoken.phoneSpokenTakes().note({ ...NOTE, take: "aside", typed: null })
    spoken.phoneSpokenTakes().note({ ...NOTE, take: "kept", typed: null })
    const { notes, takes } = spoken.leetypeTakesForExport()
    expect(takes.map(({ take }) => take.id)).toEqual(["kept"])
    expect(await takes[0]?.audio()).not.toBeNull()
    expect(notes.map(({ take }) => take)).toEqual(["kept"])
  })
})
