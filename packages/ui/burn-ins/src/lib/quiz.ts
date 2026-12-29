/**
 * The quiz card (QF4, #4473), design `quiz-v1`: a question with lettered
 * choices, the family Quickfire's cards are the first case of. The question
 * is the card's title; in the body its code, when it has some, in the cards'
 * monospace window, and its choices beside it (under it in the 9:16 frame).
 *
 * It is drawn in one of two states, by whether it names `right`:
 *
 * - **asking**, with no `right`: the choices come in one at a time, and
 *   nothing on the card says which is right or which was picked;
 * - **answered**: every choice is there from the start, and then the right
 *   one is marked, the picked one too if there was a pick, and each choice's
 *   `note` comes in under it, the right one's first. The others step back.
 *   `proof` says at the foot of the choices what settled it.
 *
 * A mark is said in words, never by colour alone. A wrong pick is marked as
 * the pick and nothing more: the card keeps no score.
 *
 * **The values rule** (`./cards`) holds for no text here: a question about a
 * language gives names values (`let x=1`), and it is written for the card,
 * never read from a machine's settings. A character of code the monospace
 * lacks is still refused.
 *
 * QZ1 (promise): a card within the schema's bounds, whose code is drawable
 * in the monospace, is never refused for fitting.
 *
 * Family: any text at any width up to the bounds (`./quiz-bounds`); two to six
 * choices; with and without code, notes, a pick and a proof; asking and
 * answered; both frames, and both layouts a full card is drawn in.
 *
 * Proof: `__tests__/quiz.test.ts` draws every combination at the bounds with
 * the widest letter there is, with and without spaces: a test for each count
 * of choices, so each has VP1's minute on a slow CI runner.
 *
 * Tolerance: the stamp's own refusal (`drawStamp`), which the cut list's
 * sources decide, not the card.
 */

import { z } from "zod"

import {
  appearing,
  CARD_INK,
  cardBody,
  CardHeadSchema,
  drawStamp,
  ITEM,
  movedBlock,
  type Command,
  type CommandType,
  type StampLine,
} from "./cards"
import type { Box, Geometry } from "./geometry"
import { INK, kicker, textBoxes, type Panel, type TextFrame } from "./journal"
import { missingChar, monoWidth } from "./mono"
import type { Parsed } from "./parsed"
import { QUIZ_MOST } from "./quiz-bounds"
import {
  barlow,
  setText,
  widthOf,
  type At,
  type TextBlock,
  type TextStyle,
} from "./text"

export const QUIZ_DESIGNS = ["quiz-v1"] as const

const LetterSchema = z.string().regex(/^[A-F]$/, "a letter, A to F")

const drawable = (code: string): string | null =>
  missingChar(code.replaceAll("\n", ""))

export const QuizParamsSchema = z
  .strictObject({
    ...CardHeadSchema.shape,
    kicker: z.string().max(QUIZ_MOST.kicker).default(""),
    /** The question. */
    title: z.string().trim().min(1).max(QUIZ_MOST.title),
    /** The lines it asks about, joined by \n. */
    code: z
      .string()
      .min(1)
      .refine((code) => {
        const lines = code.split("\n")
        return (
          lines.length <= QUIZ_MOST.codeLines &&
          lines.every((line) => line.length <= QUIZ_MOST.codeColumns)
        )
      }, `code is at most ${QUIZ_MOST.codeLines} lines of ${QUIZ_MOST.codeColumns} characters`)
      .optional(),
    choices: z
      .array(
        z.strictObject({
          id: LetterSchema,
          text: z.string().trim().min(1).max(QUIZ_MOST.choice),
          /** Why it is right or wrong, in a few words; drawn once answered. */
          note: z.string().trim().max(QUIZ_MOST.note).default(""),
        })
      )
      .min(2)
      .max(QUIZ_MOST.choices),
    /** The right choice: the card is answered. */
    right: LetterSchema.optional(),
    /** The choice picked, drawn once answered. */
    picked: LetterSchema.optional(),
    /** What settled it. */
    proof: z.string().trim().max(QUIZ_MOST.proof).default(""),
  })
  .superRefine((p, ctx) => {
    const ids = p.choices.map((c) => c.id)
    const say = (path: string, message: string): void => {
      ctx.addIssue({ code: "custom", path: [path], message })
    }
    if (ids.some((id, i) => id !== "ABCDEF"[i]))
      say("choices", "they are lettered from A, in order")
    for (const key of ["right", "picked"] as const) {
      const id = p[key]
      if (id !== undefined && !ids.includes(id))
        say(key, `there is no choice ${id}`)
    }
    if (
      p.right === undefined &&
      (p.picked !== undefined ||
        p.proof !== "" ||
        p.choices.some((c) => c.note !== ""))
    )
      say("right", "a pick, a note or a proof is shown only with the answer")
  })

