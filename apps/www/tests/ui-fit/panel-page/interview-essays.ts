import {
  interviewEssayFit,
  InterviewEssaySchema,
  parseInterviewEssay,
  sampleInterviewEssay,
} from "@some-ui/video-render"
import type { InterviewEssay } from "@some-ui/video-render"

import { edited, grown as grownBy, once, prose, WORDS_WITH_CODE } from "./grown"

/**
 * The interview essays `../interview-essay-fit.spec.ts` draws (EF2): the
 * template's sample; the sample with each text of its scenes grown word by
 * word to the most the model accepts, and with each one the model sets
 * smaller at each size it passes through; and every transcript and script
 * far past what the frame holds, which the model clamps.
 */

function sample(): InterviewEssay {
  const parsed = sampleInterviewEssay()
  if (!parsed.ok) throw new Error(parsed.problems.join("; "))
  return parsed.value
}

/** Whether the schema and the model accept `essay`: the fixture's verdict too. */
export const accepted = (essay: InterviewEssay): boolean =>
  parseInterviewEssay(essay).ok &&
  interviewEssayFit(essay).problems.length === 0

const parse = (raw: unknown): InterviewEssay => InterviewEssaySchema.parse(raw)

type Change = (draft: InterviewEssay, n: number) => void

const grown = (essay: InterviewEssay, set: Change): InterviewEssay =>
  grownBy(essay, set, { parse, accepts: accepted })

/**
 * `base` with what `set` writes at step `n` grown until the model refuses
 * it, or for `most` steps: each the first step at which a scene is set at a
 * size, or clamped to a number of lines, it wasn't at before.
 */
function bySize(
  base: InterviewEssay,
  set: Change,
  most = 400
): ReadonlyArray<InterviewEssay> {
  const seen = new Set<string>()
  const out: Array<InterviewEssay> = []
  for (let n = 1; n <= most; n += 1) {
    const next = edited(base, (d) => set(d, n), parse)
    if (!accepted(next)) break
    const fresh = interviewEssayFit(next)
      .scenes.map((s) => `${s.id}@${String(s.scale)}/${String(s.clamp)}`)
      .filter((key) => !seen.has(key))
    if (fresh.length === 0) continue
    for (const key of fresh) seen.add(key)
    out.push(next)
  }
  return out
}

/** Each question's answer, made a take of `transcript`, its marks one per guideline. */
const answered = (e: InterviewEssay, transcript: string): void => {
  for (const q of e.questions)
    q.answer =
      q.answer.kind === "take"
        ? { ...q.answer, transcript }
        : {
            kind: "take",
            transcript,
            faults: [],
            said: "Said over the faults.",
            marks: q.guidelines.map(() => ({ mark: "missing" as const })),
          }
}

/** Each read made a take of `transcript`. */
const read = (e: InterviewEssay, transcript: string): void => {
  for (const r of e.reads)
    r.answer =
      r.answer.kind === "take"
        ? { ...r.answer, transcript }
        : {
            kind: "take",
            transcript,
            faults: [],
            change: "Slow down at the commas.",
            said: "Said over the read.",
          }
}

/** Every transcript and script `n` words long, a script in lines of a breath. */
const longTakes: Change = (e, n) => {
  e.opening = { transcript: prose(n) }
  answered(e, prose(n, 3))
  read(e, prose(n, 5))
  for (const r of e.reads)
    r.script = Array.from({ length: Math.ceil(n / 12) }, (_, i) =>
      prose(12, n + i)
    ).join("\n")
}

/** Each question and read left as a take home couldn't make out (HEARD2). */
const unheard = (e: InterviewEssay): void => {
  for (const q of e.questions) q.answer = { kind: "silence", unheard: true }
  for (const r of e.reads) r.answer = { kind: "silence", unheard: true }
}

/** The sample with each question asking the most guidelines a week holds. */
const fiveGuidelines = (base: InterviewEssay): InterviewEssay =>
  edited(
    base,
    (e) => {
      for (const q of e.questions)
        q.guidelines = Array.from({ length: 5 }, (_, i) => prose(6, i))
      answered(e, "Said in a few words.")
      for (const q of e.questions)
        if (q.answer.kind === "take")
          q.answer.marks = q.guidelines.map(() => ({
            mark: "covered" as const,
          }))
    },
    parse
  )

