import { ocrLines, heardWords, sceneList } from "@video-render/stream-read"
import {
  cleared,
  redact,
  redactionFilter,
  STREAM_REDACTION_POLICY,
  type Sample,
} from "@video-render/stream-redaction"
import {
  findsInFrame,
  findsInWords,
  type OcrLine,
} from "@video-render/stream-scan"
import { describe, expect, it } from "vitest"

const FRAME = { width: 1920, height: 1080 }
const PHONE = { x: 1380, y: 80, width: 440, height: 920 }
const RECORDS = { x: 1380, y: 300, width: 440, height: 500 }
const REGIONS = { phone: PHONE, records: [RECORDS] }
const OWN = { terms: ["oak box"], chrome: ["Clock", "Start", "Stop"] }

/** A line of words laid left to right from (x, y), 20 px a character. */
const line = (text: string, x: number, y: number): OcrLine => {
  let at = x
  return {
    words: text.split(" ").map((w) => {
      const box = { x: at, y, width: w.length * 20, height: 30 }
      at += (w.length + 1) * 20
      return { text: w, box, conf: 95 }
    }),
  }
}

const kinds = (lines: ReadonlyArray<OcrLine>): ReadonlyArray<string> =>
  findsInFrame(lines, REGIONS, OWN).map((f) => f.kind)

describe("findsInFrame: the checklist read off a frame (LSR1, #3969)", () => {
  it.each([
    ["mail me at alex.doe@example.com", "email"],
    ["export GITHUB_TOKEN=ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6", "token"],
    ["see https://claude.ai/code/session_01LDpdUK81361", "url-id"],
    ["home is at 192.168.1.20:8080", "ip"],
    ["call me on +1 555 123 4567", "phone-number"],
    ["then API_KEY=abc", "env"],
    ["the Oak Box answered", "private"],
  ])("%s is a %s find, boxed on its own words", (text, kind) => {
    const finds = findsInFrame([line(text, 60, 300)], REGIONS, OWN)
    const find = finds.find((f) => f.kind === kind)
    expect(find).toBeDefined()
    expect(find?.box.x).toBeGreaterThan(60)
  })

  it("plain desktop text is no find", () => {
    expect(
      kinds([line("Claude Code - fixing the Bluetooth button", 60, 60)])
    ).toEqual([])
  })

  it("a notification or call on the phone blurs the whole phone", () => {
    for (const [text, kind] of [
      ["Messages * now", "notification"],
      ["Reply Mark as read", "notification"],
      ["Incoming call", "call"],
      ["Decline Answer", "call"],
    ] as const) {
      const finds = findsInFrame([line(text, 1400, 100)], REGIONS, OWN)
      expect(finds).toContainEqual({ kind, box: PHONE })
    }
  })

  it("unknown text in a records region is the owner's; the app's chrome is not", () => {
    expect(kinds([line("Korean 34 min Tuesday", 1420, 400)])).toEqual([
      "record",
    ])
    expect(kinds([line("Start", 1420, 400)])).toEqual([])
    expect(kinds([line("Korean 34 min Tuesday", 60, 400)])).toEqual([])
  })
})

describe("findsInWords: the checklist heard (LSR1)", () => {
  it("a private term or an address said aloud is muted by its words' span", () => {
    const words = ["my", "server", "is", "oak", "box", "ok"].map((text, i) => ({
      text,
      startMs: i * 500,
      endMs: i * 500 + 400,
    }))
    expect(findsInWords(words, OWN)).toEqual([
      { kind: "private", startMs: 1500, endMs: 2400 },
    ])
  })
})

const read = (atMs: number, lines: ReadonlyArray<OcrLine> = []): Sample => ({
  atMs,
  read: true,
  lines,
})
const span = { fromMs: 10_000, toMs: 14_000 }
const every = STREAM_REDACTION_POLICY.sampleEveryMs
const covering = (): Array<Sample> =>
  Array.from({ length: 5 }, (_, i) => read(span.fromMs + i * every))

