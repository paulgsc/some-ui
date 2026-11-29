/**
 * What the interview essay's captioned frame holds (EF2), the essay-fit
 * family's second case beside the Rust Rounds essay's (`./essay-fit`, EF1):
 * each scene's card, laid out as the stage lays it out (`apps/www`'s
 * `web-surface/call/interview-essay-stage.tsx`), measured in CSS px at the
 * 1920×1080 frame the recorder draws, with `./frame-text`'s allowance that
 * errs toward too long (`./essay-card`).
 *
 * Every scene with words of its own is set at the largest of a few sizes it
 * fits at (`scale`, from 1 down to `INTERVIEW_SCALE_FLOOR`), and then:
 *
 * - a transcript (the opening, an answer, a read) and a card's script are
 *   what the owner said or read, which nothing bounds and nobody can
 *   shorten: past the floor, and only there, they are clamped to the lines
 *   that fit (`clamp`),
 *   ending on the browser's ellipsis, while the captions carry every word
 *   said (C1653);
 * - anything else that runs past the frame at the floor is a problem, naming
 *   the scene and what to shorten, which the essay's `finish` refuses before
 *   the essay is put rather than an hour into a recording on home.
 *
 * EF2 (promise): an interview essay its `finish` accepts has no opening,
 * open, question, answer, faults, model, beside, card, reading, heard or
 * next scene the stage's frame overflows.
 *
 * Family: every text on those scenes at any length and wrap: the week's
 * (the company and role, a prompt, its two to five guidelines, a situation,
 * a script of any lines), the routine's (a silence's guess, judged quotes, a
 * model answer, the marks' notes, what to change, next week's topics), the
 * owner's (a transcript of any length) and code's (up to
 * `INTERVIEW_FAULTS_MOST` measured and judged faults); each scene at every
 * size from 1 to the floor; and the host that records it, whose sans face
 * the frame draws in (`./frame-text`'s `SANS`): a cloud session's Inter, and
 * home's render image's WenQuanYi Zen Hei.
 *
 * Proof: `apps/www/tests/ui-fit/interview-essay-fit.spec.ts` draws the
 * sample, the sample with every text grown to the most this accepts and
 * every transcript and script far past it, on the real stage, and fails
 * where this says a scene is shorter than drawn or an accepted scene
 * overflows. CI runs it in the Playwright image home's render image is built
 * from (`pr.yml`), as EF1's. `__tests__/interview-essay-fit.test.ts` holds
 * the sizes, the clamp, what is refused, how code spans are measured, and
 * that a company and role at the Monday routine's bounds fit;
 * `@some-ui/interview-week`'s tests hold that every situation code writes
 * fits its card, and that both finishes refuse what this does.
 *
 * Tolerance: EF1's. The intro, brand and chapter slides are code's fixed
 * words, and the weeks chart's rows are code's, at most
 * `INTERVIEW_ROWS_MOST`; they stay outside the Family, and the recorder's
 * `data-overflow` refusal stays the guard there, so no video is cut off.
 */

import { assertNever } from "@some-ui/core-utils"

import { CARD, inline, lines, list, TAG, tight } from "./essay-card"
import { lineOf, linesOf, px, stack } from "./frame-text"
import type { Part, Run } from "./frame-text"
import type {
  InterviewEssay,
  InterviewFault,
  InterviewQuestion,
} from "./interview-essay"
import { interviewEssayScenes } from "./interview-essay"
import { silenceSaid } from "./verdict"

/**
 * The words the stage sets beside the essay's own that this model measures,
 * or the widest of them it allows for (the stage's are held to these in
 * `apps/www`'s `call/view.test.ts`). The label is an allowance only: the
 * model takes a field's label as one line, which that test holds.
 */
export const INTERVIEW_STAGE_WORDS = {
  /** The widest heading a scene's title can be: "You said", "Not read", a week. */
  heading: "Said, but it couldn't be made out",
  /** The widest label over a field: "The script", "Comes back to". */
  label: "Judged against the guidelines",
  /** The widest a beside row's mark reads: "Covered", "Missing". */
  mark: "No answer",
  invented: "Invented for the week",
  model: "One way to answer it, made apart from yours",
  noFaults: "Nothing counted or judged stood out",
} as const

/** The guideline column's share of the beside table (`table-fixed`). */
export const INTERVIEW_GUIDELINE_COLUMN = 0.55

/**
 * The smallest a scene's words are set at, as a share of their size, so a
 * long one still reads at 1080p (a policy limit, C1653); the sizes between
 * it and 1 step by `SCALE_STEP`.
 */
export const INTERVIEW_SCALE_FLOOR = 0.65
const SCALE_STEP = 0.05

/** What a scene's content holds under its tag. */
const BODY = CARD.height - TAG.h - 0.6 * px(TAG.em)