export type QuizParams = z.infer<typeof QuizParamsSchema>

/** What a marked choice says beside it. */
export const QUIZ_MARKS = {
  right: "The answer",
  picked: "Picked",
  both: "Picked, the answer",
} as const

/** In the frame's pixels; both frames' shorter side is 1080 (`./geometry`). */
const TITLE_SIZES = [54, 48, 44, 40, 36, 32, 28, 24, 20, 16] as const
const TITLE_DY = 64
const CODE_SIZES = [34, 30, 27, 24, 21, 18] as const
const CODE_LEADING = 1.3
const CODE_PAD = 20
const CHOICE_SIZES = [38, 34, 31, 28, 25, 22, 20, 18, 16, 14, 12] as const
const LEADING = 1.2
/** A note's, a mark's and the proof's size, as a share of their choice's. */
const NOTE_SHARE = 0.76
/** The letter's column, and the mark's, in the choice's own size. */
const LETTER_EM = 1.3
const MARK_EM = 6.2
/** Between two choices, and within one, in the choice's own size. */
const GAP_EM = 0.42
const PAD_EM = 0.22
const COLUMN_GAP = 36
const EDGE_PX = 2

type ChoiceDrawing = {
  readonly panel: Panel
  /** Its letter and text as asked. */
  readonly asked: ReadonlyArray<TextBlock>
  /** The same once another is the answer. */
  readonly after: ReadonlyArray<TextBlock>
  readonly mark: TextBlock | null
  readonly note: TextBlock | null
  /** When it comes in, and when its mark and note do (never, while asking). */
  readonly atMs: number
  readonly saidMs: number
}

/** The code's window and lines. */
type CodeDrawing = {
  readonly window: Panel
  readonly type: CommandType
  readonly lines: ReadonlyArray<Command>
}

/** The card drawn once, for `quizAt` to time. */
export type QuizDrawing = {
  readonly heading: TextFrame
  readonly stamp: StampLine
  readonly code: CodeDrawing | null
  readonly choices: ReadonlyArray<ChoiceDrawing>
  readonly proof: TextBlock | null
  readonly proofMs: number
}

type QuizChoice = {
  readonly choice: number
  readonly opacity: number
  readonly panel: Panel
  readonly blocks: ReadonlyArray<TextBlock>
  /** Its mark and note, with an opacity of their own. */
  readonly said: {
    readonly opacity: number
    readonly blocks: ReadonlyArray<TextBlock>
  }
}

export type QuizFrame = {
  readonly heading: TextFrame
  readonly stamp: StampLine
  readonly code: CodeDrawing | null
  readonly choices: ReadonlyArray<QuizChoice>
  readonly proof: { readonly opacity: number; readonly block: TextBlock } | null
}

/** `text` with each word wider than `width` cut into pieces that fit, so no word refuses a row. */
const broken = (text: string, style: TextStyle, width: number): string =>
  text
    .split(/\s+/)
    .flatMap((word) => {
      const pieces: Array<string> = []
      let piece = ""
      for (const letter of word) {
        if (piece !== "" && widthOf(piece + letter, style) > width) {
          pieces.push(piece)
          piece = ""
        }
        piece += letter
      }
      return [...pieces, piece]
    })
    .join(" ")

/** `text` in as many rows as it takes. */
const set = (text: string, style: TextStyle, at: At): TextBlock | null =>
  setText(broken(text, style, at.width), style, at, Number.MAX_SAFE_INTEGER)

/** The kicker and the question, at the largest size its room holds. */
function drawHeading(p: QuizParams, g: Geometry): TextFrame | null {
  const { header } = g.regions
  const top = kicker(p.kicker, g)
  if (top === null) return null
  for (const size of TITLE_SIZES) {
    const title = set(p.title, barlow(800, size, INK.text), {
      x: header.x,
      y: header.y + TITLE_DY,
      width: header.width,
    })
    if (title !== null && title.box.height <= header.height - TITLE_DY)
      return {
        panels: [],
        blocks: [top, title].filter((b) => b.rows.length > 0),
      }
  }
  return null
}

