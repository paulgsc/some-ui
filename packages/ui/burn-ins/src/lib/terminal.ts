/**
 * The terminal card (CARDS2, #2467), design `terminal-v1`: a card's kicker
 * and title in the header, and in the body a terminal window, its title bar
 * and its lines, each line appearing at its time (`./cards`' `appearing`),
 * with its prompt, keyword, text and comment in their colours and
 * an optional status badge (`./badge`) beside it. The lines sit centred
 * down the window.
 *
 * It never cuts text and never carries a value: `prepare` refuses, naming
 * the line, one that doesn't fit the window (with its badge open, when it
 * spells itself out, since the line's text moves aside for it), one with a
 * character the monospace lacks (`./mono`), and one that gives a value
 * (`./cards`' values rule).
 *
 * Design `terminal-v2` (#3476) draws the same window from the same params
 * and refuses the same lines, and types its commands: a line with a prompt
 * shows the prompt as v1 shows a line, then its keyword and text appear a
 * character every `TYPING.charMs` behind a steady block cursor, and its
 * comment once the last character is typed. Every line appears at the time
 * v1 gives it, so a badge spells itself out when the renderer's `revealEnds`
 * says (BS1); instead the card is refused when another line would appear
 * while a command is still typing, naming the earliest time that line may
 * take, so what a command prints never shows before the command. A line with
 * no prompt (output, a comment) appears as in v1. Every frame is a function
 * of the drawing and `t` alone.
 *
 * Design `terminal-v3`, the live log (#2980, the owner's pick of the
 * explainer's look; C2672): the same window over a real capture, as a guide
 * shows it while explaining. Its lines appear at the times the capture gives
 * them, in a smaller monospace; a line too long for the window wraps onto
 * the rows under it, never cut; and once the window is full it keeps the
 * newest rows, the older scrolling off the top. It types nothing; a line's
 * badge sits beside its first row and spells itself out as in v1, the
 * window keeping room for it, so no row is cut while it is open. The values rule and the
 * monospace's characters hold as in v1, so a capture that prints `NAME=value`
 * is refused, naming the line (`logLineProblem`, which the recorder runs on
 * each line of a capture to name it by its own number). Rows are shown in
 * the order of their times; lines that appear at one time and take more
 * rows than the window holds are refused, since the first would never show,
 * as is a log that would scroll a badge away while it spells itself out. v1 and v2 hold at most `MOST_LINES` lines; v3
 * up to `MOST_LOG_LINES`.
 */

import { z } from "zod"

import {
  badgeAt,
  BadgeStateSchema,
  openness,
  openReach,
  openWidth,
  REVEAL,
  type BadgeMark,
  type BadgeState,
} from "./badge"
import {
  appearing,
  badgesOpening,
  CARD_INK,
  cardBody,
  cardHeading,
  CardHeadSchema,
  drawStamp,
  ItemAtSchema,
  itemTimes,
  wordsProblem,
  type StampLine,
} from "./cards"
import type { Box, Geometry } from "./geometry"
import {
  cardSpace,
  INK,
  textBoxes,
  type Panel,
  type TextFrame,
} from "./journal"
import { monoWidth } from "./mono"
import type { Parsed } from "./parsed"

export const TERMINAL_DESIGNS = [
  "terminal-v1",
  "terminal-v2",
  "terminal-v3",
] as const

/** The most lines v1 and v2 hold: a window's worth, set side by side. */
export const MOST_LINES = 12
/**
 * The most lines of a capture v3 holds, scrolling. A policy limit: a guide
 * shows a moment of a log, not the whole of it; move it with the design.
 */
export const MOST_LOG_LINES = 120

type TerminalDesign = (typeof TERMINAL_DESIGNS)[number]

const LineSchema = z
  .strictObject({
    /** Drawn muted before the rest, with a space: `$`, `#`. */
    prompt: z.string().default(""),
    /** A command or a name, in the key colour. */
    keyword: z.string().default(""),
    text: z.string().default(""),
    /** Muted, after the rest. */
    comment: z.string().default(""),
    badge: BadgeStateSchema.optional(),
    atMs: ItemAtSchema,
  })
  .refine((l) => (l.prompt + l.keyword + l.text + l.comment).length > 0, {
    error: "a line says something",
  })