/**
 * A scene at `scale`: the height of all of it but its clampable text
 * (`rest`), and that text's lines and line height, when it has one.
 */
type Layout = {
  readonly rest: number
  readonly text?: { readonly lines: number; readonly line: number }
}

/** A scene this models: its id, its content's height in px, its size, and the lines its text is clamped to. */
export type InterviewFitScene = {
  readonly id: string
  readonly h: number
  readonly scale: number
  /** The lines its transcript or script shows, when they are fewer than it has. */
  readonly clamp: number | null
}

/**
 * Text as the stage prints it: one run, backticks and all. Only a mark's
 * note is drawn with its code spans (`Inline`), and measured with them
 * (`inline`).
 */
const plain = (
  text: string,
  em: number,
  face: "prose" | "bold" = "prose"
): ReadonlyArray<Run> => [{ text, face, em }]

/** Text set at `em` in `width`, as a part. */
const prose = (
  text: string,
  em: number,
  width: number = CARD.width,
  face: "prose" | "bold" = "prose"
): Part => ({ h: lines(plain(text, em, face), width, em), em })

/** A heading, `Title`: bold, `leading-tight`. */
const heading = (text: string, s: number): Part => ({
  h: tight(plain(text, 1.4 * s, "bold"), CARD.width, 1.4 * s),
  em: 1.4 * s,
})

/** A `Field`: its label, a line of capitals, over `body`. */
const field = (body: number, s: number): Part => ({
  h: lineOf(0.7 * s) + px(0.2 * 0.7 * s) + body,
  em: s,
})

/** The lines `text` takes as `whitespace-pre-line` sets it: each of its lines wrapped on its own. */
const preLines = (text: string, em: number, width: number): number =>
  text
    .split("\n")
    .reduce((sum, line) => sum + linesOf(plain(line, em), width), 0)

/** A layout of `parts` stacked, the last a text of `textLines` lines at `em` left to clamp. */
function withText(
  parts: ReadonlyArray<Part>,
  textLines: number,
  em: number
): Layout {
  return {
    // The text's own margin is nothing: it is last.
    rest: stack([...parts, { h: 0, em: 0 }]),
    text: { lines: textLines, line: lineOf(em) },
  }
}

/** A take's transcript, or a silence's words, under its heading (`Played`). */
function played(
  answer:
    | { readonly kind: "take"; readonly transcript: string }
    | Parameters<typeof silenceSaid>[0],
  s: number
): Layout {
  const title = heading(INTERVIEW_STAGE_WORDS.heading, s)
  const em = 0.95 * s
  if (answer.kind === "take")
    return withText(
      [title],
      linesOf(plain(answer.transcript, em), CARD.width),
      em
    )
  return { rest: stack([title, prose(silenceSaid(answer), em)]) }
}

/** A take's faults, the counted apart from the judged (`Faults`). */
function faults(of: ReadonlyArray<InterviewFault>, s: number): Part {
  if (of.length === 0) return prose(INTERVIEW_STAGE_WORDS.noFaults, 0.9 * s)
  const em = 0.85 * s
  const groups = [
    of.filter((f) => f.by === "measured"),
    of.filter((f) => f.by === "judged"),
  ].filter((group) => group.length > 0)
  const parts = groups.map((group) =>
    field(
      group.reduce((sum, fault, i) => {
        const said: ReadonlyArray<Run> = [
          ...plain(`${fault.what}:`, em, "bold"),
          ...plain(fault.shows, em),
        ]
        const quote =
          fault.by === "judged" && fault.quote !== undefined
            ? lines(plain(`“${fault.quote}”`, em * 0.85), CARD.width, em * 0.85)
            : 0
        return (
          sum + lines(said, CARD.width, em) + quote + (i > 0 ? px(0.3 * em) : 0)
        )
      }, 0),
      s
    )
  )
  return { h: stack(parts), em: s }
}

/** The beside table: each guideline, and the answer's mark and note on it. */
function beside(
  question: {
    readonly guidelines: ReadonlyArray<string>
    readonly answer: InterviewQuestion["answer"]
  },
  s: number
): Part {
  const em = 0.8 * s
  const guidelineWidth = CARD.width * INTERVIEW_GUIDELINE_COLUMN - px(em)
  const yoursWidth = CARD.width * (1 - INTERVIEW_GUIDELINE_COLUMN)
  const { answer } = question
  const h = question.guidelines.reduce(
    (sum, line, i) => {
      const note = answer.kind === "take" ? answer.marks[i]?.note : undefined
      const yours =
        lines(plain(INTERVIEW_STAGE_WORDS.mark, em, "bold"), yoursWidth, em) +
        (note === undefined
          ? 0
          : lines(inline(note, em * 0.9), yoursWidth, em * 0.9))
      const guideline = lines(plain(line, em), guidelineWidth, em)
      return sum + 1 + 2 * px(0.3 * em) + Math.max(guideline, yours)
    },
    lineOf(0.85 * em)
  )
  return { h, em }
}

