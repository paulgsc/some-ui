/**
 * @vitest-environment node
 *
 * What notes on a video file say, in the person's terms.
 */
import { describe, expect, it } from "vitest"

import {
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

const all = [
  ...strings(STRIP_KIND_WORDS),
  ...strings(W),
  W.pickAgain("essay.mp4", 3),
  ...[0, 83_000].map(W.at),
  W.keptAt(83_000),
  W.bar(2, 83_000),
  ...[0, 1, 2].map(W.list.count),
  ...[0, 1, 2].map(W.list.waiting),
  W.download(4),
  W.sending.sent(4, 0),
  W.sending.sent(3, 1),
  W.sending.sent(0, 2),
  W.sending.failed("Couldn't share the files. Try again."),
  W.replace.body(3, 1),
  W.replace.body(3, 2),
  ...[1, 2].map(W.replace.downloadFirst),
]

describe("video notes' words", () => {
  it("name every colour on the strip its own way", () => {
    const names = STRIP_KINDS.map((kind) => STRIP_KIND_WORDS[kind])
    expect(new Set(names).size).toBe(STRIP_KINDS.length)
  })

  it("names no machinery, in any line it can say", () => {
    for (const line of all) expect(line).not.toMatch(MACHINERY)
  })

  it("counts one and many", () => {
    expect(W.list.count(1)).toBe("1 note on this video")
    expect(W.replace.body(1, 1)).toBe(
      "This video and its 1 note leave the phone when another loads. One hasn't been downloaded."
    )
    expect(W.replace.downloadFirst(1)).toBe("Download this note first")
  })
})