export const TerminalParamsSchema = z.strictObject({
  ...CardHeadSchema.shape,
  /** The window's title bar. */
  bar: z.string().default(""),
  lines: z.array(LineSchema).min(1).max(MOST_LOG_LINES),
})

export type TerminalParams = z.infer<typeof TerminalParamsSchema>
type Line = TerminalParams["lines"][number]

/** In the frame's pixels; both frames' shorter side is 1080 (`./geometry`). */
const SIZE_PX = 28
const LINE_HEIGHT = 1.45
const ROW_GAP = 10
const BAR_PX = 56
const BAR_SIZE_PX = 22
const PAD_X = 28
const PAD_Y = 24
const BADGE_PX = 26
const BADGE_COLUMN = BADGE_PX + 18
const DOT_PX = 14
const DOT_STEP = 24
/** `terminal-v3`'s smaller type: a log's lines run long. */
const LOG_SIZE_PX = 20

/** A run of a line's text in one colour, and which of the line's parts it is. */
type Span = {
  readonly text: string
  readonly colour: string
  readonly part: "prompt" | "keyword" | "text" | "comment"
}

type LineDrawing = {
  readonly x: number
  readonly y: number
  readonly spans: ReadonlyArray<Span>
  /** What `terminal-v2` types, the keyword's and text's characters; 0 for a line with no prompt, and for every line under v1. */
  readonly typed: number
  readonly badge: BadgeState | undefined
  readonly atMs: number
  readonly opens: boolean
}

/** The window drawn once, for `frameAt` to time. */
export type TerminalDrawing = {
  /** The heading, and the window, its title bar's foot and dots as panels. */
  readonly card: TextFrame
  readonly stamp: StampLine
  readonly bar: {
    readonly x: number
    readonly y: number
    readonly text: string
  } | null
  readonly lines: ReadonlyArray<LineDrawing>
  /** `terminal-v3`'s rows, which scroll; undefined in v1 and v2. */
  readonly log: LogDrawing | undefined
}

/** A capture's lines set as rows, each wrapped line one row per part. */
type LogDrawing = {
  readonly x: number
  /** Where the first row sits, and how far apart the rows are. */
  readonly top: number
  readonly pitch: number
  /** How many rows the window shows. */
  readonly holds: number
  readonly rows: ReadonlyArray<{
    readonly line: number
    readonly wrap: number
    readonly spans: ReadonlyArray<Span>
    readonly atMs: number
    /** The line's badge, on its first row only. */
    readonly badge: BadgeState | undefined
    readonly opens: boolean
  }>
}

type TerminalRow = {
  /** Which line it is, from 0. */
  readonly line: number
  /** Where its text starts, moved aside while its badge is open. */
  readonly x: number
  readonly y: number
  readonly spans: ReadonlyArray<Span>
  readonly opacity: number
  readonly badge: BadgeMark | null
  /** The block cursor while `terminal-v2` types the line; null otherwise. */
  readonly cursor: Box | null
  /** `terminal-v3`: which row of a wrapped line, and the row's type size. */
  readonly wrap: number | undefined
  readonly sizePx: number | undefined
}

export type TerminalFrame = Omit<TerminalDrawing, "lines" | "log"> & {
  readonly rows: ReadonlyArray<TerminalRow>
}

/**
 * How `terminal-v2` types a command: the prompt appears as a v1 line does,
 * typing starts `leadMs` after it, a character every `charMs` (about 22 a
 * second, a brisk typist), and the next line waits `afterMs` past the last.
 */
export const TYPING = { leadMs: 400, charMs: 45, afterMs: 350 } as const

/** The type the window's lines and title bar are set in. */
export const TERMINAL_TYPE = {
  sizePx: SIZE_PX,
  lineHeight: LINE_HEIGHT,
  barSizePx: BAR_SIZE_PX,
} as const

const spansOf = (l: Line): ReadonlyArray<Span> =>
  [
    {
      text: l.prompt === "" ? "" : `${l.prompt} `,
      colour: INK.muted,
      part: "prompt" as const,
    },
    { text: l.keyword, colour: CARD_INK.key, part: "keyword" as const },
    { text: l.text, colour: INK.text, part: "text" as const },
    { text: l.comment, colour: INK.muted, part: "comment" as const },
  ].filter((s) => s.text !== "")

/**
 * Why `text`, named `name`, can't be drawn `width` wide at `sizePx` with
 * `reach` more beside it, or null when it can.
 */
