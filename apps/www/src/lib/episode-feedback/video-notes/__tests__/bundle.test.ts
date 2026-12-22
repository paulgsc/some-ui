/**
 * @vitest-environment node
 *
 * The download: notes.json and each clip, in one zip, for a video or a
 * recording.
 */
import { strFromU8, unzipSync } from "fflate"
import { describe, expect, it } from "vitest"

import type { FileNote } from "@/lib/episode-feedback/video-notes"
import {
  bundleOf,
  zipName,
  zipOf,
} from "@/lib/episode-feedback/video-notes/bundle"

const video = { kind: "video", name: "the-claim.mp4", bytes: 1000 } as const
const recording = { kind: "audio", name: "the-call.mp3", bytes: 900 } as const

const notes: ReadonlyArray<FileNote> = [
  {
    id: "a",
    atMs: 83_400,
    tags: ["unsupported"],
    take: "t1",
    writtenAt: "2026-12-03T20:00:00.000Z",
  },
  {
    id: "b",
    atMs: 90_000,
    tags: [],
    take: null,
    writtenAt: "2026-12-03T20:01:00.000Z",
  },
  {
    id: "c",
    atMs: 125_000,
    tags: [],
    take: "lost",
    writtenAt: "2026-12-03T20:02:00.000Z",
  },
]

describe("the download", () => {
  it("names each clip by its place and moment, and indexes every note", () => {
    const { index, files } = bundleOf(
      video,
      notes,
      new Map([["t1", { mimeType: "audio/webm;codecs=opus" }]])
    )
    expect(files).toEqual([{ name: "note-01-1m23s.webm", take: "t1" }])
    expect(index.version).toBe(2)
    expect(index.file).toEqual(video)
    expect(index.about).toMatch(/watching this video/)
    expect(index.notes).toEqual([
      {
        atMs: 83_400,
        at: "1:23",
        tags: ["unsupported"],
        tagWords: ["Wrong or unsupported"],
        clip: "note-01-1m23s.webm",
        recordedAt: "2026-12-03T20:00:00.000Z",
      },
      {
        atMs: 90_000,
        at: "1:30",
        tags: [],
        tagWords: [],
        clip: null,
        recordedAt: "2026-12-03T20:01:00.000Z",
      },
      // Its take is gone from the desk: no clip is named.
      {
        atMs: 125_000,
        at: "2:05",
        tags: [],
        tagWords: [],
        clip: null,
        recordedAt: "2026-12-03T20:02:00.000Z",
      },
    ])
  })

  it("zips notes.json beside the clips, as they are", () => {
    const { index } = bundleOf(video, notes, new Map())
    const bytes = new Uint8Array([1, 2, 3, 250])
    const files = unzipSync(zipOf(index, [{ name: "note-01.webm", bytes }]))
    expect(Object.keys(files).sort()).toEqual(["note-01.webm", "notes.json"])
    expect(files["note-01.webm"]).toEqual(bytes)
    expect(
      JSON.parse(strFromU8(files["notes.json"] ?? new Uint8Array()))
    ).toEqual(index)
  })

  it("says audio is audio, to the session that reads it", () => {
    const { index, files } = bundleOf(
      recording,
      notes,
      new Map([["t1", { mimeType: "audio/webm;codecs=opus" }]])
    )
    expect(index.file).toEqual(recording)
    expect(index.about).toMatch(/listening to this audio/)
    expect(index.about).not.toMatch(/video/)
    // The notes and their clips are the same for either kind.
    expect(files).toEqual([{ name: "note-01-1m23s.webm", take: "t1" }])
    expect(index.notes).toEqual(
      bundleOf(
        video,
        notes,
        new Map([["t1", { mimeType: "audio/webm;codecs=opus" }]])
      ).index.notes
    )
  })

  it("names the zip after the file", () => {
    expect(zipName(video)).toBe("the-claim-notes.zip")
    expect(zipName(recording)).toBe("the-call-notes.zip")
    expect(zipName({ ...video, name: ".mp4" })).toBe("video-notes.zip")
    expect(zipName({ ...recording, name: ".mp3" })).toBe("audio-notes.zip")
  })
})