/** The open scene: the invented company, and the role. */
const openAt = (
  week: Pick<InterviewEssay, "company" | "role">,
  s: number
): Layout => ({
  rest: stack([
    prose(INTERVIEW_STAGE_WORDS.invented, 0.7 * s),
    heading(week.company.name, s),
    prose(week.company.about, 0.8 * s),
    field(
      lines(plain(week.role.title, 0.95 * s, "bold"), CARD.width, 0.95 * s) +
        prose(week.role.about, 0.8 * s).h,
      s
    ),
  ]),
})

/** The question scene: the prompt, over the guidelines a good answer covers. */
const questionAt = (
  question: {
    readonly prompt: string
    readonly guidelines: ReadonlyArray<string>
  },
  s: number
): Layout => ({
  rest: stack([
    heading(question.prompt, s),
    field(
      list(
        question.guidelines.map((line) => plain(line, 0.85 * s)),
        0.85 * s,
        0.2
      ).h,
      s
    ),
  ]),
})

type Scene = ReturnType<typeof interviewEssayScenes>[number]

/** The layout of `scene` at `scale`, and what to shorten when it runs past; null for a scene this doesn't model. */
function layoutOf(
  essay: InterviewEssay,
  scene: Scene
): { readonly at: (s: number) => Layout; readonly shorten: string } | null {
  const question = essay.questions.find((q) => q.id === scene.question)
  const read = essay.reads.find((r) => r.id === scene.read)
  const weeks =
    "the week's words are more than it holds, and only a new week can shorten them"
  switch (scene.section) {
    case "opening": {
      const transcript = scene.said
      return {
        at: (s) => played({ kind: "take", transcript }, s),
        shorten: weeks,
      }
    }
    case "open": {
      return { at: (s) => openAt(essay, s), shorten: weeks }
    }
    case "question": {
      if (question === undefined) return null
      return { at: (s) => questionAt(question, s), shorten: weeks }
    }
    case "answer": {
      if (question === undefined) return null
      return {
        at: (s) => played(question.answer, s),
        shorten: "shorten the guess at why",
      }
    }
    case "faults": {
      if (question?.answer.kind !== "take") return null
      const of = question.answer.faults
      return {
        at: (s) => ({ rest: faults(of, s).h }),
        shorten: "shorten its judged quotes",
      }
    }
    case "model": {
      if (question === undefined) return null
      return {
        at: (s) => ({
          rest: stack([
            prose(INTERVIEW_STAGE_WORDS.model, 0.7 * s),
            prose(question.model.said, 0.9 * s),
          ]),
        }),
        shorten: "shorten the model answer",
      }
    }
    case "beside": {
      if (question === undefined) return null
      return {
        at: (s) => ({ rest: beside(question, s).h }),
        shorten: "shorten its notes",
      }
    }
    case "card": {
      if (read === undefined) return null
      return {
        at: (s) =>
          withText(
            [
              field(prose(read.situation, 0.9 * s).h, s),
              // The script's field: its label, then the script, clamped.
              { h: lineOf(0.7 * s) + px(0.2 * 0.7 * s), em: 0 },
            ],
            preLines(read.script, 0.85 * s, CARD.width),
            0.85 * s
          ),
        shorten: weeks,
      }
    }
    case "reading": {
      if (read === undefined) return null
      return {
        at: (s) => played(read.answer, s),
        shorten: "shorten the guess at why",
      }
    }
    case "heard": {
      if (read?.answer.kind !== "take") return null
      const { answer } = read
      return {
        at: (s) => ({
          rest: stack([
            faults(answer.faults, s),
            field(prose(answer.change, 0.95 * s, CARD.width, "bold").h, s),
          ]),
        }),
        shorten: "shorten what to change",
      }
    }
    case "next": {
      const { topics } = essay.next
      return {
        at: (s) => ({
          rest: stack([
            heading(INTERVIEW_STAGE_WORDS.heading, s),
            ...(topics.length === 0
              ? []
              : [
                  field(
                    list(
                      topics.map((topic) => plain(topic, 0.9 * s)),
                      0.9 * s,
                      0
                    ).h,
                    s
                  ),
                ]),
          ]),
        }),
        shorten: "shorten next week's topics, or list fewer",
      }
    }
    case "intro":
    case "brand-in":
    case "brand-out":
    case "chapter":
    case "weeks": {
      return null
    }
    default: {
      return assertNever(scene)
    }
  }
}

/** Each size a scene may be set at, largest first. */
const SCALES: ReadonlyArray<number> = Array.from(
  {
    length: Math.round((1 - INTERVIEW_SCALE_FLOOR) / SCALE_STEP) + 1,
  },
  (_, i) => Math.round((1 - i * SCALE_STEP) * 100) / 100
)