function textProblem(
  name: string,
  text: string,
  sizePx: number,
  width: number,
  reach = 0
): string | null {
  const words = wordsProblem(name, text)
  if (words !== null) return words
  if (monoWidth(text, sizePx) + reach > width)
    return reach > 0
      ? `${name} doesn't fit the window while its badge spells itself out`
      : `${name} doesn't fit the window`
  return null
}

const lineText = (l: Line): string =>
  spansOf(l)
    .map((s) => s.text)
    .join("")

/** When a line of `typed` characters, appearing at `atMs`, has its last typed. */
const typedEnd = (typed: number, atMs: number): number =>
  atMs + TYPING.leadMs + typed * TYPING.charMs

/** How many characters `design` types of `l`: its keyword and text, for a line with a prompt under v2. */
const typedOf = (l: Line, design: TerminalDesign): number =>
  design === "terminal-v2" && l.prompt !== ""
    ? [...l.keyword, ...l.text].length
    : 0

/**
 * Why a line of a live log, named `what`, can't be shown, or null: it gives
 * a value, or has a character the monospace lacks (`./cards`' rules), read
 * from its parts as the window shows them, the prompt and a space first.
 */
export const logLineProblem = (
  what: string,
  line: Partial<Pick<Line, "prompt" | "keyword" | "text" | "comment">>
): string | null =>
  wordsProblem(
    what,
    lineText({ prompt: "", keyword: "", text: "", comment: "", ...line })
  )

/** `spans` cut into rows of at most `per` characters, colours kept. */
function wrapped(
  spans: ReadonlyArray<Span>,
  per: number
): ReadonlyArray<ReadonlyArray<Span>> {
  const rows: Array<Array<Span>> = [[]]
  let used = 0
  for (const s of spans) {
    let chars = [...s.text]
    while (chars.length > 0) {
      if (used === per) {
        rows.push([])
        used = 0
      }
      const take = chars.slice(0, per - used)
      rows.at(-1)?.push({ ...s, text: take.join("") })
      used += take.length
      chars = chars.slice(take.length)
    }
  }
  return rows
}

/**
 * A live log's lines as rows, each wrapped line one row per part, in the
 * order of their times (a line listed before an earlier one is shown after
 * it), the badge on a line's first row.
 */
function logRows(
  p: TerminalParams,
  times: ReadonlyArray<number>,
  opens: ReadonlyArray<boolean>,
  per: number
): LogDrawing["rows"] {
  return p.lines
    .map((l, line) => ({ l, line, atMs: times[line] ?? 0 }))
    .sort((a, b) => a.atMs - b.atMs || a.line - b.line)
    .flatMap(({ l, line, atMs }) =>
      wrapped(spansOf(l), per).map((spans, wrap) => ({
        line,
        wrap,
        spans,
        atMs,
        badge: wrap === 0 ? l.badge : undefined,
        opens: wrap === 0 && (opens[line] ?? false),
      }))
    )
}

