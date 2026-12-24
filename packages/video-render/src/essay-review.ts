/**
 * An essay's review (#4291, C2985): what fresh listeners made of its script,
 * read before any voice is made, so a cut costs nothing. The recorders refuse
 * a script with no review, or with a finding nobody answered.
 *
 * - **The plan** is written from the essay's goal, before its script: what it
 *   sets out to do (`promises`), and questions with the facts that answer
 *   them. An essay is tested against its goal, never against its own words.
 * - **Rent:** a share of the script's words teaches `gain(share)`, its score
 *   less that of a listener who heard nothing. Its rent is that gain over the
 *   whole's. A share that earns about as much as the whole says the rest
 *   added nothing the questions can see.
 * - **Findings** are what most of the markers say, or what the scores show,
 *   never one reader's view. Each waits on an answer: cut, changed, or kept
 *   and why.
 *
 * `docs/conversation-essays.md`, "The review", is the method, and says what
 * it can't do.
 */
import { z } from "zod"

export const ESSAY_REVIEW_SCHEMA = "some-ui.essay-review/1"

/** What a review asks for and accepts. Policy, moved with the story (C771). */
export const ESSAY_REVIEW_POLICY = {
  /** How many listeners hear each share, and how many markers read the whole. */
  listeners: 5,
  /** How many of the markers make a finding. */
  most: 3,
  /** About a minute of speech, in words: what the purpose is asked after. */
  firstMinuteWords: 200,
  /** A question the whole essay leaves scoring under this isn't taught. */
  taught: 0.5,
  /** A share whose rent reaches this stands in for the whole. */
  standsIn: 0.9,
  /** The whole must teach at least this much for a rent to mean anything: well past the 0.1 or so scores move from run to run. */
  gainLeast: 0.25,
  /** The share of a script's words that may be new since its review: small rewordings, and what the review asked for. */
  newWordsMost: 0.15,
} as const

const text = z.string().trim().min(1)

const QuestionSchema = z
  .strictObject({
    ask: text,
    /** What a right answer says, each on its own. */
    facts: z.array(text).min(1).max(10),
    /** How many of them make a full answer. */
    need: z.number().int().positive(),
  })
  .refine((q) => q.need <= q.facts.length, "it needs more facts than it has")

/** What the review is run from, written from the goal before the script. */
export const EssayReviewPlanSchema = z.strictObject({
  /** The essay's goal, in one line. */
  goal: text,
  /** What a listener needs to know to follow the questions, and no answer. */
  setting: text,
  /** What it sets out to do, each on its own. */
  promises: z.array(text).min(1).max(12),
  questions: z.array(QuestionSchema).min(4).max(20),
})
export type EssayReviewPlan = z.infer<typeof EssayReviewPlanSchema>

export const SHARES = ["whole", "start", "middle", "end"] as const
export type Share = (typeof SHARES)[number]

/** Where each share begins and ends, of the script's words. */
const SHARE_SPANS: Readonly<Record<Share, readonly [number, number]>> = {
  whole: [0, 1],
  start: [0, 0.25],
  middle: [0.375, 0.625],
  end: [0.75, 1],
}

const ms = z.number().int().nonnegative()

/** What a script's line speaks: words a voice will say, or a span of a take of the owner's. */
export type ScriptSpeech =
  | { readonly said: string }
  | { readonly take: string; readonly fromMs: number; readonly toMs: number }

/** What the review keeps of a line; of a span, how many words were heard in it. */
const ReviewedSpeechSchema = z.union([
  z.strictObject({ said: text }),
  z.strictObject({ take: text, fromMs: ms, toMs: ms, words: ms }),
])

/** One line of a script as the review reads it. */
export type ReviewedLine = {
  readonly n: number
  readonly spoken: ScriptSpeech
  /** What is heard. */
  readonly words: string
}

/** What a marker flags about a line. */
export const SCRIPT_MARKS = [
  "repeat",
  "too-much",
  "about-itself",
  "off-topic",
  "unneeded",
] as const
export type ScriptMark = (typeof SCRIPT_MARKS)[number]

