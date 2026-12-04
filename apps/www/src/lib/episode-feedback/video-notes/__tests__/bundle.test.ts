/**
 * @vitest-environment node
 *
 * The download: notes.json and each clip, in one zip.
 */
import { strFromU8, unzipSync } from "fflate"
import { describe, expect, it } from "vitest"

import type { FileNote } from "@/lib/episode-feedback/video-notes"
import {
  bundleOf,
  zipName,
  zipOf,
} from "@/lib/episode-feedback/video-notes/bundle"

const video = { name: "the-claim.mp4", bytes: 1000 }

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
    expect(index.video).toEqual(video)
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

  it("names the zip after the video", () => {
    expect(zipName(video)).toBe("the-claim-notes.zip")
    expect(zipName({ name: ".mp4", bytes: 1 })).toBe("video-notes.zip")
  })
})