export function drawTerminal(
  p: TerminalParams,
  g: Geometry,
  design: TerminalDesign
): Parsed<TerminalDrawing> {
  if (design !== "terminal-v3" && p.lines.length > MOST_LINES)
    return {
      ok: false,
      problems: [
        `${design} holds at most ${MOST_LINES} lines: draw a log in terminal-v3`,
      ],
    }
  const heading = cardHeading(p, g)
  if (!heading.ok) return heading
  const stamp = drawStamp(p.stamp, g)
  if (!stamp.ok) return stamp
  const window: Panel = {
    ...cardSpace(g).panel,
    box: cardBody(g),
    fill: CARD_INK.window,
    radiusPx: 16,
  }
  const box = window.box
  const times = itemTimes(p.lines.map((l) => l.atMs))
  const opens = badgesOpening(
    p.lines.map((l) => l.badge),
    times,
    p.badgesSeen
  )
  const textX = box.x + PAD_X + BADGE_COLUMN
  const width = box.x + box.width - PAD_X - textX
  const log = design === "terminal-v3"
  const problems = p.lines.flatMap((l, i) => {
    if (log) {
      const words = wordsProblem(`line ${i + 1}`, lineText(l))
      return words === null ? [] : [words]
    }
    const reach =
      opens[i] === true && l.badge !== undefined
        ? openWidth(l.badge, BADGE_PX)
        : 0
    const why = textProblem(`line ${i + 1}`, lineText(l), SIZE_PX, width, reach)
    return why === null ? [] : [why]
  })
  p.lines.forEach((l, i) => {
    const typed = typedOf(l, design)
    const at = times[i] ?? 0
    if (typed === 0) return
    const free = typedEnd(typed, at) + TYPING.afterMs
    times.forEach((other, j) => {
      if (j !== i && other >= at && other < free)
        problems.push(
          `line ${j + 1} appears while line ${i + 1} is still typing: give it an atMs of ${free} or later`
        )
    })
  })
  const barText = p.bar === "" ? null : p.bar
  const barX = box.x + PAD_X + 3 * DOT_STEP
  if (barText !== null) {
    const why = textProblem(
      "the title bar",
      barText,
      BAR_SIZE_PX,
      box.x + box.width - PAD_X - barX
    )
    if (why !== null) problems.push(why)
  }
  const pitch = SIZE_PX * LINE_HEIGHT + ROW_GAP
  const areaY = box.y + BAR_PX
  const areaHeight = box.height - BAR_PX
  const linesHeight = p.lines.length * pitch - ROW_GAP
  if (!log && linesHeight > areaHeight - 2 * PAD_Y)
    problems.push(`${p.lines.length} lines don't fit the window`)
  // v3 sets its lines flush left across the window, wrapped, and scrolls.
  const logPitch = LOG_SIZE_PX * LINE_HEIGHT
  // A badge column when any line has a badge, and room for the widest one
  // that spells itself out, so a row moved aside for it never leaves the window.
  const badged = p.lines.some((l) => l.badge !== undefined)
  const logX = box.x + PAD_X + (badged ? BADGE_COLUMN : 0)
  const reach = Math.max(
    0,
    ...p.lines.map((l, i) =>
      opens[i] === true && l.badge !== undefined
        ? openWidth(l.badge, BADGE_PX)
        : 0
    )
  )
  const per = Math.floor(
    (box.x + box.width - PAD_X - reach - logX) / monoWidth("m", LOG_SIZE_PX)
  )
  const logDrawing: LogDrawing | undefined = log
    ? {
        x: logX,
        top: areaY + PAD_Y,
        pitch: logPitch,
        holds: Math.floor((areaHeight - 2 * PAD_Y) / logPitch),
        rows: logRows(p, times, opens, per),
      }
    : undefined
  if (logDrawing !== undefined) {
    // Rows that appear at one time and outrun the window: the first never show.
    const at = new Map<number, Array<number>>()
    for (const r of logDrawing.rows)
      at.set(r.atMs, [...(at.get(r.atMs) ?? []), r.line])
    for (const lines of at.values())
      if (lines.length > logDrawing.holds)
        problems.push(
          `lines ${String((lines[0] ?? 0) + 1)} to ${String((lines.at(-1) ?? 0) + 1)} appear at once in ${String(lines.length)} rows, more than the window's ${String(logDrawing.holds)}: give them times apart`
        )
    // A badge that spells itself out stays in view until it has: the
    // renderer counts its state as explained once its reveal ends (BS1).
    logDrawing.rows.forEach((r, k) => {
      if (!r.opens || r.badge === undefined) return
      const off = logDrawing.rows[k + logDrawing.holds]?.atMs
      if (off !== undefined && off < r.atMs + REVEAL.totalMs)
        problems.push(
          `line ${String(r.line + 1)}'s badge scrolls away before it has spelled itself out: give the lines after it ${String(r.atMs + REVEAL.totalMs - off)} ms more`
        )
    })
  }
  if (problems.length > 0) return { ok: false, problems }
  const top = areaY + (areaHeight - linesHeight) / 2
  const flat = (b: Box, radiusPx = 0): Panel => ({
    box: b,
    fill: window.edge,
    edge: window.edge,
    edgePx: 0,
    radiusPx,
  })
  return {
    ok: true,
    value: {
      stamp: stamp.value,
      card: {
        ...heading.value,
        panels: [
          window,
          flat({ x: box.x, y: areaY - 2, width: box.width, height: 2 }),
          ...[0, 1, 2].map((i) =>
            flat(
              {
                x: box.x + PAD_X + i * DOT_STEP,
                y: box.y + (BAR_PX - DOT_PX) / 2,
                width: DOT_PX,
                height: DOT_PX,
              },
              DOT_PX / 2
            )
          ),
        ],
      },
      bar:
        barText === null
          ? null
          : {
              x: barX,
              y: box.y + (BAR_PX - BAR_SIZE_PX * LINE_HEIGHT) / 2,
              text: barText,
            },
      log: logDrawing,
      lines: (log ? [] : p.lines).map((l, i) => ({
        x: textX,
        y: top + i * pitch,
        spans: spansOf(l),
        typed: typedOf(l, design),
        badge: l.badge,
        atMs: times[i] ?? 0,
        opens: opens[i] ?? false,
      })),
    },
  }
}

