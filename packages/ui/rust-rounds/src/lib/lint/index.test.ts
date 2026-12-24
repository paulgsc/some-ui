import CARD_TUTOR from "@rust-rounds-root/CARD-TUTOR.md?raw"
import type { Card, Round, RoundLog } from "@rust-rounds/lib/formats"
import { LOG_SCHEMA } from "@rust-rounds/lib/formats"
import type { Finding } from "@rust-rounds/lib/lint"
import {
  columns,
  describeFinding,
  LINE_WIDTH_CAP,
  lintRound,
  PROGRAM_LINE_CAP,
} from "@rust-rounds/lib/lint"
import { playedOf, UNHEARD } from "@rust-rounds/lib/play/played"
import { INDEXING_01 } from "@rust-rounds/lib/worked-example"
import { WORKED_LOG } from "@rust-rounds/lib/worked-example/fixture"
import { QUESTION_PROGRAM_LINES, questionFit } from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

const NO_LOG: RoundLog = { schema: LOG_SCHEMA, sessions: [] }

const [READ, VARIANT] = INDEXING_01.cards
if (READ?.kind !== "read" || VARIANT?.kind !== "variant") {
  throw new Error("the worked example changed shape")
}

const roundOf = (...cards: Array<Card>): Round => ({ ...INDEXING_01, cards })

const refine = (note: string): Card => ({
  kind: "refine",
  id: "e",
  note,
  nudge: "rustc's message names a trait. Which one?",
  aim: "understand",
  say: "Say again why `s[r]` doesn't compile, naming the trait.",
})

describe("columns", () => {
  it("counts grapheme clusters, two for a wide one", () => {
    expect(columns('let s = "aéz";')).toBe(14)
    expect(columns("é")).toBe(1)
    expect(columns("한글")).toBe(4)
    expect(columns("ｚ")).toBe(2)
    expect(columns("🦀")).toBe(2)
    expect(columns("\tx")).toBe(5)
  })
})

describe("lintRound", () => {
  it("finds nothing in the worked example", () => {
    expect(lintRound(INDEXING_01, playedOf(WORKED_LOG))).toEqual([])
  })

  it("reports a line past the width cap, in a program and in a hunk", () => {
    const wide = `    let t = "${"x".repeat(LINE_WIDTH_CAP)}";`
    const program = READ.program.replace("    let r: usize = 3;", wide)
    const round = roundOf(
      { ...READ, program },
      { ...VARIANT, hunk: { line: 4, replace: wide } }
    )
    const width = wide.length
    expect(lintRound(round, playedOf(NO_LOG))).toEqual([
      { kind: "line-too-wide", card: "a", line: 3, width },
      { kind: "line-too-wide", card: "b", line: 4, width },
    ])
  })

  it("reports a line of wide characters that fits in characters but not in columns", () => {
    const line = `// ${"한".repeat(20)}`
    const round = roundOf({ ...READ, program: `${line}\nfn main() {}\n` })
    expect(lintRound(round, playedOf(NO_LOG))).toEqual([
      { kind: "line-too-wide", card: "a", line: 1, width: 43 },
    ])
  })

  it("reports a tab", () => {
    const program = READ.program.replace("    let r", "\tlet r")
    expect(lintRound(roundOf({ ...READ, program }), playedOf(NO_LOG))).toEqual([
      { kind: "tab", card: "a", line: 3 },
    ])
  })

  it("reports a program over the line cap", () => {
    const program = `fn main() {\n${"    let _ = 1;\n".repeat(PROGRAM_LINE_CAP - 1)}}\n`
    expect(lintRound(roundOf({ ...READ, program }), playedOf(NO_LOG))).toEqual([
      { kind: "program-too-long", card: "a", lines: PROGRAM_LINE_CAP + 1 },
    ])
  })

  it("reports a hunk that changes nothing", () => {
    const same = { ...VARIANT, hunk: { line: 4, replace: "    let c = s[r];" } }
    expect(lintRound(roundOf(READ, same), playedOf(NO_LOG))).toEqual([
      { kind: "hunk-changes-nothing", card: "b" },
    ])
  })

  it("reports a refine card naming a note the log never saw", () => {
    expect(
      lintRound(roundOf(READ, refine("note-0001")), playedOf(WORKED_LOG))
    ).toEqual([])
    expect(
      lintRound(roundOf(READ, refine("note-9999")), playedOf(WORKED_LOG))
    ).toEqual([{ kind: "unknown-note", card: "e", note: "note-9999" }])
  })

  it("says nothing of a name it lacks while the log may hold more than is known here", () => {
    const round = {
      ...roundOf(READ, refine("note-9999")),
      fromMyDesk: ["2026-10-31T09:00:00Z"],
    }
    expect(lintRound(round, UNHEARD)).toEqual([])
  })

  it("counts a note said about a pasted error as seen", () => {
    const log: RoundLog = {
      ...NO_LOG,
      sessions: [
        {
          ...WORKED_LOG.sessions[0]!,
          cards: [],
          fromMyDesk: [
            {
              at: "2026-10-30T09:00:00Z",
              pasted: "error[E0382]",
              note: "note-desk",
            },
          ],
        },
      ],
    }
    expect(
      lintRound(roundOf(READ, refine("note-desk")), playedOf(log))
    ).toEqual([])
    // A round built from that paste names it by when it was made (RR4c).
    const fromDesk = { ...roundOf(READ), fromMyDesk: ["2026-10-30T09:00:00Z"] }
    expect(lintRound(fromDesk, playedOf(log))).toEqual([])
    expect(
      lintRound(
        { ...fromDesk, fromMyDesk: ["2026-10-31T09:00:00Z"] },
        playedOf(log)
      )
    ).toEqual([{ kind: "unknown-desk-paste", at: "2026-10-31T09:00:00Z" }])
  })
})

describe("describeFinding", () => {
  it("says what to do for every kind, naming the card where there is one", () => {
    const findings: Array<Finding> = [
      { kind: "line-too-wide", card: "a", line: 3, width: 52 },
      { kind: "tab", card: "a", line: 3 },
      { kind: "program-too-long", card: "a", lines: 30 },
      { kind: "hunk-changes-nothing", card: "b" },
      { kind: "unknown-note", card: "e", note: "note-9" },
    ]
    for (const finding of findings) {
      expect(describeFinding(finding)).toMatch(/^card "[a-e]"/)
    }
    expect(describeFinding({ kind: "no-tutor-notes" })).toMatch(/tutor notes/)
  })

  it("agrees with CARD-TUTOR.md on both caps", () => {
    expect(CARD_TUTOR).toContain(`at most ${LINE_WIDTH_CAP} columns`)
    expect(CARD_TUTOR).toContain(`at most ${PROGRAM_LINE_CAP} lines`)
  })
})

describe("the essay's question scene (EF1)", () => {
  it("holds the most lines a program may have, at the widest a line may be", () => {
    expect(QUESTION_PROGRAM_LINES).toBe(PROGRAM_LINE_CAP)
    const program = Array.from({ length: PROGRAM_LINE_CAP }, () =>
      "m".repeat(LINE_WIDTH_CAP)
    ).join("\n")
    expect(
      questionFit({
        id: "HF-202",
        title: "Park a bike at a full dock",
        spec: "A rider docks at a full station.",
        figures: ["F1: 40 docks"],
        points: ["Who owns the dock?", "What does the rider hold?"],
        program,
      })
    ).toEqual([])
  })
})