export const FINDING_KINDS = [
  ...SCRIPT_MARKS,
  "purpose",
  "promise",
  "untaught",
  "stands-in",
  "teaches-little",
] as const
export type FindingKind = (typeof FINDING_KINDS)[number]

const AnswerSchema = z.strictObject({
  did: z.enum(["cut", "changed", "kept"]),
  why: text,
})

const FindingSchema = z.strictObject({
  kind: z.enum(FINDING_KINDS),
  /** The first and last line it is about, where it is about lines. */
  lines: z.tuple([z.number().int(), z.number().int()]).nullable(),
  says: text,
  /** What was done about it: null until someone says. */
  answer: AnswerSchema.nullable(),
})
export type Finding = z.infer<typeof FindingSchema>

const share = z.number().min(0).max(1)

export const EssayReviewSchema = z.strictObject({
  schema: z.literal(ESSAY_REVIEW_SCHEMA),
  goal: text,
  at: z.iso.datetime(),
  /** The models that listened and marked. */
  models: z.strictObject({ listener: text, marker: text }),
  /** The lines it read, so a later wording can be told from this one. */
  lines: z.array(ReviewedSpeechSchema).min(1),
  scores: z.strictObject({
    nothing: share,
    whole: share,
    start: share,
    middle: share,
    end: share,
  }),
  /** Null where the whole teaches too little for a rent to mean anything. */
  rent: z.strictObject({
    start: z.number().nullable(),
    middle: z.number().nullable(),
    end: z.number().nullable(),
  }),
  findings: z.array(FindingSchema),
})
export type EssayReview = z.infer<typeof EssayReviewSchema>

const wordsOf = (said: string): Array<string> =>
  said.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []

const mean = (xs: ReadonlyArray<number>): number =>
  xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length

/** What the review keeps of `lines`. */
export const reviewedSpeech = (
  lines: ReadonlyArray<ReviewedLine>
): EssayReview["lines"] =>
  lines.map(({ spoken, words }) =>
    "said" in spoken ? spoken : { ...spoken, words: wordsOf(words).length }
  )

/** The lines of `share`: each line whose middle word falls in its span. */
export function linesOfShare(
  lines: ReadonlyArray<ReviewedLine>,
  of: Share
): Array<ReviewedLine> {
  const [from, to] = SHARE_SPANS[of]
  const total = lines.reduce((sum, l) => sum + wordsOf(l.words).length, 0)
  let before = 0
  return lines.filter((l) => {
    const count = wordsOf(l.words).length
    const middle = (before + count / 2) / total
    before += count
    return middle >= from && middle < to
  })
}

/** The lines a listener has heard after about a minute: at least one. */
export function firstMinute(
  lines: ReadonlyArray<ReviewedLine>
): Array<ReviewedLine> {
  let before = 0
  return lines.filter((l) => {
    const heard = before < ESSAY_REVIEW_POLICY.firstMinuteWords
    before += wordsOf(l.words).length
    return heard
  })
}

/**
 * One answer sheet's score on each question, 0 to 1: the share of the facts
 * it needs that it states. `stated` holds each question's fact numbers, from
 * 1; a number the question doesn't have counts for nothing.
 */
export const sheetScores = (
  plan: EssayReviewPlan,
  stated: ReadonlyArray<ReadonlyArray<number>>
): Array<number> =>
  plan.questions.map((q, i) => {
    const facts = new Set(
      (stated.at(i) ?? []).filter((f) => f >= 1 && f <= q.facts.length)
    )
    return Math.min(1, facts.size / q.need)
  })

/** What one marker flags: each mark's lines, and what they say of it. */
export type MarkedSheet = ReadonlyArray<{
  readonly mark: ScriptMark
  readonly from: number
  readonly to: number
  readonly says: string
}>

const SAID_OF: Readonly<Record<ScriptMark, string>> = {
  repeat: "says again what was said, and adds nothing",
  "too-much": "too much at once, with nothing small to keep",
  "about-itself": "about the essay's own making",
  "off-topic": "off the subject",
  unneeded: "could go without losing what the essay sets out to do",
}

