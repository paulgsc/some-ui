/**
 * @vitest-environment jsdom
 *
 * SFEED6 (#2745): the phone's notes are append-only, and refuse once full
 * rather than making room (CLAUDE.md, "Never lose the record").
 */
import { beforeEach, describe, expect, it } from "vitest"

import type { Note } from "@/lib/episode-feedback"
import { episodeFeedback, notesOn } from "@/lib/episode-feedback"
import {
  keepNote,
  MAX as MAX_NOTES,
  readNotes,
} from "@/lib/episode-feedback/store"

const note = (id: string, episode = "2026-11-13"): Note => ({
  id,
  feed: "call",
  episode,
  atMs: 1000,
  categories: ["pacing"],
  writtenAt: "2026-11-14T03:00:00.000Z",
})

beforeEach(() => {
  localStorage.clear()
})

describe("the phone's notes", () => {
  it("keeps each after the others", () => {
    expect(keepNote(note("a"))).toBe("kept")
    expect(keepNote(note("b"))).toBe("kept")
    expect(readNotes().map((n) => n.id)).toEqual(["a", "b"])
  })

  it("refuses a new note once full, and drops none", () => {
    const full = Array.from({ length: MAX_NOTES }, (_, i) => note(`n${i}`))
    localStorage.setItem("some-ui:episode-feedback", JSON.stringify(full))
    expect(keepNote(note("one-more"))).toBe("full")
    expect(readNotes()).toHaveLength(MAX_NOTES)
    expect(readNotes()[0]?.id).toBe("n0")
  })

  it("copies an unreadable value aside before writing over it", () => {
    localStorage.setItem("some-ui:episode-feedback", "not json")
    expect(keepNote(note("a"))).toBe("kept")
    expect(localStorage.getItem("some-ui:episode-feedback:unreadable:1")).toBe(
      "not json"
    )
  })

  it("tells a screen when one is kept, and lists an episode's own", () => {
    let told = 0
    const stop = episodeFeedback.subscribe(() => (told += 1))
    episodeFeedback.keep(note("a"))
    episodeFeedback.keep(note("b", "2026-11-06"))
    stop()
    expect(told).toBe(2)
    const all = episodeFeedback.getSnapshot()
    expect(episodeFeedback.getSnapshot()).toBe(all)
    expect(notesOn(all, "call", "2026-11-13").map((n) => n.id)).toEqual(["a"])
  })
})

it("has a note this build couldn't read back once one can, one an earlier build moved aside too (UR1)", () => {
  const KEY = "some-ui:episode-feedback"
  const later = { ...note("b"), atMs: "1000" }
  localStorage.setItem(KEY, JSON.stringify([note("a"), later]))
  expect(keepNote(note("c"))).toBe("kept")
  expect(readNotes().map((n) => n.id)).toEqual(["a", "c"])
  const noted = localStorage.getItem(`${KEY}:unread`)
  expect(noted).toContain('"b"')
  for (const key of Object.keys(localStorage))
    localStorage.setItem(
      key,
      (localStorage.getItem(key) ?? "").replaceAll('"1000"', "1000")
    )
  // As an earlier build leaves it: the copy alone.
  localStorage.removeItem(`${KEY}:unread`)
  expect(new Set(readNotes().map((n) => n.id))).toEqual(
    new Set(["a", "b", "c"])
  )
})