/** What each text of the essay is grown by, a word a step. */
function growths(
  base: InterviewEssay
): ReadonlyArray<readonly [InterviewEssay, Change]> {
  const five = fiveGuidelines(base)
  return [
    [
      base,
      (e, n): void => {
        e.company.about = prose(n)
        e.role.about = prose(n, 2)
      },
    ],
    [
      base,
      (e, n): void => {
        e.company.name = prose(n, 9)
      },
    ],
    [
      base,
      (e, n): void => {
        e.role.title = prose(n, 10)
      },
    ],
    [
      base,
      (e, n): void => {
        for (const q of e.questions) q.prompt = prose(n, 1)
      },
    ],
    [
      base,
      (e, n): void => {
        for (const q of e.questions)
          q.guidelines = q.guidelines.map((_, i) => prose(n, n + i))
      },
    ],
    [
      five,
      (e, n): void => {
        for (const q of e.questions)
          q.guidelines = q.guidelines.map((_, i) => prose(n, n + i))
      },
    ],
    // A mark's note is drawn with its code spans: grown with them.
    [
      five,
      (e, n): void => {
        for (const q of e.questions)
          if (q.answer.kind === "take")
            q.answer.marks = q.guidelines.map(() => ({
              mark: "partly" as const,
              note: prose(n, n, WORDS_WITH_CODE),
            }))
      },
    ],
    // Elsewhere the stage prints backticks as they are.
    [
      base,
      (e, n): void => {
        for (const q of e.questions) q.prompt = prose(n, 3, WORDS_WITH_CODE)
      },
    ],
    [
      base,
      (e, n): void => {
        for (const q of e.questions)
          if (q.answer.kind === "silence") q.answer.guess = prose(n, 4)
      },
    ],
    [
      base,
      (e, n): void => {
        for (const q of e.questions)
          if (q.answer.kind === "take")
            q.answer.faults = Array.from({ length: 8 }, (_, i) =>
              i < 5
                ? {
                    by: "measured" as const,
                    what: "Pauses",
                    shows: prose(n, i),
                  }
                : {
                    by: "judged" as const,
                    what: "Hedges",
                    shows: prose(6, i),
                    quote: prose(n, n + i),
                  }
            )
      },
    ],
    [
      base,
      (e, n): void => {
        for (const q of e.questions) q.model.said = prose(n, 6)
      },
    ],
    [
      base,
      (e, n): void => {
        for (const r of e.reads)
          if (r.answer.kind === "take") {
            r.answer.change = prose(n, 7)
            r.answer.faults = Array.from({ length: 5 }, (_, i) => ({
              by: "measured" as const,
              what: "Pace",
              shows: prose(12, i),
            }))
          }
      },
    ],
    // Code writes a situation from a closed list: grown past any of them.
    [
      base,
      (e, n): void => {
        for (const r of e.reads) r.situation = prose(n, 8)
      },
    ],
    [
      base,
      (e, n): void => {
        e.next.topics = Array.from({ length: Math.ceil(n / 8) }, (_, i) =>
          prose(8, n + i)
        )
      },
    ],
  ]
}

/**
 * The essays drawn: each text through each size the model sets it at and
 * grown to the most it accepts, every take and script at length, and every
 * answer and read unheard.
 */
export const atTheLimit = once((): ReadonlyArray<InterviewEssay> => {
  const base = sample()
  for (const [from] of growths(base))
    if (!accepted(from)) throw new Error("a growth starts from a refused essay")
  return [
    ...growths(base).flatMap(([from, set]) => [
      ...bySize(from, (e, n) => set(e, n * 3), 140),
      grown(from, set),
    ]),
    ...bySize(base, (e, n) => longTakes(e, n * 12), 30),
    edited(base, (e) => longTakes(e, 2400), parse),
    edited(base, unheard, parse),
  ]
})

/** The essay `name` names: the sample, or `limit-<n>`, from 1. */
export function interviewEssayNamed(
  name: string | null
): InterviewEssay | null {
  if (name === "sample") return sample()
  const limit = /^limit-(\d+)$/.exec(name ?? "")
  return limit ? (atTheLimit()[Number(limit[1]) - 1] ?? null) : null
}