/** Each stretch of lines most of the markers flag the same way. */
export function markFindings(
  lines: ReadonlyArray<ReviewedLine>,
  sheets: ReadonlyArray<MarkedSheet>
): Array<Finding> {
  return SCRIPT_MARKS.flatMap((mark) => {
    const found: Array<Finding> = []
    let open: { from: number; to: number; by: number } | null = null
    const close = (): void => {
      if (open === null) return
      const { from, to, by } = open
      const note = sheets
        .flat()
        .find((m) => m.mark === mark && m.from <= to && m.to >= from)
      found.push({
        kind: mark,
        lines: [from, to],
        says: `${SAID_OF[mark]} (${String(by)} of ${String(sheets.length)}): ${note?.says ?? ""}`,
        answer: null,
      })
      open = null
    }
    for (const { n } of lines) {
      const by = sheets.filter((sheet) =>
        sheet.some((m) => m.mark === mark && m.from <= n && n <= m.to)
      ).length
      if (by < ESSAY_REVIEW_POLICY.most) close()
      else
        open =
          open === null
            ? { from: n, to: n, by }
            : { from: open.from, to: n, by: Math.max(open.by, by) }
    }
    close()
    return found
  })
}

/** Everything the listeners and markers gave, before it is read. */
export type Heard = {
  /** Every sheet's score per question, by what was heard. */
  readonly sheets: Readonly<
    Record<Share | "nothing", ReadonlyArray<ReadonlyArray<number>>>
  >
  readonly marks: ReadonlyArray<MarkedSheet>
  /** What each listener took the purpose to be after a minute, and whether that is the goal. */
  readonly purposes: ReadonlyArray<{
    readonly heardAs: string
    readonly isGoal: boolean
  }>
  /** For each marker, whether each promise was kept, in the plan's order. */
  readonly kept: ReadonlyArray<ReadonlyArray<boolean>>
}

/** The scores, the rent and the findings of what was heard. */
export function readHeard(
  plan: EssayReviewPlan,
  lines: ReadonlyArray<ReviewedLine>,
  heard: Heard
): Pick<EssayReview, "scores" | "rent" | "findings"> {
  const policy = ESSAY_REVIEW_POLICY
  const score = (of: Share | "nothing"): number =>
    mean(heard.sheets[of].map(mean))
  const scores = {
    nothing: score("nothing"),
    whole: score("whole"),
    start: score("start"),
    middle: score("middle"),
    end: score("end"),
  }
  const gain = scores.whole - scores.nothing
  const rentOf = (of: "start" | "middle" | "end"): number | null =>
    gain < policy.gainLeast ? null : (scores[of] - scores.nothing) / gain
  const rent = {
    start: rentOf("start"),
    middle: rentOf("middle"),
    end: rentOf("end"),
  }
  const about = (kind: FindingKind, says: string): Finding => ({
    kind,
    lines: null,
    says,
    answer: null,
  })
  const missed = heard.purposes.filter((p) => !p.isGoal)
  return {
    scores,
    rent,
    findings: [
      ...(missed.length < policy.most
        ? []
        : [
            about(
              "purpose",
              `after a minute, ${String(missed.length)} of ${String(heard.purposes.length)} took it to be for something else: ${missed.at(0)?.heardAs ?? ""}`
            ),
          ]),
      ...plan.promises.flatMap((promise, i) => {
        const not = heard.kept.filter((k) => k.at(i) !== true).length
        return not < policy.most
          ? []
          : [
              about(
                "promise",
                `not kept, or only partly (${String(not)} of ${String(heard.kept.length)}): ${promise}`
              ),
            ]
      }),
      ...plan.questions.flatMap((q, i) => {
        const at = mean(heard.sheets.whole.map((s) => s.at(i) ?? 0))
        return at >= policy.taught
          ? []
          : [
              about(
                "untaught",
                `the whole essay leaves this at ${at.toFixed(2)} of 1: ${q.ask}`
              ),
            ]
      }),
      ...(gain < policy.gainLeast
        ? [
            about(
              "teaches-little",
              `hearing it all scores ${scores.whole.toFixed(2)}, and hearing nothing ${scores.nothing.toFixed(2)}: it teaches little, or the questions are too easy`
            ),
          ]
        : []),
      ...(["start", "middle", "end"] as const).flatMap((of) => {
        const r = rent[of]
        return r === null || r < policy.standsIn
          ? []
          : [
              about(
                "stands-in",
                `the ${of} quarter alone teaches ${r.toFixed(2)} of what the whole does`
              ),
            ]
      }),
      ...markFindings(lines, heard.marks),
    ],
  }
}

