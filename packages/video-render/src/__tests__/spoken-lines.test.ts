import type { CutList } from "@video-render/cut-list"
import { linesInVideo } from "@video-render/spoken-lines"
import * as fixtures from "@video-render/testing"
import { describe, expect, it } from "vitest"

describe("linesInVideo: every voice's words, where the video says them", () => {
  it("places each scene's heard words by its start, drawn or not", () => {
    const said = (text: string): CutList["shots"][number]["take"] => ({
      file: "a.wav",
      inMs: 100,
      outMs: 900,
      words: [
        { text: "cut", startMs: 0, endMs: 90 },
        { text, startMs: 200, endMs: 400 },
      ],
    })
    const cut = fixtures.cutList([
      fixtures.shot("S1", { voiceInMs: 200, take: said("One.") }),
      fixtures.shot("S2", {
        voiceInMs: 200,
        captioned: false,
        take: said("Two."),
      }),
    ])
    const times = [
      { id: "intro", cut: null, startMs: 0, durationMs: 3000 },
      { id: "S1", cut: null, startMs: 3000, durationMs: 2000 },
      { id: "S2", cut: null, startMs: 5000, durationMs: 2000 },
    ]
    expect(linesInVideo(cut, times)).toEqual([
      { words: [{ text: "One.", startMs: 3300, endMs: 3500 }] },
      { words: [{ text: "Two.", startMs: 5300, endMs: 5500 }] },
    ])
  })
})
