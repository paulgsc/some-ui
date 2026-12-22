/**
 * @vitest-environment node
 *
 * What notes on a file say, in the person's terms, for a video and for
 * audio.
 */
import { describe, expect, it } from "vitest"

import {
  MEDIA_KINDS,
  STRIP_KIND_WORDS,
  STRIP_KINDS,
  VIDEO_NOTES_WORDS,
} from "@/lib/episode-feedback/video-notes"
import { MACHINERY } from "@/lib/home-link/__tests__/machinery"

function strings(value: unknown): Array<string> {
  if (typeof value === "string") return [value]
  if (typeof value === "object" && value !== null)
    return Object.values(value).flatMap(strings)
  return []
}

const W = VIDEO_NOTES_WORDS

/** Every line that names the file, for each kind. */
const byKind = MEDIA_KINDS.flatMap((kind) => [
  W.pickAgain("essay.mp4", 3, kind),
  W.goOn(kind),
  W.refused.full(kind),
  W.refused.takesFull(kind),
  W.strip(kind),
  ...[0, 1, 2].map((n) => W.list.count(n, kind)),
  W.list.empty(kind),
  W.restart(kind),
  W.restartLine(kind),
  W.notSaved.file(kind),
  W.notSaved.restart(),
  W.notSaved.file(null),
  W.cantPlay(kind),
  W.replace.title(kind),
  W.replace.body(3, 1, kind),
  W.replace.body(3, 2, kind),
  W.replace.stay(kind),
])

const all = [
  ...strings(STRIP_KIND_WORDS),
  ...strings(W),
  ...byKind,
  ...[0, 83_000].map(W.at),
  W.keptAt(83_000),
  W.bar(2, 83_000),
  ...[0, 1, 2].map(W.list.waiting),
  W.download(4),
  W.sending.sent(4, 0),
  W.sending.sent(3, 1),
  W.sending.sent(0, 2),
  W.sending.failed("Couldn't share the files. Try again."),
  ...[1, 2].map(W.replace.downloadFirst),
]

describe("notes on a file's words", () => {
  it("name every colour on the strip its own way", () => {
    const names = STRIP_KINDS.map((kind) => STRIP_KIND_WORDS[kind])
    expect(new Set(names).size).toBe(STRIP_KINDS.length)
  })

  it("names no machinery, in any line it can say", () => {
    for (const line of all) expect(line).not.toMatch(MACHINERY)
  })

  it("calls audio audio: never a video, nor a recording, a take's word (ST34)", () => {
    expect(W.list.count(2, "audio")).toBe("2 notes on this audio")
    expect(W.goOn("audio")).toBe("Keep listening")
    expect(W.goOn("video")).toBe("Keep watching")
    expect(W.replace.title("audio")).toBe("Load this audio instead?")
    const audio = byKind.slice(byKind.length / MEDIA_KINDS.length)
    for (const line of audio) expect(line).not.toMatch(/video|watch|recording/)
  })

  it("counts one and many", () => {
    expect(W.list.count(1, "video")).toBe("1 note on this video")
    expect(W.replace.body(1, 1, "video")).toBe(
      "This video and its 1 note leave the phone when another loads. One hasn't been downloaded."
    )
    expect(W.replace.downloadFirst(1)).toBe("Download this note first")
  })
})