/** The code in a window from the top left of `room`, at `sizePx`; null when it runs past it. */
function codeAt(code: string, room: Box, sizePx: number): CodeDrawing | null {
  const lines = code.split("\n")
  // As wide as its longest line, so a short program leaves room beside it.
  const longest = Math.max(...lines.map((line) => line.length))
  const lineHeightPx = sizePx * CODE_LEADING
  const width = monoWidth("x".repeat(longest), sizePx) + 2 * CODE_PAD
  const height = lines.length * lineHeightPx + 2 * CODE_PAD
  if (width > room.width || height > room.height) return null
  return {
    window: {
      box: { x: room.x, y: room.y, width, height },
      fill: CARD_INK.window,
      edge: INK.edge,
      edgePx: EDGE_PX,
      radiusPx: 16,
    },
    type: { sizePx, lineHeightPx, colour: CARD_INK.key },
    lines: lines.map((text, i) => ({
      x: room.x + CODE_PAD,
      y: room.y + CODE_PAD + i * lineHeightPx,
      text,
    })),
  }
}

/** The choices and the proof down `room`, at `size`; null when they run past it. */
function choicesAt(
  p: QuizParams,
  room: Box,
  size: number
): Pick<QuizDrawing, "choices" | "proof" | "proofMs"> | null {
  const answered = p.right !== undefined
  const pad = size * PAD_EM
  const letterWidth = size * LETTER_EM
  const markWidth = answered ? size * MARK_EM : 0
  const x = room.x + 2 * pad
  const textAt = (y: number): At => ({
    x: x + letterWidth,
    y,
    width: room.width - 4 * pad - letterWidth - markWidth,
  })
  const ink = (colour: string): TextStyle => barlow(600, size, colour, LEADING)
  const small = (weight: 600 | 800, colour: string): TextStyle =>
    barlow(weight, size * NOTE_SHARE, colour, LEADING)
  const { leadMs, gapMs } = ITEM
  // Once answered: the right one, then the others in order, then the proof.
  let others = 0
  let y = room.y
  const choices: Array<ChoiceDrawing> = []
  for (const [i, c] of p.choices.entries()) {
    const right = c.id === p.right
    const picked = c.id === p.picked
    if (answered && !right) others += 1
    const row = (colour: string): ReadonlyArray<TextBlock> | null => {
      const letter = set(
        c.id,
        { ...ink(colour), weight: 800 },
        {
          x,
          y: y + pad,
          width: letterWidth,
        }
      )
      const text = set(c.text, ink(colour), textAt(y + pad))
      return letter === null || text === null ? null : [letter, text]
    }
    const asked = row(INK.text)
    const after = row(right || !answered ? INK.text : INK.muted)
    const text = asked?.[1]
    if (asked === null || after === null || text === undefined) return null
    const under = text.box.y + text.box.height
    const note =
      c.note === ""
        ? null
        : set(
            c.note,
            small(600, right ? CARD_INK.does : INK.muted),
            textAt(under)
          )
    if (c.note !== "" && note === null) return null
    const says =
      right && picked
        ? QUIZ_MARKS.both
        : right
          ? QUIZ_MARKS.right
          : picked
            ? QUIZ_MARKS.picked
            : null
    const markStyle = small(800, right ? CARD_INK.does : INK.accent)
    // Against the choice's right edge, as wide as its words, wrapped when they
    // are wider than the column.
    const markSpan =
      says === null
        ? 0
        : Math.min(markWidth, Math.ceil(widthOf(says, markStyle)) + 1)
    const mark =
      says === null
        ? null
        : set(says, markStyle, {
            x: room.x + room.width - 2 * pad - markSpan,
            y: y + pad,
            width: markSpan,
          })
    if (says !== null && mark === null) return null
    const bottom = Math.max(
      note === null ? under : note.box.y + note.box.height,
      mark === null ? 0 : mark.box.y + mark.box.height
    )
    choices.push({
      panel: {
        box: { x: room.x, y, width: room.width, height: bottom + pad - y },
        fill: INK.panel,
        edge: right ? CARD_INK.does : INK.edge,
        edgePx: EDGE_PX,
        radiusPx: 10,
      },
      asked,
      after,
      mark,
      note,
      atMs: answered ? 0 : leadMs + i * gapMs,
      saidMs: !answered
        ? Number.POSITIVE_INFINITY
        : right
          ? leadMs
          : leadMs + others * gapMs,
    })
    y = bottom + pad + size * GAP_EM
  }
  const proof =
    p.proof === ""
      ? null
      : set(p.proof, small(600, INK.muted), {
          x,
          y,
          width: room.width - 4 * pad,
        })
  if (p.proof !== "" && proof === null) return null
  const end =
    proof === null ? y - size * GAP_EM : proof.box.y + proof.box.height
  if (end > room.y + room.height) return null
  return { choices, proof, proofMs: leadMs + p.choices.length * gapMs }
}

