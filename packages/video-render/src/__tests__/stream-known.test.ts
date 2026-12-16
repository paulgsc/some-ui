import {
  parseKnownLines,
  placeKnownLines,
  type KnownLines,
} from "@video-render/stream-known"
import type { StreamWord } from "@video-render/stream-read"
import { describe, expect, it } from "vitest"

/** Words heard from `atMs`, 400 ms apart: a synthetic hearing, no one's real words. */
const heardFrom = (atMs: number, text: string): Array<StreamWord> =>
  text.split(" ").map((t, i) => ({
    text: t,
    startMs: atMs + i * 400,
    endMs: atMs + i * 400 + 300,
    track: 0,
  }))

const KNOWN: KnownLines = {
  schema: "stream.known-lines/1",
  startedAt: "2026-01-01T10:00:00Z",
  lines: [
    {
      at: "2026-01-01T10:00:20Z",
      who: "owner",
      text: "Why is the gray button still gray?",
    },
    {
      at: "2026-01-01T10:00:30Z",
      who: "agent",
      text: "Because the intent never settles when the permission waits.",
    },
    {
      at: "2026-01-01T10:30:00Z",
      who: "agent",
      text: "A reply that was never played aloud.",
    },
  ],
}

const HEARD = [
  ...heardFrom(15_000, "why is the grey button still gray"),
  ...heardFrom(25_000, "so um let me look"),
  ...heardFrom(
    40_000,
    "because the intent never settles when the permission weights"
  ),
]

describe("placeKnownLines: who said each heard word, by the known lines (#3969)", () => {
  const placed = placeKnownLines(KNOWN, HEARD)
  const voices = (from: number, to: number): ReadonlyArray<string> =>
    placed.words
      .filter((w) => w.startMs >= from && w.startMs < to)
      .map((w) => w.who)

  it("a line heard near its anchor covers its words with its voice, misheard words and all", () => {
    expect(new Set(voices(15_000, 18_000))).toEqual(new Set(["owner"]))
    expect(new Set(voices(40_000, 44_000))).toEqual(new Set(["agent"]))
    expect(placed.words.find((w) => w.text === "weights")?.who).toBe("agent")
  })

  it("speech no line covers is unknown, left to the voice", () => {
    expect(new Set(voices(25_000, 27_000))).toEqual(new Set(["unknown"]))
  })

  it("a reply never played is unplaced, and nothing is placed far from its anchor", () => {
    expect(placed.unplaced).toEqual([2])
    const far = placeKnownLines(
      {
        ...KNOWN,
        lines: [
          {
            who: "agent",
            text: "Because the intent never settles when the permission waits.",
            at: "2026-01-01T11:00:00Z",
          },
        ],
      },
      HEARD
    )
    expect(far.unplaced).toEqual([0])
    expect(new Set(far.words.map((w) => w.who))).toEqual(new Set(["unknown"]))
  })

  it("a line too short to tell apart is not placed", () => {
    const short = placeKnownLines(
      {
        ...KNOWN,
        lines: [{ at: "2026-01-01T10:00:20Z", who: "agent", text: "Yes." }],
      },
      [...HEARD, ...heardFrom(19_000, "yes")]
    )
    expect(short.unplaced).toEqual([0])
  })

  it("refuses a file that isn't known lines", () => {
    expect(
      parseKnownLines({
        schema: "stream.known-lines/1",
        startedAt: "x",
        lines: [],
      }).ok
    ).toBe(false)
    expect(parseKnownLines(KNOWN).ok).toBe(true)
  })
})
