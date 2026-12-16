import { STREAM_POLICY } from "@video-render/stream-policy"
import {
  changeTimes,
  heardWords,
  ocrLines,
  sceneList,
  tall,
} from "@video-render/stream-read"
import {
  cleared,
  redact,
  recheckFinds,
  redactionFilter,
  unheardStretches,
  sampleTimes,
  type Sample,
} from "@video-render/stream-redaction"
import {
  findsInFrame,
  coveredShare,
  findsInWords,
  webcamRefusal,
  mostlyInside,
  redactedLines,
  joinMarked,
  redactedWords,
  type OcrLine,
} from "@video-render/stream-scan"
import { changeFilter, seekArgs } from "@video-render/stream-tools"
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
    ["see https://example.test/code/session_0000TEST9999", "url-id"],
    ["home is at 192.168.1.20:8080", "ip"],
    ["call me on +1 555 123 4567", "phone-number"],
    ["then API_KEY=abc", "env"],
    ["the Oak Box answered", "private"],
    ["the oakbox answered", "private"],
    ["call 010-1234-5678 now", "phone-number"],
    ["call +82 10 1234 5678 now", "phone-number"],
    ["ring 07700 900123 today", "phone-number"],
    ["at fe80::1 today", "ip"],
    ["at 2001:db8::1 today", "ip"],
    ["read 192.168.l.10 here", "ip"],
    ["open localhost:8080/admin now", "url-id"],
    ["use postgres://user:pa55@db/x now", "url-id"],
    ["$ echo $API_KEY", "env"],
    ["key deadbeefdeadbeefdeadbeefdeadbeef here", "token"],
    ["the -----BEGIN RSA PRIVATE KEY----- block", "token"],
    ["card 4111 1111 1111 1111 here", "token"],
    ["call 555-1234 now", "phone-number"],
    ["call 555\u2013123\u20134567 now", "phone-number"],
    ["dial 9123 4567 now", "phone-number"],
    ["dial 12 34 56 78 now", "phone-number"],
    ["tel 12 34 5678 now", "phone-number"],
    ["tel 2026 12 15 now", "phone-number"],
    ["code 482913 here", "phone-number"],
    ["code 482 913 here", "phone-number"],
    ["code 482-913 here", "phone-number"],
    ["code 48.29.13 here", "phone-number"],
    ["code 12-06-13 here", "phone-number"],
    ["code 04.11.27 here", "phone-number"],
    ["code 2013-07 here", "phone-number"],
  ])("%s is a %s find, boxed on its own words", (text, kind) => {
    const finds = findsInFrame([line(text, 60, 300)], REGIONS, OWN)
    const find = finds.find((f) => f.kind === kind)
    expect(find).toBeDefined()
    expect(find?.box.x).toBeGreaterThan(60)
  })

  it("a number dialled from abroad is blurred to its last group", () => {
    for (const text of ["001 555 123 4567", "011 44 20 7946 0958"]) {
      const l = line(text, 0, 300)
      const find = findsInFrame([l], REGIONS, OWN).find(
        (f) => f.kind === "phone-number"
      )
      const last = l.words.at(-1)?.box
      expect(find).toBeDefined()
      expect(
        (find?.box.x ?? 0) + (find?.box.width ?? 0)
      ).toBeGreaterThanOrEqual((last?.x ?? 0) + (last?.width ?? 0))
    }
  })

  it("numbers side by side are blurred whole, so no tail is left over", () => {
    for (const text of [
      "555-123-4567 555-987-6543",
      "555 123 4567 44 20 7946 0958",
    ]) {
      const l = line(text, 0, 300)
      const finds = findsInFrame([l], REGIONS, OWN).filter(
        (f) => f.kind === "phone-number"
      )
      const last = l.words.at(-1)?.box
      const reach = Math.max(...finds.map((f) => f.box.x + f.box.width))
      expect(reach).toBeGreaterThanOrEqual((last?.x ?? 0) + (last?.width ?? 0))
    }
  })

  it("a banner read joined with the desktop beside it still blurs the whole phone", () => {
    const joined: OcrLine = {
      words: [
        ...line("Gmail * 5m", 1400, 100).words,
        ...line("README.md", 1100, 100).words,
      ],
    }
    expect(findsInFrame([joined], REGIONS, OWN)).toContainEqual({
      kind: "notification",
      box: PHONE,
    })
  })

  it("a date, a clock and a version are no phone number", () => {
    expect(kinds([line("due 15.12.2026 and 12/15/2026", 60, 60)])).toEqual([])
    expect(
      kinds([line("on 2026-12-15 at 12:30:45 with v1.2.3", 60, 60)])
    ).toEqual([])
  })

  it("a low-confidence word is doubtful, and blurred", () => {
    const doubtful: OcrLine = {
      words: [
        {
          text: "pa5sw0rd",
          box: { x: 60, y: 60, width: 100, height: 30 },
          conf: 41,
        },
      ],
    }
    expect(kinds([doubtful])).toEqual(["doubtful"])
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

  it("a records line read with the desktop beside it still blurs its own words", () => {
    const finds = findsInFrame(
      [
        {
          words: [
            ...line("git status", 600, 400).words,
            ...line("Korean 34 min", 1420, 400).words,
          ],
        },
      ],
      REGIONS,
      OWN
    )
    const record = finds.find((f) => f.kind === "record")
    expect(record?.box.x).toBeGreaterThanOrEqual(1420)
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
  it("an address or a number said aloud, or split into tokens, is found", () => {
    const heard = (text: string): ReadonlyArray<string> =>
      findsInWords(
        text.split(" ").map((t, i) => ({
          text: t,
          startMs: i * 300,
          endMs: i * 300 + 250,
        })),
        OWN
      ).map((f) => f.kind)
    expect(heard("mail robin at example dot com today")).toContain("email")
    expect(heard("mail robin@ example.com today")).toContain("email")
    expect(heard("mail robin @example.com today")).toContain("email")
    expect(
      heard("call five five five one two three four five six seven now")
    ).toContain("phone-number")
    expect(heard("call five five five twelve thirty four now")).toContain(
      "phone-number"
    )
    expect(
      heard("ring oh seven seven double oh nine double one two three now")
    ).toContain("phone-number")
    expect(
      heard("at one ninety two dot one sixty eight dot one dot ten now")
    ).toContain("ip")
  })

  it("a number said over several words is muted over all of them", () => {
    const words = [
      "call",
      "five",
      "five",
      "five",
      "twelve",
      "thirty",
      "four",
      "ok",
    ].map((text, i) => ({ text, startMs: i * 500, endMs: i * 500 + 400 }))
    expect(findsInWords(words, OWN)).toContainEqual({
      kind: "phone-number",
      startMs: 500,
      endMs: 3400,
    })
  })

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
const every = STREAM_POLICY.sampleEveryMs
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

  it("an unread sample or a gap wider than a sample blocks it", () => {
    const unread = covering()
    unread[1] = { atMs: 11_000, read: false }
    expect(redact(span, unread, [], REGIONS, OWN, FRAME).blocked).toEqual([
      { why: "unread", atMs: 11_000 },
    ])
    const gapped = covering().filter((s) => s.atMs !== 12_000)
    expect(redact(span, gapped, [], REGIONS, OWN, FRAME).blocked).toEqual([
      { why: "gap", fromMs: 11_000, toMs: 13_000 },
    ])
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
    expect(graph).toContain("[mix]volume=0:enable='between(t,1.600,2.900)'[a]")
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
      ocrLines(tsv)?.map((l) => l.words.map((w) => w.text).join(" "))
    ).toEqual(["Claude Code", "Korean"])
    // A Tesseract without its tsv config prints plain text: no read.
    expect(ocrLines("Claude Code\nKorean\n")).toBeNull()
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
    expect(heardWords(raw)).toEqual([{ text: "Today", startMs: 0, endMs: 520 }])
    expect(heardWords("nope")).toBeNull()
    // A segment that said something and gave no words for it: no hearing.
    expect(
      heardWords({ segments: [{ text: " my key is", words: [] }] })
    ).toBeNull()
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

describe("webcamRefusal: a webcam box never switches change scoring off (LSR2)", () => {
  const refusal = (
    webcam: { x: number; y: number; width: number; height: number },
    regions = REGIONS
  ): string | null => webcamRefusal({ ...regions, webcam }, FRAME)
  it("takes a small box clear of the phone and records, inside the frame", () => {
    expect(refusal({ x: 0, y: 840, width: 320, height: 240 })).toBeNull()
    expect(webcamRefusal(REGIONS, FRAME)).toBeNull()
  })
  it("refuses a box past the frame's edge, clear of the phone and records", () => {
    expect(refusal({ x: 0, y: 900, width: 320, height: 240 })).toBe(
      "the setup's webcam box lies outside the frame"
    )
    expect(refusal({ x: 1000, y: 0, width: 921, height: 60 })).toBe(
      "the setup's webcam box lies outside the frame"
    )
    for (const webcam of [
      { x: -1, y: 840, width: 320, height: 240 },
      { x: 0, y: -1, width: 320, height: 240 },
    ])
      expect(refusal(webcam)).toBe(
        "the setup's webcam box lies outside the frame"
      )
  })
  it("takes exactly a quarter of the frame, and refuses a pixel column more", () => {
    expect(refusal({ x: 0, y: 540, width: 960, height: 540 })).toBeNull()
    expect(refusal({ x: 0, y: 540, width: 961, height: 540 })).toBe(
      "the setup's webcam box takes too much of the frame"
    )
  })
  it("refuses a box over the phone, or over a records region outside it", () => {
    expect(refusal({ x: 1300, y: 840, width: 320, height: 240 })).toBe(
      "the setup's webcam box overlaps the phone or a records region"
    )
    const desk = { x: 100, y: 100, width: 300, height: 200 }
    const regions = { ...REGIONS, records: [RECORDS, desk] }
    expect(refusal({ x: 200, y: 250, width: 320, height: 240 }, regions)).toBe(
      "the setup's webcam box overlaps the phone or a records region"
    )
    expect(refusal({ x: 200, y: 250, width: 320, height: 240 })).toBeNull()
  })
})

describe("mostlyInside: what the recheck forgives as a blur's own noise", () => {
  it("counts the area covers share once", () => {
    const box = { x: 0, y: 0, width: 100, height: 100 }
    const half = { x: 0, y: 0, width: 100, height: 50 }
    expect(coveredShare(box, [half, half])).toBe(0.5)
    expect(
      coveredShare(box, [half, { x: 0, y: 25, width: 50, height: 75 }])
    ).toBe(0.75)
    expect(coveredShare(box, [{ x: 200, y: 0, width: 9, height: 9 }])).toBe(0)
  })

  const blur = { x: 100, y: 100, width: 200, height: 40 }
  it("a word mostly in the blur is its noise; one just beside it is not", () => {
    expect(mostlyInside({ x: 120, y: 105, width: 60, height: 20 }, blur)).toBe(
      true
    )
    expect(mostlyInside({ x: 120, y: 145, width: 60, height: 18 }, blur)).toBe(
      false
    )
    expect(mostlyInside({ x: 280, y: 105, width: 60, height: 20 }, blur)).toBe(
      false
    )
  })
})

describe("redact carries a find and reads past the cut's edge (LSR2)", () => {
  it("a neighbour that misreads the find still shows it, so the cover reaches past it", () => {
    const samples = covering()
    samples[2] = read(12_000, [
      line("mail me at alex.doe@example.com", 60, 300),
    ])
    samples[3] = read(13_000, [line("mail me at alex.doe@exarnple", 60, 300)])
    const r = redact(span, samples, [], REGIONS, OWN, FRAME)
    expect(r.blurs.map((b) => [b.why, b.fromMs, b.toMs])).toEqual([
      ["email", 1000, 4000],
    ])
  })

  it("a number the cut's edge splits is muted where it is said inside", () => {
    const words = [
      "call",
      "five",
      "five",
      "five",
      "one",
      "two",
      "three",
      "four",
    ].map((text, i) => ({
      text,
      startMs: 8000 + i * 500,
      endMs: 8000 + i * 500 + 400,
    }))
    const r = redact(span, covering(), words, REGIONS, OWN, FRAME)
    expect(r.mutes.map((m) => [m.why, m.fromMs])).toEqual([["phone-number", 0]])
  })

  it("a pattern find is filled opaque; a record is blurred", () => {
    const samples = covering()
    samples[2] = read(12_000, [
      line("alex.doe@example.com", 60, 300),
      line("Korean 34 min", 1420, 400),
    ])
    const graph = redactionFilter(
      redact(span, samples, [], REGIONS, OWN, FRAME)
    )
    expect(graph).toMatch(/drawbox=x=\d+:y=\d+:w=\d+:h=\d+:color=black:t=fill/u)
    expect(graph).toContain("boxblur")
  })
})

describe("recheckFinds: what the second read of a cut refuses it for (LSR3)", () => {
  const doubtful = (text: string, x: number, y: number): OcrLine => ({
    words: [{ text, box: { x, y, width: 80, height: 30 }, conf: 20 }],
  })
  const samples = covering()
  samples[2] = read(12_000, [line("mail me at alex.doe@example.com", 60, 300)])
  const r = redact(span, samples, [], REGIONS, OWN, FRAME)

  it("forgives a doubtful word inside a cover, or the same word seen there", () => {
    const inCover = r.blurs[0]?.box
    if (inCover === undefined) throw new Error("no cover")
    expect(
      recheckFinds(
        [doubtful("xq9", inCover.x + 10, inCover.y + 5)],
        2000,
        r,
        samples,
        REGIONS,
        OWN
      )
    ).toEqual([])
    expect(
      recheckFinds([doubtful("At.", 237, 298)], 2000, r, samples, REGIONS, OWN)
    ).toEqual([])
  })

  it("forgives covered pixels read as glyphs, and a clear word reread garbled (C2422)", () => {
    const cover = r.blurs[0]?.box
    if (cover === undefined) throw new Error("no cover")
    const glyph: OcrLine = {
      words: [
        {
          text: "Korean34min",
          box: { x: cover.x + 5, y: cover.y + 5, width: 60, height: 20 },
          conf: 12,
        },
      ],
    }
    expect(recheckFinds([glyph], 2000, r, samples, REGIONS, OWN)).toEqual([])
    expect(
      recheckFinds([doubtful("at", 240, 300)], 2000, r, samples, REGIONS, OWN)
    ).toEqual([])
  })

  it("never forgives a pattern or a screen under a cover, or a word half outside it", () => {
    const cover = r.blurs[0]?.box
    if (cover === undefined) throw new Error("no cover")
    const read = (
      text: string,
      x: number,
      width: number,
      conf: number
    ): OcrLine => ({
      words: [{ text, box: { x, y: cover.y + 5, width, height: 20 }, conf }],
    })
    // An address read faintly through the cover: the cover failed.
    expect(
      recheckFinds(
        [read("robin@example.com", cover.x + 5, 120, 20)],
        2000,
        r,
        samples,
        REGIONS,
        OWN
      ).map((f) => f.kind)
    ).toContain("email")
    // A faint glyph half outside the cover is new text beside it.
    expect(
      recheckFinds(
        [read("xq9zz", cover.x + cover.width - 20, 80, 10)],
        2000,
        r,
        samples,
        REGIONS,
        OWN
      ).map((f) => f.kind)
    ).toEqual(["doubtful"])
  })

  it("never forgives a reread of the find itself, or a doubtful word under a cover read above glyphs (C2423)", () => {
    const cover = r.blurs[0]?.box
    if (cover === undefined) throw new Error("no cover")
    // The address misread beside its own cover: the first read's address
    // was a find, so it is no clear word to be alike.
    const misread: OcrLine = {
      words: [
        {
          text: "alex.doe@exarnple",
          box: {
            x: cover.x + cover.width - 60,
            y: cover.y + 5,
            width: 220,
            height: 20,
          },
          conf: 45,
        },
      ],
    }
    expect(
      recheckFinds([misread], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).toEqual(["doubtful"])
    // Under the cover but read at 45, above glyph confidence: the cover failed.
    const faint: OcrLine = {
      words: [
        {
          text: "xq9zz",
          box: { x: cover.x + 10, y: cover.y + 5, width: 60, height: 20 },
          conf: 45,
        },
      ],
    }
    expect(
      recheckFinds([faint], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).toEqual(["doubtful"])
    // A glyph half under the cover is not wholly under it.
    const half: OcrLine = {
      words: [
        {
          text: "xq9zz",
          box: {
            x: cover.x + cover.width - 40,
            y: cover.y + 5,
            width: 80,
            height: 20,
          },
          conf: 10,
        },
      ],
    }
    expect(
      recheckFinds([half], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).toEqual(["doubtful"])
  })

  it("refuses text read with confidence under a cover", () => {
    const cover = r.blurs[0]?.box
    if (cover === undefined) throw new Error("no cover")
    const clear: OcrLine = {
      words: [
        {
          text: "robin@example.com",
          box: { x: cover.x + 5, y: cover.y + 5, width: 120, height: 20 },
          conf: 95,
        },
      ],
    }
    expect(
      recheckFinds([clear], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).toEqual(["email"])
  })

  it("refuses a doubtful word the first read never saw there, even beside a cover", () => {
    expect(
      recheckFinds(
        [doubtful("s3cr3t", 60, 340)],
        2000,
        r,
        samples,
        REGIONS,
        OWN
      ).map((f) => f.kind)
    ).toEqual(["doubtful"])
  })
})

describe("redacted text: what a session may read of a frame or a hearing (LSR3)", () => {
  it("every find is replaced by its kind", () => {
    expect(
      redactedLines(
        [
          line("mail me at alex.doe@example.com", 60, 300),
          line("Korean 34 min", 1420, 400),
          // A banner's preview has no screen word of its own; the banner's
          // cover over the phone takes it.
          line("Messages * now", 1400, 100),
          line("Alex: see you at six", 1400, 150),
        ],
        REGIONS,
        OWN
      )
    ).toEqual([
      "mail me at [email]",
      "[record]",
      "[notification]",
      "[notification]",
    ])
    const words = ["the", "oak", "box", "answered"].map((text, i) => ({
      text,
      startMs: i * 500,
      endMs: i * 500 + 400,
    }))
    expect(joinMarked(redactedWords(words, OWN))).toBe("the [private] answered")
    // A word heard with no length, first of its find, is still covered.
    expect(
      redactedWords(
        [
          { text: "mail", startMs: 0, endMs: 300 },
          { text: "robin@example.com", startMs: 400, endMs: 400 },
          { text: "now", startMs: 500, endMs: 700 },
        ],
        OWN
      )
    ).toEqual(["mail", "[email]", "now"])
    // Read over every word at once, a number said across two speakers' runs
    // is covered in both.
    const said = ["my", "number", "is", "555", "1234", "ok"].map((text, i) => ({
      text,
      startMs: i * 500,
      endMs: i * 500 + 400,
    }))
    expect(redactedWords(said, OWN)).toEqual([
      "my",
      "number",
      "is",
      "[phone-number]",
      "[phone-number]",
      "ok",
    ])
  })
})

describe("sampling: each frame sought on its own, at its own time (LSR2)", () => {
  it("samples every second and the moment before the end", () => {
    expect(sampleTimes(0, 3000, 1000)).toEqual([0, 1000, 2000, 2950])
    expect(sampleTimes(0, 2000, 1000, 500)).toEqual([500, 1500, 1950])
  })

  it("paints the webcam out before scoring where the picture changes", () => {
    expect(changeFilter(undefined)).toMatch(/^select=/u)
    expect(changeFilter({ x: 10, y: 20, width: 320, height: 240 })).toMatch(
      /^drawbox=x=10:y=20:w=320:h=240:color=black:t=fill,select=/u
    )
  })

  it("seeks before the input and writes one frame, per time", () => {
    const args = seekArgs("My Videos/a b.mkv", 12_000, "f.png", "first")
    expect(args.indexOf("-ss")).toBeLessThan(args.indexOf("-i"))
    expect(args[args.indexOf("-ss") + 1]).toBe("12.000")
    expect(args[args.indexOf("-i") + 1]).toBe("My Videos/a b.mkv")
    expect(args.slice(-3)).toEqual(["-frames:v", "1", "f.png"])
    expect(seekArgs("a.mkv", 0, "f.png", "second")).toContain(
      "scale=iw*2:ih*2:flags=lanczos"
    )
  })
})

describe("unheardStretches: the second hearing, window by window (LSR3)", () => {
  const w = (
    startMs: number,
    text = "word"
  ): { text: string; startMs: number; endMs: number } => ({
    text,
    startMs,
    endMs: startMs + 300,
  })
  const first = Array.from({ length: 20 }, (_, k) => w(k * 1000))
  it("a hearing that hears each window clears", () => {
    expect(unheardStretches(first, first, [], 20_000)).toEqual([])
  })
  it("a window the second hearing missed is refused, though the total is half", () => {
    const halfAgain = first.filter((x) => x.startMs < 10_000)
    expect(unheardStretches(first, halfAgain, [], 20_000)).toEqual([
      { fromMs: 10_000, toMs: 20_000 },
    ])
  })
  it("words invented in a muted silence make up for nothing", () => {
    const invented = Array.from({ length: 30 }, (_, k) =>
      w(15_000 + k * 100, "thanks")
    )
    const mutes = [{ fromMs: 14_000, toMs: 19_000 }]
    expect(
      unheardStretches(
        first.filter((x) => x.startMs < 10_000),
        [...first.filter((x) => x.startMs < 10_000), ...invented],
        mutes,
        20_000
      )
    ).toEqual([])
    expect(
      unheardStretches(
        first,
        [...first.filter((x) => x.startMs < 10_000), ...invented],
        mutes,
        20_000
      )
    ).toEqual([{ fromMs: 10_000, toMs: 20_000 }])
  })
})

describe("changeTimes: where the picture changes, read too (LSR2)", () => {
  it("keeps the changes that changed most in each second, on the recording's clock", () => {
    const frame = (t: number, score: number): string =>
      `[Parsed_metadata_1 @ 0x1] frame:0 pts:1 pts_time:${String(t)}\n[Parsed_metadata_1 @ 0x1] lavfi.scene_score=${String(score)}`
    const stderr = [
      frame(3.0, 0.003),
      frame(3.033, 0.003),
      frame(3.067, 0.003),
      frame(3.5, 0.05),
      frame(7.079, 0.04),
    ].join("\n")
    // Webcam noise at the start of second 3 does not crowd out the flash.
    expect(changeTimes(stderr, 10_000, 2)).toEqual([13_000, 13_500, 17_079])
  })
})

describe("split keys and addresses are read joined (LSR1)", () => {
  it("a key OCR split in two, or an address split at its @, is found; ordinary words are not run together", () => {
    expect(
      kinds([line("key deadbeef00112233 44556677aabbccdd end", 60, 60)])
    ).toContain("token")
    expect(kinds([line("mail robin@ example.com now", 60, 60)])).toContain(
      "email"
    )
    expect(
      kinds([
        line(
          "Today 3 commits landed on the branch for the Bluetooth button fix",
          60,
          60
        ),
      ])
    ).toEqual([])
  })
})

describe("the carry and the recheck read a find's own line (LSR2, C2423)", () => {
  it("a cover over the whole phone does not ride on the app's unchanging chrome", () => {
    const samples = covering().map((x) =>
      read(x.atMs, [line("Clock", 1420, 140), line("Start", 1420, 900)])
    )
    samples[1] = read(11_000, [
      line("Clock", 1420, 140),
      line("Messages * now", 1400, 100),
      line("Start", 1420, 900),
    ])
    const r = redact(span, samples, [], REGIONS, OWN, FRAME)
    const phone = r.blurs.find((b) => b.why === "notification")
    expect([phone?.fromMs, phone?.toMs]).toEqual([0, 2000])
  })

  it("forgives clear words reread as one block beside a cover", () => {
    const samples = covering()
    // Two passes and two samples read the same line.
    samples[2] = read(12_000, [
      line("mail me at alex.doe@example.com", 60, 300),
      line("mail me at alex.doe@example.com", 60, 300),
    ])
    samples[3] = read(13_000, [line("mail me at", 60, 300)])
    const r = redact(span, samples, [], REGIONS, OWN, FRAME)
    const block: OcrLine = {
      words: [
        {
          text: "mailmeat",
          box: { x: 56, y: 290, width: 210, height: 40 },
          conf: 45,
        },
      ],
    }
    expect(recheckFinds([block], 2000, r, samples, REGIONS, OWN)).toEqual([])
  })

  it("a word taller than half the frame is a picture region, kept in every read", () => {
    expect(tall({ box: { height: 966 } }, 1080)).toBe(true)
    expect(tall({ box: { height: 120 } }, 1080)).toBe(false)
  })
})

describe("a clear word stretched over a fill is that word (C2423)", () => {
  it("forgives it over a fill, never over a blur", () => {
    const samples = covering()
    samples[2] = read(12_000, [
      line("mail me at alex.doe@example.com", 60, 300),
      line("note Korean 34 min", 1360, 400),
    ])
    const r = redact(span, samples, [], REGIONS, OWN, FRAME)
    const fill = r.blurs.find((b) => b.why === "email")?.box
    const blur = r.blurs.find((b) => b.why === "record")?.box
    if (fill === undefined || blur === undefined) throw new Error("no covers")
    const over = (
      box: { x: number; y: number; width: number; height: number },
      text: string
    ): OcrLine => ({
      words: [
        {
          text,
          box: {
            x: box.x - 20,
            y: box.y,
            width: box.width + 20,
            height: box.height,
          },
          conf: 50,
        },
      ],
    })
    expect(
      recheckFinds([over(fill, "at")], 2000, r, samples, REGIONS, OWN)
    ).toEqual([])
    expect(
      recheckFinds([over(blur, "note")], 2000, r, samples, REGIONS, OWN).map(
        (f) => f.kind
      )
    ).toContain("doubtful")
  })
})

describe("this round's limits on the recheck and the scan (C2423, LSR1)", () => {
  const samples = covering()
  samples[2] = read(12_000, [line("Reach me at robin@example.com", 60, 300)])
  const r = redact(span, samples, [], REGIONS, OWN, FRAME)
  const fill = r.blurs.find((b) => b.why === "email")?.box
  it("never forgives a word with more letters than the clear words seen there", () => {
    if (fill === undefined) throw new Error("no fill")
    const leaked: OcrLine = {
      words: [
        {
          text: "Reachmeatrobin",
          box: { x: 60, y: fill.y, width: fill.x - 60 + 40, height: 30 },
          conf: 45,
        },
      ],
    }
    expect(
      recheckFinds([leaked], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).toContain("doubtful")
  })
  it("forgives the very letters of clear words anywhere; alike ones only against a cover", () => {
    const merged: OcrLine = {
      words: [
        {
          text: "Reachme",
          box: { x: 60, y: 300, width: 140, height: 30 },
          conf: 45,
        },
      ],
    }
    expect(recheckFinds([merged], 2000, r, samples, REGIONS, OWN)).toEqual([])
    const garbled: OcrLine = {
      words: [
        {
          text: "Reachrne",
          box: { x: 60, y: 300, width: 140, height: 30 },
          conf: 45,
        },
      ],
    }
    expect(
      recheckFinds([garbled], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).toEqual(["doubtful"])
  })

  it("never forgives a word that lies against no cover", () => {
    const apart: OcrLine = {
      words: [
        {
          text: "Reach",
          box: { x: 60, y: 600, width: 100, height: 30 },
          conf: 45,
        },
      ],
    }
    expect(
      recheckFinds([apart], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).toEqual(["doubtful"])
  })
  it("carries a find through neighbours that misread it alike", () => {
    const s = covering()
    s[1] = read(11_000, [line("robin@example.com", 60, 300)])
    s[2] = read(12_000, [line("robin@exarnple,corn", 60, 300)])
    s[3] = read(13_000, [line("robin@exarnple,corn", 60, 300)])
    s[4] = read(14_000, [line("robin@example.com", 60, 300)])
    const covered = redact(span, s, [], REGIONS, OWN, FRAME).blurs.filter(
      (b) => b.why === "email"
    )
    expect(covered.map((b) => [b.fromMs, b.toMs])).toEqual([[0, 4000]])
  })
  it("reads a key split after its prefix, and an address split before its dot", () => {
    expect(kinds([line("key AKIA IOSFODNN7EXAMPLE end", 60, 60)])).toContain(
      "token"
    )
    expect(kinds([line("mail robin@exa mple.com now", 60, 60)])).toContain(
      "email"
    )
  })
})

describe("the recheck's last limits (C2423)", () => {
  const samples = covering()
  samples[2] = read(12_000, [line("Reach me at robin@example.com", 60, 300)])
  const r = redact(span, samples, [], REGIONS, OWN, FRAME)
  const fill = r.blurs.find((b) => b.why === "email")?.box
  it("never forgives legible large text read faintly beside a cover", () => {
    if (fill === undefined) throw new Error("no fill")
    const big: OcrLine = {
      words: [
        {
          text: "bin",
          box: { x: fill.x - 200, y: 200, width: 300, height: 250 },
          conf: 10,
        },
      ],
    }
    expect(
      recheckFinds([big], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).toContain("doubtful")
  })
  it("forgives a tall glyph over a cover only mostly inside the phone or under the covers", () => {
    if (fill === undefined) throw new Error("no fill")
    const records = {
      ...r,
      blurs: [
        ...r.blurs,
        { why: "record" as const, box: RECORDS, fromMs: 0, toMs: 60_000 },
      ],
    }
    const tallAt = (
      text: string,
      box: { x: number; y: number; width: number; height: number }
    ): OcrLine => ({ words: [{ text, box, conf: 20 }] })
    // The blurred phone, read as one glyph: mostly inside the phone, over a
    // small blur on it.
    const onPhone = {
      ...r,
      blurs: [
        ...r.blurs,
        {
          why: "record" as const,
          box: { x: 1400, y: 400, width: 100, height: 100 },
          fromMs: 0,
          toMs: 60_000,
        },
      ],
    }
    const phone = tallAt("bin", { x: 1390, y: 90, width: 420, height: 900 })
    expect(recheckFinds([phone], 2000, onPhone, samples, REGIONS, OWN)).toEqual(
      []
    )
    // Mostly under the covers together, the phone aside.
    const panel = {
      ...r,
      blurs: [
        ...r.blurs,
        {
          why: "record" as const,
          box: { x: 0, y: 0, width: 800, height: 1000 },
          fromMs: 0,
          toMs: 60_000,
        },
      ],
    }
    const under = tallAt("bin", { x: 500, y: 10, width: 500, height: 700 })
    expect(recheckFinds([under], 2000, panel, samples, REGIONS, OWN)).toEqual(
      []
    )
    // Mostly inside the phone with no cover there: refused.
    expect(
      recheckFinds([phone], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).not.toEqual([])
    // Two covers on one stretch hide it once: a quarter, refused.
    const twice = {
      ...r,
      blurs: [
        ...r.blurs,
        ...(["record", "doubtful"] as const).map((why) => ({
          why,
          box: { x: 500, y: 10, width: 500, height: 180 },
          fromMs: 0,
          toMs: 60_000,
        })),
      ],
    }
    expect(
      recheckFinds([under], 2000, twice, samples, REGIONS, OWN).map(
        (f) => f.kind
      )
    ).toEqual(["doubtful"])
    // Touching a records blur from outside, or a fill by 10 px: refused.
    const beside = tallAt("bin", { x: 970, y: 100, width: 420, height: 600 })
    expect(
      recheckFinds([beside], 2000, records, samples, REGIONS, OWN).map(
        (f) => f.kind
      )
    ).toEqual(["doubtful"])
    const code = tallAt("482913", {
      x: fill.x - 390,
      y: 100,
      width: 400,
      height: 600,
    })
    expect(
      recheckFinds([code], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).not.toEqual([])
    const word = tallAt("bin", {
      x: fill.x - 390,
      y: 100,
      width: 400,
      height: 600,
    })
    expect(
      recheckFinds([word], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).toEqual(["doubtful"])
  })
  it("refuses a clear word's reread when it lies mostly under the blurs", () => {
    const at = { x: 240, y: 300, width: 40, height: 30 }
    const reread: OcrLine = { words: [{ text: "at", box: at, conf: 45 }] }
    expect(recheckFinds([reread], 2000, r, samples, REGIONS, OWN)).toEqual([])
    const blurred = {
      ...r,
      blurs: [
        ...r.blurs,
        {
          why: "record" as const,
          box: { x: 230, y: 290, width: 60, height: 50 },
          fromMs: 0,
          toMs: 60_000,
        },
      ],
    }
    expect(
      recheckFinds([reread], 2000, blurred, samples, REGIONS, OWN).map(
        (f) => f.kind
      )
    ).toEqual(["doubtful"])
  })
  it("never forgives one letter more than the clear words, past a fill's edge", () => {
    if (fill === undefined) throw new Error("no fill")
    const more: OcrLine = {
      words: [
        {
          text: "atr",
          box: { x: fill.x - 40, y: fill.y, width: 60, height: 30 },
          conf: 45,
        },
      ],
    }
    expect(
      recheckFinds([more], 2000, r, samples, REGIONS, OWN).map((f) => f.kind)
    ).toEqual(["doubtful"])
  })
})