/** The choices at the largest size `room` holds, and that size. */
function drawChoices(
  p: QuizParams,
  room: Box
):
  | (Pick<QuizDrawing, "choices" | "proof" | "proofMs"> & {
      readonly size: number
    })
  | null {
  for (const size of CHOICE_SIZES) {
    const drawn = choicesAt(p, room, size)
    if (drawn !== null) return { ...drawn, size }
  }
  return null
}

/** What `code` leaves of `body`: beside it when `wide`, else under it. */
function besideOf(body: Box, wide: boolean, code: CodeDrawing | null): Box {
  if (code === null) return body
  const { width, height } = code.window.box
  const dx = wide ? width + COLUMN_GAP : 0
  const dy = wide ? 0 : height + COLUMN_GAP
  return {
    x: body.x + dx,
    y: body.y + dy,
    width: body.width - dx,
    height: body.height - dy,
  }
}

export function drawQuiz(p: QuizParams, g: Geometry): Parsed<QuizDrawing> {
  const stamp = drawStamp(p.stamp, g)
  if (!stamp.ok) return stamp
  const missing = p.code === undefined ? null : drawable(p.code)
  if (missing !== null)
    return {
      ok: false,
      problems: [`the code has "${missing}", which the card's type can't draw`],
    }
  const heading = drawHeading(p, g)
  if (heading === null)
    return { ok: false, problems: ["the question doesn't fit"] }
  const whole = cardBody(g)
  // Room for the last choice's rise.
  const body = { ...whole, height: whole.height - ITEM.risePx }
  const wide = body.width > body.height * 2
  const above = { ...body, height: Math.floor(body.height * 0.45) }
  const codes: ReadonlyArray<CodeDrawing | null> =
    p.code === undefined
      ? [null]
      : CODE_SIZES.flatMap(
          (size) => codeAt(p.code ?? "", wide ? body : above, size) ?? []
        )
  if (codes.length === 0)
    return { ok: false, problems: ["the code doesn't fit"] }
  // Of the code's sizes, the one that leaves the smaller of the two types
  // largest; the larger code on a tie.
  let best: { readonly least: number; readonly value: QuizDrawing } | null =
    null
  for (const code of codes) {
    const drawn = drawChoices(p, besideOf(body, wide, code))
    if (drawn === null) continue
    const { size, ...choices } = drawn
    const least = Math.min(size, code?.type.sizePx ?? size)
    if (best === null || least > best.least)
      best = { least, value: { heading, stamp: stamp.value, code, ...choices } }
  }
  return best === null
    ? { ok: false, problems: ["the choices don't fit"] }
    : { ok: true, value: best.value }
}

const movedPanel = (p: Panel, dy: number): Panel => ({
  ...p,
  box: { ...p.box, y: p.box.y + dy },
})

/** The card `t` ms into its scene. */
export function quizAt(d: QuizDrawing, t: number): QuizFrame {
  const answeredAt = Math.min(...d.choices.map((c) => c.saidMs))
  const choices = d.choices.flatMap((c, choice): Array<QuizChoice> => {
    if (t < c.atMs) return []
    // An answered card's choices were on screen before it: they don't rise.
    const { opacity, risePx } =
      c.atMs === 0 ? { opacity: 1, risePx: 0 } : appearing(t, c.atMs)
    const said = [c.mark, c.note].filter((b) => b !== null)
    const shown = t >= c.saidMs
    return [
      {
        choice,
        opacity,
        panel: movedPanel(
          t >= answeredAt ? c.panel : { ...c.panel, edge: INK.edge },
          risePx
        ),
        blocks: (t >= answeredAt ? c.after : c.asked).map((b) =>
          movedBlock(b, 0, risePx)
        ),
        said: {
          opacity: shown ? appearing(t, c.saidMs).opacity : 0,
          blocks: shown ? said : [],
        },
      },
    ]
  })
  return {
    heading: d.heading,
    stamp: d.stamp,
    code: d.code,
    choices,
    proof:
      d.proof === null || t < d.proofMs
        ? null
        : { opacity: appearing(t, d.proofMs).opacity, block: d.proof },
  }
}

/** The boxes the card covers: its heading, code, choices, proof and stamp. */
export const quizBoxes = (f: QuizFrame): ReadonlyArray<Box> => [
  ...textBoxes(f.heading),
  ...(f.code === null ? [] : [f.code.window.box]),
  ...f.choices.map((c) => c.panel.box),
  ...(f.proof === null ? [] : [f.proof.block.box]),
  f.stamp.box,
]