const heightOf = (layout: Layout, lines: number): number =>
  layout.rest + (layout.text === undefined ? 0 : lines * layout.text.line)

/**
 * How `scene` is set: the largest size it fits at whole, or at the floor
 * with its text clamped to the lines that fit; and why not, when neither
 * fits.
 */
function fitOf(at: (s: number) => Layout): {
  readonly scale: number
  readonly clamp: number | null
  readonly h: number
} {
  for (const scale of SCALES) {
    const layout = at(scale)
    const all = layout.text?.lines ?? 0
    if (heightOf(layout, all) <= BODY)
      return { scale, clamp: null, h: heightOf(layout, all) }
  }
  const scale = INTERVIEW_SCALE_FLOOR
  const layout = at(scale)
  if (layout.text === undefined) return { scale, clamp: null, h: layout.rest }
  const room = Math.floor((BODY - layout.rest) / layout.text.line)
  const clamp = Math.max(1, Math.min(room, layout.text.lines))
  return { scale, clamp, h: heightOf(layout, clamp) }
}

/**
 * How each scene of `essay` this models is set, and what runs past the
 * frame even so: each such scene, how far, and what to shorten.
 */
export function interviewEssayFit(essay: InterviewEssay): {
  readonly scenes: ReadonlyArray<InterviewFitScene>
  readonly problems: ReadonlyArray<string>
} {
  const scenes: Array<InterviewFitScene> = []
  const problems: Array<string> = []
  for (const scene of interviewEssayScenes(essay)) {
    const layout = layoutOf(essay, scene)
    if (layout === null) continue
    const fit = fitOf(layout.at)
    const h = TAG.h + 0.6 * px(TAG.em) + fit.h
    scenes.push({ id: scene.id, h, scale: fit.scale, clamp: fit.clamp })
    if (fit.h > BODY) {
      const of = scene.question ?? scene.read
      problems.push(
        `${of === undefined ? "" : `${of} `}${scene.section} (${scene.id}) runs about ${Math.ceil(fit.h - BODY)} px past the frame at its smallest: ${layout.shorten}`
      )
    }
  }
  return { scenes, problems }
}

/** Each essay's fit, made once for the stage, which asks it scene by scene. */
const FITS = new WeakMap<InterviewEssay, ReadonlyArray<InterviewFitScene>>()

/** How scene `id` of `essay` is set, as `interviewEssayFit` says; null for one it doesn't model. */
export function interviewSceneFit(
  essay: InterviewEssay,
  id: string
): InterviewFitScene | null {
  let scenes = FITS.get(essay)
  if (scenes === undefined) {
    scenes = interviewEssayFit(essay).scenes
    FITS.set(essay, scenes)
  }
  return scenes.find((scene) => scene.id === id) ?? null
}

/**
 * What a question's own words leave of its question and beside scenes
 * before the essay is written, when the Monday routine writes the week: the
 * prompt and guidelines are restated as written, and nothing after the
 * deadline can shorten them. The beside scene is measured with no notes, so
 * whatever this refuses, `interviewEssayFit` refuses for any essay of the
 * question. Each scene that runs past the frame even at its smallest is a
 * problem naming the question.
 */
export function interviewQuestionFit(question: {
  readonly id: string
  readonly prompt: string
  readonly guidelines: ReadonlyArray<string>
}): ReadonlyArray<string> {
  const unnoted = {
    guidelines: question.guidelines,
    answer: { kind: "silence", guess: "-" },
  } satisfies {
    guidelines: ReadonlyArray<string>
    answer: InterviewQuestion["answer"]
  }
  const scenes = [
    ["question", (s: number): Layout => questionAt(question, s)],
    ["beside", (s: number): Layout => ({ rest: beside(unnoted, s).h })],
  ] as const
  return scenes.flatMap(([name, at]) => {
    const { h } = fitOf(at)
    return h > BODY
      ? [
          `${question.id}: its prompt and guidelines run about ${Math.ceil(h - BODY)} px past the essay's ${name} scene at its smallest: shorten them, or ask fewer guidelines`,
        ]
      : []
  })
}

/**
 * What the week's company and role leave of the essay's open scene, when the
 * Monday routine writes the week: they are restated as written, and nothing
 * after the deadline can shorten them. A problem when it runs past the
 * frame even at its smallest.
 */
export function interviewOpenFit(
  week: Pick<InterviewEssay, "company" | "role">
): ReadonlyArray<string> {
  const { h } = fitOf((s) => openAt(week, s))
  return h > BODY
    ? [
        `week: its company and role run about ${Math.ceil(h - BODY)} px past the essay's open scene at its smallest: shorten them`,
      ]
    : []
}
