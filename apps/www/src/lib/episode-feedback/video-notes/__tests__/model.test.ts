/**
 * @vitest-environment node
 *
 * Notes on a video file: one video at a time (C1672), and a replacement
 * asked first while notes wait to be downloaded.
 */
import { describe, expect, it } from "vitest"

import type { FileNote, State } from "@/lib/episode-feedback/video-notes"
import {
  fileNoteOf,
  START,
  step,
  videoLeft,
  waiting,
  WorkingSchema,
} from "@/lib/episode-feedback/video-notes"

const essay = { name: "essay.mp4", bytes: 48_000_000 }
const other = { name: "other.mp4", bytes: 12_000_000 }

const note = (id: string, atMs: number): FileNote => ({
  id,
  atMs,
  tags: [],
  take: `t-${id}`,
  writtenAt: "2026-12-03T20:00:00.000Z",
})

const run = (...events: Array<Parameters<typeof step>[1]>): State =>
  events.reduce(step, START)

describe("notes on a video file", () => {
  it("opens the first video picked, with no notes", () => {
    const state = run({ type: "picked", file: essay })
    expect(state).toEqual({
      working: { kind: "working", video: essay, notes: [], downloaded: [] },
      open: true,
      asking: null,
    })
  })

  it("keeps notes in the order of their moments, one per id", () => {
    const state = run(
      { type: "picked", file: essay },
      { type: "kept", note: note("b", 9000) },
      { type: "kept", note: note("a", 3000) },
      { type: "kept", note: { ...note("b", 9000), tags: ["pacing"] } }
    )
    expect(state.working.kind === "working" && state.working.notes).toEqual([
      note("a", 3000),
      { ...note("b", 9000), tags: ["pacing"] },
    ])
  })

  it("reopens the same video after a relaunch, notes and all", () => {
    const kept = run(
      { type: "picked", file: essay },
      { type: "kept", note: note("a", 3000) }
    )
    const relaunched: State = { ...START, working: kept.working }
    expect(step(relaunched, { type: "picked", file: essay })).toEqual({
      ...relaunched,
      open: true,
    })
  })

  it("asks before another video replaces notes not downloaded", () => {
    const kept = run(
      { type: "picked", file: essay },
      { type: "kept", note: note("a", 3000) }
    )
    const asked = step(kept, { type: "picked", file: other })
    expect(asked).toEqual({ ...kept, asking: other })
    expect(step(asked, { type: "stayed" })).toEqual(kept)
    const replaced = step(asked, { type: "replaced" })
    expect(replaced.working).toEqual({
      kind: "working",
      video: other,
      notes: [],
      downloaded: [],
    })
    expect(videoLeft(kept.working, replaced.working)).toBe(true)
  })

  it("replaces at once when every note was downloaded", () => {
    const downloaded = run(
      { type: "picked", file: essay },
      { type: "kept", note: note("a", 3000) },
      { type: "downloaded", ids: ["a", "gone"] }
    )
    expect(
      downloaded.working.kind === "working" && downloaded.working.downloaded
    ).toEqual(["a"])
    expect(waiting(downloaded.working)).toEqual([])
    const next = step(downloaded, { type: "picked", file: other })
    expect(next.asking).toBeNull()
    expect(next.working.kind === "working" && next.working.video).toEqual(other)
  })

  it("counts a note kept after a download as waiting", () => {
    const state = run(
      { type: "picked", file: essay },
      { type: "kept", note: note("a", 3000) },
      { type: "downloaded", ids: ["a"] },
      { type: "kept", note: note("b", 4000) }
    )
    expect(waiting(state.working).map(({ id }) => id)).toEqual(["b"])
  })

  it("lets a video go only when it changes", () => {
    const one = run({ type: "picked", file: essay }).working
    expect(videoLeft(START.working, one)).toBe(false)
    expect(videoLeft(one, one)).toBe(false)
    expect(videoLeft(one, START.working)).toBe(true)
  })

  it("makes a note from a draft, its tags in the set's order", () => {
    const made = fileNoteOf(
      { id: "n", atMs: 1234, picked: ["pacing", "voice"] },
      null,
      new Date("2026-12-03T20:00:00Z")
    )
    expect(made).toEqual({
      id: "n",
      atMs: 1234,
      tags: ["pacing", "voice"],
      take: null,
      writtenAt: "2026-12-03T20:00:00.000Z",
    })
    expect(
      WorkingSchema.safeParse({
        kind: "working",
        video: essay,
        notes: [made],
        downloaded: [],
      }).success
    ).toBe(true)
  })

  it("starts over on the same video only once every note was downloaded", () => {
    const kept = run(
      { type: "picked", file: essay },
      { type: "kept", note: note("a", 3000) }
    )
    expect(step(kept, { type: "restarted" })).toBe(kept)
    const downloaded = step(kept, { type: "downloaded", ids: ["a"] })
    expect(step(downloaded, { type: "restarted" }).working).toEqual({
      kind: "working",
      video: essay,
      notes: [],
      downloaded: [],
    })
  })
})