/** Each word of a line after its first, with the word before it. */
const pairsOf = (said: string): Array<string> => {
  const words = wordsOf(said)
  return words.slice(1).map((w, i) => `${words[i] ?? ""} ${w}`)
}

/**
 * How many words of `now` follow a word they didn't follow in the reviewed
 * script: each pair it has answers for one. So a line moved or cut costs
 * nothing, one joined to its neighbour costs a word, one reworded about two
 * for each word changed, and one said a second time nearly all of its words.
 * Pairs, not words, or the common words of a line cut would answer for new
 * ones elsewhere. A word taken out of a line costs one at most, since taking
 * words out is what a review asks for.
 */
export function newWords(
  reviewed: ReadonlyArray<string>,
  now: ReadonlyArray<string>
): number {
  const left = new Map<string, number>()
  for (const pair of reviewed.flatMap(pairsOf))
    left.set(pair, (left.get(pair) ?? 0) + 1)
  return now.flatMap(pairsOf).filter((pair) => {
    const has = left.get(pair) ?? 0
    if (has > 0) left.set(pair, has - 1)
    return has === 0
  }).length
}

const saidOf = (lines: ReadonlyArray<ScriptSpeech>): Array<string> =>
  lines.flatMap((l) => ("said" in l ? [l.said] : []))

type Span = Extract<ScriptSpeech, { take: string }>

/** The reviewed spans that hold all of `span`. */
const holding = (
  review: EssayReview,
  span: Span
): Array<Extract<EssayReview["lines"][number], { take: string }>> =>
  review.lines.flatMap((r) =>
    "take" in r &&
    r.take === span.take &&
    r.fromMs <= span.fromMs &&
    span.toMs <= r.toMs
      ? [r]
      : []
  )

const overlap = (a: Span, b: Span): boolean =>
  a.take === b.take && a.fromMs < b.toMs && b.fromMs < a.toMs

/** Every reason the script that speaks `now` can't be voiced on `review`. */
export function reviewProblems(
  review: EssayReview,
  now: ReadonlyArray<ScriptSpeech>
): Array<string> {
  const most = ESSAY_REVIEW_POLICY.newWordsMost
  // A span cut short counts for the share of its words it still plays.
  const spans = now.flatMap((l) => ("take" in l ? [l] : []))
  const recorded = spans.reduce((sum, l) => {
    const held = holding(review, l).at(0)
    return held === undefined
      ? sum
      : sum + (held.words * (l.toMs - l.fromMs)) / (held.toMs - held.fromMs)
  }, 0)
  const total = saidOf(now).flatMap(wordsOf).length + recorded
  const fresh =
    total === 0 ? 0 : newWords(saidOf(review.lines), saidOf(now)) / total
  const percent = (of: number): string => `${(of * 100).toFixed(1)}%`
  return [
    ...(fresh > most
      ? [
          `${percent(fresh)} of the script's words are new since its review, past ${percent(most)}: review it again`,
        ]
      : []),
    // Within a span reviewed, and played over no more often than it was.
    ...spans.flatMap((l) =>
      holding(review, l).length > 0 &&
      spans.filter((other) => overlap(l, other)).length <=
        review.lines.filter((r) => "take" in r && overlap(l, r)).length
        ? []
        : [
            `${l.take} from ${String(l.fromMs)} to ${String(l.toMs)} ms isn't in what was reviewed, or plays again: review it again`,
          ]
    ),
    ...review.findings.flatMap((f) =>
      f.answer === null
        ? [
            `${f.kind}${f.lines === null ? "" : ` (lines ${f.lines.join(" to ")})`} has no answer: ${f.says}`,
          ]
        : []
    ),
  ]
}