describe("redact: a cut is cleared only when every moment was read (LSR2)", () => {
  it("samples a second apart, each read, with nothing found: cleared, nothing blurred", () => {
    const r = redact(span, covering(), [], REGIONS, OWN, FRAME)
    expect(cleared(r)).toBe(true)
    expect(r.blurs).toEqual([])
  })

  it("a find is blurred from the sample before it to the sample after, on the cut's clock", () => {
    const samples = covering()
    samples[2] = read(12_000, [line("alex.doe@example.com", 60, 300)])
    const r = redact(span, samples, [], REGIONS, OWN, FRAME)
    expect(cleared(r)).toBe(true)
    expect(r.blurs.map((b) => [b.why, b.fromMs, b.toMs])).toEqual([
      ["email", 1000, 3000],
    ])
  })

  it("an unread sample, a gap wider than a sample, or no hearing blocks it", () => {
    const unread = covering()
    unread[1] = { atMs: 11_000, read: false }
    expect(redact(span, unread, [], REGIONS, OWN, FRAME).blocked).toEqual([
      { why: "unread", atMs: 11_000 },
    ])
    const gapped = covering().filter((s) => s.atMs !== 12_000)
    expect(redact(span, gapped, [], REGIONS, OWN, FRAME).blocked).toEqual([
      { why: "gap", fromMs: 11_000, toMs: 13_000 },
    ])
    expect(redact(span, covering(), null, REGIONS, OWN, FRAME).blocked).toEqual(
      [{ why: "no-hearing" }]
    )
    expect(redact(span, [], [], REGIONS, OWN, FRAME).blocked).toEqual([
      { why: "gap", fromMs: 10_000, toMs: 14_000 },
    ])
  })

  it("the filter blurs each box while it lasts and silences each mute", () => {
    const samples = covering()
    samples[2] = read(12_000, [line("alex.doe@example.com", 60, 300)])
    const heard = [
      { text: "oak", startMs: 12_000, endMs: 12_200 },
      { text: "box", startMs: 12_250, endMs: 12_500 },
    ]
    const graph = redactionFilter(
      redact(span, samples, heard, REGIONS, OWN, FRAME),
      "mix"
    )
    expect(graph).toContain("enable='between(t,1.000,3.000)'")
    expect(graph).toContain("[mix]volume=0:enable='between(t,1.850,2.650)'[a]")
  })
})

describe("stream-read: the tools' outputs", () => {
  it("reads Tesseract's TSV into lines of words", () => {
    const tsv = [
      "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
      "4\t1\t1\t1\t1\t0\t62\t60\t800\t40\t-1\t",
      "5\t1\t1\t1\t1\t1\t62\t60\t135\t30\t96.7\tClaude",
      "5\t1\t1\t1\t1\t2\t214\t60\t98\t30\t93.2\tCode",
      "5\t1\t2\t1\t1\t1\t1423\t401\t105\t23\t96.4\tKorean",
    ].join("\n")
    expect(
      ocrLines(tsv).map((l) => l.words.map((w) => w.text).join(" "))
    ).toEqual(["Claude Code", "Korean"])
  })

  it("reads a Whisper JSON's words onto the recording's clock", () => {
    const raw = {
      segments: [
        {
          words: [
            { word: " Today", start: 0, end: 0.52 },
            { word: " ", start: 1, end: 1 },
          ],
        },
      ],
    }
    expect(heardWords(raw, 1, 5000)).toEqual([
      { text: "Today", startMs: 5000, endMs: 5520, track: 1 },
    ])
    expect(heardWords("nope", 0, 0)).toBeNull()
  })

  it("reads PySceneDetect's scene list by its header", () => {
    const csv = [
      "Timecode List:,00:00:12.000",
      "Scene Number,Start Frame,Start Timecode,Start Time (seconds),End Frame,End Timecode,End Time (seconds)",
      "1,1,00:00:00.000,0.000,360,00:00:12.000,12.000",
      "2,361,00:00:12.000,12.000,720,00:00:24.000,24.000",
    ].join("\n")
    expect(sceneList(csv)).toEqual([
      { startMs: 0, endMs: 12_000 },
      { startMs: 12_000, endMs: 24_000 },
    ])
  })
})
