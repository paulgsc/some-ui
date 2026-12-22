/**
 * @vitest-environment node
 *
 * Notes on a file, a video or audio: one file at a time (C1672),
 * and a replacement asked first while notes wait to be downloaded.
 */
import { describe, expect, it } from "vitest"

import type { FileNote, State } from "@/lib/episode-feedback/video-notes"
import {
  fileNoteOf,
  mediaKindOf,
  START,
  step,
  takesGo,
  waiting,
  WorkingSchema,
} from "@/lib/episode-feedback/video-notes"

const essay = { kind: "video", name: "essay.mp4", bytes: 48_000_000 } as const
const other = { kind: "audio", name: "podcast.m4a", bytes: 12_000_000 } as const

const note = (id: string, atMs: number): FileNote => ({
  id,
  atMs,
  tags: [],
  take: `t-${id}`,
  writtenAt: "2026-12-03T20:00:00.000Z",
})

const run = (...events: Array<Parameters<typeof step>[1]>): State =>
  events.reduce(step, START)

describe("notes on a file", () => {
  it("tells audio from a video by its type, or by its ending with none", () => {
    expect(mediaKindOf("audio/mpeg", "talk.mp4")).toBe("audio")
    expect(mediaKindOf("video/mp4", "talk.mp3")).toBe("video")
    expect(mediaKindOf("", "talk.M4A")).toBe("audio")
    expect(mediaKindOf("", "talk.wav")).toBe("audio")
    expect(mediaKindOf("", "essay.mp4")).toBe("video")
    expect(mediaKindOf("application/octet-stream", "essay")).toBe("video")
  })

  it("reads a copy kept before audio as notes on a video", () => {
    const kept = {
      kind: "working",
      video: { name: "essay.mp4", bytes: 48_000_000 },
      notes: [],
      downloaded: [],
    }
    expect(WorkingSchema.parse(kept)).toEqual({
      kind: "working",
      file: essay,
      notes: [],
      downloaded: [],
    })
    expect(WorkingSchema.safeParse({ kind: "empty" }).success).toBe(true)
    expect(
      WorkingSchema.safeParse({ ...kept, video: { name: "" } }).success
    ).toBe(false)
  })

  it("opens the first video picked, with no notes", () => {
    const state = run({ type: "picked", file: essay })
    expect(state).toEqual({
      working: { kind: "working", file: essay, notes: [], downloaded: [] },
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

  it("asks before another file, audio here, replaces notes not downloaded", () => {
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
      file: other,
      notes: [],
      downloaded: [],
    })
    expect(takesGo(kept.working, replaced.working)).toBe(true)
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
    expect(next.working.kind === "working" && next.working.file).toEqual(other)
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

  it("lets takes go when the video changes or starts over, and only then", () => {
    const empty = run({ type: "picked", file: essay })
    const kept = step(empty, { type: "kept", note: note("a", 3000) })
    const another = run({ type: "picked", file: other })
    expect(takesGo(START.working, empty.working)).toBe(false)
    expect(takesGo(kept.working, kept.working)).toBe(false)
    expect(takesGo(empty.working, kept.working)).toBe(false)
    // A video with no kept notes may still hold a cancelled draft's takes.
    expect(takesGo(empty.working, another.working)).toBe(true)
    expect(takesGo(kept.working, empty.working)).toBe(true)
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
        file: essay,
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
    // Downloaded while another video is asked about: that waits for its answer.
    const asked = step(step(kept, { type: "picked", file: other }), {
      type: "downloaded",
      ids: ["a"],
    })
    expect(step(asked, { type: "restarted" })).toBe(asked)
    expect(step(downloaded, { type: "restarted" }).working).toEqual({
      kind: "working",
      file: essay,
      notes: [],
      downloaded: [],
    })
  })
})