/** `spans` with only the first `shown` characters of its keyword and text. */
function typedSpans(
  l: LineDrawing,
  shown: number,
  done: boolean
): ReadonlyArray<Span> {
  let left = shown
  return l.spans.flatMap((s) => {
    if (s.part === "prompt") return [s]
    if (s.part === "comment") return done ? [s] : []
    const chars = [...s.text]
    const take = Math.min(chars.length, left)
    left -= take
    return take === 0 ? [] : [{ ...s, text: chars.slice(0, take).join("") }]
  })
}

/** The window `t` ms into its scene: the lines that have appeared so far. */
export function terminalAt(d: TerminalDrawing, t: number): TerminalFrame {
  if (d.log !== undefined) return logAt(d, d.log, t)
  const { lines, log: _, ...still } = d
  const rows = lines.flatMap((l, line) => {
    const atMs = l.atMs
    if (t < atMs) return []
    const { opacity, risePx } = appearing(t, atMs)
    const y = l.y + risePx
    const badge =
      l.badge === undefined
        ? null
        : badgeAt(
            l.badge,
            l.x - BADGE_COLUMN,
            y + (SIZE_PX * LINE_HEIGHT - BADGE_PX) / 2,
            BADGE_PX,
            opacity,
            l.opens ? openness(t - atMs) : 0
          )
    const x = l.x + (badge === null ? 0 : openReach(badge))
    if (l.typed === 0)
      return [
        {
          line,
          x,
          y,
          spans: l.spans,
          opacity,
          badge,
          cursor: null,
          wrap: undefined,
          sizePx: undefined,
        },
      ]
    const shown = Math.max(
      0,
      Math.min(
        l.typed,
        Math.floor((t - atMs - TYPING.leadMs) / TYPING.charMs) + 1
      )
    )
    const done = t >= typedEnd(l.typed, atMs)
    const spans = typedSpans(l, shown, done)
    const width = monoWidth(spans.map((s) => s.text).join(""), SIZE_PX)
    return [
      {
        line,
        x,
        y,
        spans,
        opacity,
        badge,
        cursor: done
          ? null
          : {
              x: x + width,
              y: y + (SIZE_PX * LINE_HEIGHT - SIZE_PX * 1.15) / 2,
              width: SIZE_PX * 0.6,
              height: SIZE_PX * 1.15,
            },
        wrap: undefined,
        sizePx: undefined,
      },
    ]
  })
  return { ...still, rows }
}

/**
 * The live log `t` ms into its scene: every row whose line has appeared,
 * the newest `holds` of them, from the window's top; each line fades in as
 * a card's item does, without rising, since the rows above it scroll.
 */
function logAt(d: TerminalDrawing, log: LogDrawing, t: number): TerminalFrame {
  const { lines: _, log: __, ...still } = d
  const shown = log.rows.filter((r) => t >= r.atMs).slice(-log.holds)
  return {
    ...still,
    rows: shown.map((r, i) => {
      const y = log.top + i * log.pitch
      const { opacity } = appearing(t, r.atMs)
      const badge =
        r.badge === undefined
          ? null
          : badgeAt(
              r.badge,
              log.x - BADGE_COLUMN,
              y + (log.pitch - BADGE_PX) / 2,
              BADGE_PX,
              opacity,
              r.opens ? openness(t - r.atMs) : 0
            )
      return {
        line: r.line,
        x: log.x + (badge === null ? 0 : openReach(badge)),
        y,
        spans: r.spans,
        opacity,
        badge,
        cursor: null,
        wrap: r.wrap,
        sizePx: LOG_SIZE_PX,
      }
    }),
  }
}

/** The boxes the card covers: its heading, its window and its stamp. */
export const terminalBoxes = (f: TerminalFrame): ReadonlyArray<Box> => [
  ...textBoxes(f.card),
  f.stamp.box,
]
