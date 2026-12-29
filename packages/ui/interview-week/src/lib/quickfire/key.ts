/**
 * Quickfire's key, `some-ui.quickfire-key/1` (QF1, paulgsc/some-ui#4470;
 * C3027), and the cards as the routine writes them. The routine writes each
 * card whole; `offer` splits it in two files: the set the phone gets
 * (`./set`), its cards numbered and its choices shuffled, and this key,
 * which only the routine reads while the week runs, and tells in the week's
 * essay after it closes; home archives it only then, once #4472
 * lands (C3031). Nothing the package exports may import this
 * module or the sample cards (`__tests__/apart.test.ts`), so no build of the
 * app holds a key.
 *
 * **A key is proved, not remembered.** A knowledge card's proof is a run of
 * its subject's own tools on a whole program that holds the card's code, or
 * the official documentation's page and version, or both (C3029); `PROOFS` lists what
 * counts for each subject. A decision's proof is its recorded call at a
 * commit.
 *
 * What no check here can tell: that the run or the page settles the choice
 * marked right, that the program runs the card's code rather than quotes it,
 * and that no word of the question or a choice gives the answer away. Whoever
 * writes or reviews a card reads for those.
 */
import { issueLines } from "@interview-week/lib/issues"
import {
  ChoiceIdSchema,
  CARDS,
  cardIdAt,
  CardIdSchema,
  CHOICES,
  CodeSchema,
  LEVELS,
  QUICKFIRE_SET_SCHEMA,
  readSet,
  setIdOf,
  SUBJECTS,
  TOPICS,
} from "@interview-week/lib/quickfire/set"
import type {
  QuickfireCard,
  QuickfireSet,
  Subject,
} from "@interview-week/lib/quickfire/set"
import {
  CallSourceSchema,
  IdSchema,
  TextSchema,
} from "@interview-week/lib/week"
import { QUIZ_MOST } from "@some-ui/burn-ins/contract"
import {
  fnv1a,
  FULL_COMMIT,
  shuffledBySeed,
  weekAround,
} from "@some-ui/core-utils"
import { z } from "zod"

const QUICKFIRE_KEY_SCHEMA = "some-ui.quickfire-key/1"

/** What can run a proof. `react` is node with React and a DOM; `next` is `next build`. */
const TOOLS = ["rustc", "tsc", "node", "react", "next"] as const
type Tool = (typeof TOOLS)[number]

type Outcome = "compile-error" | "accepted" | "prints" | "panics" | "throws"

/** What each tool can show: `tsc` and `next build` run nothing. */
const SHOWS: Record<Tool, ReadonlyArray<Outcome>> = {
  rustc: ["compile-error", "accepted", "prints", "panics"],
  tsc: ["compile-error", "accepted"],
  node: ["prints", "throws"],
  react: ["prints", "throws"],
  next: ["compile-error", "accepted"],
}

/** Each subject's own proofs: its code's language, the tools that settle it and its official documentation's hosts. */
const PROOFS: Record<
  Subject,
  {
    readonly language: z.infer<typeof CodeSchema>["language"]
    readonly tools: ReadonlyArray<Tool>
    readonly docs: ReadonlyArray<string>
  }
> = {
  rust: { language: "rust", tools: ["rustc"], docs: ["doc.rust-lang.org"] },
  typescript: {
    language: "typescript",
    tools: ["tsc", "node"],
    docs: ["www.typescriptlang.org", "developer.mozilla.org"],
  },
  react: { language: "typescript", tools: ["react"], docs: ["react.dev"] },
  nextjs: { language: "typescript", tools: ["next"], docs: ["nextjs.org"] },
}

/**
 * How a card reads at a glance, in seconds (the owner's "quick fire"). Policy
 * (C771), held where cards are written, so moving it refuses no set a phone
 * already has. The numbers are what the essay's card draws (`QUIZ_MOST`). The width is the phone's 40 columns, which
 * Rust Rounds' programs fit too (`LINE_WIDTH_CAP` in its `lib/lint`; its
 * `lib/sample-week`).
 */
const SHORT = {
  question: QUIZ_MOST.title,
  choice: QUIZ_MOST.choice,
  codeLines: QUIZ_MOST.codeLines,
  codeColumns: QUIZ_MOST.codeColumns,
} as const

/**
 * What a run came to. It stands only until QF5 (#4474), which takes
 * `@some-ui/program-proof`'s (#4475) in its place before any real key exists,
 * and adds there what that lacks: `react`, `next` and `accepted`. The names
 * are already that package's wherever the meaning is the same.
 */
const OutcomeSchema = z.discriminatedUnion("outcome", [
  /** The tool refused it; `code` is the first error's, or null when it has none. `says` holds where it points. */
  z.strictObject({
    outcome: z.literal("compile-error"),
    code: TextSchema.nullable(),
    says: TextSchema,
  }),
  z.strictObject({ outcome: z.literal("accepted") }),
  z.strictObject({ outcome: z.literal("prints"), stdout: TextSchema }),
  z.strictObject({ outcome: z.literal("panics"), says: TextSchema }),
  z.strictObject({ outcome: z.literal("throws"), says: TextSchema }),
])

const RunSchema = z.strictObject({
  kind: z.literal("run"),
  tool: z.enum(TOOLS),
  /** The tool's own version (React's for `react`), like `7.0.2`. */
  version: TextSchema,
  /** The command, so the run can be made again. */
  command: TextSchema,
  /** The whole program run; it holds the card's code. */
  program: TextSchema,
  result: OutcomeSchema,
})

const DocsSchema = z.strictObject({
  kind: z.literal("docs"),
  url: z.url({ protocol: /^https$/ }),
  version: TextSchema,
  /** The page's own sentence that settles it. */
  says: TextSchema,
})

const KnowledgeProofSchema = z
  .array(z.discriminatedUnion("kind", [RunSchema, DocsSchema]))
  .min(1, "a key with no proof can't be offered")
  .max(3)

const DecisionProofSchema = z.strictObject({
  kind: z.literal("call"),
  call: CallSourceSchema.shape.id,
  commit: z.string().regex(FULL_COMMIT, "a commit's 40 hex digits"),
})

/** What the card tests, stable across weeks: the decay record's row (QF5). */
const ConceptSchema = z.strictObject({ id: IdSchema, name: TextSchema })

const writtenFields = {
  question: TextSchema.max(SHORT.question),
  code: CodeSchema.refine(({ text }) => {
    const lines = text.split("\n")
    return (
      // What the essay's card can draw (`@some-ui/burn-ins`' monospace).
      /^[\n\x20-\x7e]*$/.test(text) &&
      lines.length <= SHORT.codeLines &&
      lines.every((line) => line.length <= SHORT.codeColumns)
    )
  }, `a card's code is at most ${SHORT.codeLines} lines of ${SHORT.codeColumns} plain characters`).optional(),
  /** Each choice with whether it is right and why it is right or wrong; exactly one is. */
  choices: z
    .array(
      z.strictObject({
        text: TextSchema.max(SHORT.choice),
        right: z.boolean(),
        why: TextSchema,
      })
    )
    .min(CHOICES.min)
    .max(CHOICES.max)
    .refine(
      (choices) => choices.filter(({ right }) => right).length === 1,
      "exactly one choice is right"
    ),
  concept: ConceptSchema,
}

const WrittenCardSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("knowledge"),
    ...writtenFields,
    subject: z.enum(SUBJECTS),
    level: z.enum(LEVELS),
    proof: KnowledgeProofSchema,
  }),
  z.strictObject({
    kind: z.literal("decision"),
    ...writtenFields,
    proof: DecisionProofSchema,
  }),
])
type WrittenCard = z.infer<typeof WrittenCardSchema>

/** A set as the routine writes it, key and all. */
const WrittenSetSchema = z.strictObject({
  topic: z.enum(TOPICS),
  cards: z.array(WrittenCardSchema).min(CARDS.min).max(CARDS.max),
})

const keyFields = {
  card: CardIdSchema,
  right: ChoiceIdSchema,
  whys: z.array(z.strictObject({ id: ChoiceIdSchema, why: TextSchema })),
  concept: ConceptSchema,
}

const KeySchema = z.strictObject({
  schema: z.literal(QUICKFIRE_KEY_SCHEMA),
  /** The set it answers. */
  set: z.string(),
  answers: z.array(
    z.discriminatedUnion("kind", [
      z.strictObject({
        kind: z.literal("knowledge"),
        ...keyFields,
        proof: KnowledgeProofSchema,
      }),
      z.strictObject({
        kind: z.literal("decision"),
        ...keyFields,
        proof: DecisionProofSchema,
      }),
    ])
  ),
})
type QuickfireKey = z.infer<typeof KeySchema>
type Answer = QuickfireKey["answers"][number]

type KnowledgeProof = z.infer<typeof KnowledgeProofSchema>

/** What a knowledge card's code and proof get wrong for its subject. */
function proofProblems(
  { id, subject, code }: Extract<QuickfireCard, { kind: "knowledge" }>,
  proofs: KnowledgeProof
): Array<string> {
  const { language, tools, docs } = PROOFS[subject]
  const problems: Array<string> = []
  if (code !== undefined && code.language !== language) {
    problems.push(`card "${id}": ${subject}'s code is ${language}`)
  }
  for (const proof of proofs) {
    if (proof.kind === "docs") {
      if (!docs.includes(new URL(proof.url).host)) {
        problems.push(`card "${id}": ${proof.url} isn't ${subject}'s own docs`)
      }
      continue
    }
    const { tool, program, result } = proof
    if (!tools.includes(tool)) {
      problems.push(`card "${id}": ${tool} doesn't prove ${subject}`)
    }
    if (!SHOWS[tool].includes(result.outcome)) {
      problems.push(`card "${id}": ${tool} can't show "${result.outcome}"`)
    }
    if (code !== undefined && !program.includes(code.text)) {
      problems.push(`card "${id}": its run isn't of the code it shows`)
    }
  }
  return problems
}

/** A card split: what is offered, and its answer. */
function split(
  setId: string,
  id: string,
  written: WrittenCard
): { card: QuickfireSet["cards"][number]; answer: Answer } {
  // By text first, so the order written, where the right one may habitually
  // sit, can't reach the shuffle.
  const order = shuffledBySeed(
    [...written.choices].sort((a, b) => (a.text < b.text ? -1 : 1)),
    fnv1a(`${setId}:${id}`)
  ).map((choice, i) => ({ ...choice, id: "ABCDEF".charAt(i) }))
  const shown = {
    id,
    question: written.question,
    ...(written.code === undefined ? {} : { code: written.code }),
    choices: order.map(({ id: letter, text }) => ({ id: letter, text })),
  }
  const told = {
    card: id,
    right: order.find(({ right }) => right)?.id ?? "",
    whys: order.map(({ id: letter, why }) => ({ id: letter, why })),
    concept: written.concept,
  }
  return written.kind === "knowledge"
    ? {
        card: {
          kind: "knowledge",
          ...shown,
          subject: written.subject,
          level: written.level,
        },
        answer: { kind: "knowledge", ...told, proof: written.proof },
      }
    : {
        card: { kind: "decision", ...shown },
        answer: { kind: "decision", ...told, proof: written.proof },
      }
}

type Offered =
  | { ok: true; set: QuickfireSet; key: QuickfireKey }
  | { ok: false; problems: Array<string> }

/** The two files of a set as written, for the week that holds `now`; or every problem with it. */
export function offer(body: unknown, now: Date, by: string): Offered {
  const parsed = WrittenSetSchema.safeParse(body)
  if (!parsed.success)
    return { ok: false, problems: issueLines(parsed.error, "the set") }
  const { topic, cards } = parsed.data
  const { id: week, opens, due } = weekAround(now)
  const id = setIdOf(week, topic)
  const halves = cards.map((card, i) => split(id, cardIdAt(i), card))
  const read = readSet({
    schema: QUICKFIRE_SET_SCHEMA,
    id,
    topic,
    by,
    opens,
    due,
    cards: halves.map(({ card }) => card),
  })
  if (!read.ok) return read
  const key = readKey(
    {
      schema: QUICKFIRE_KEY_SCHEMA,
      set: id,
      answers: halves.map(({ answer }) => answer),
    },
    read.set
  )
  return key.ok ? { ok: true, set: read.set, key: key.key } : key
}

type KeyReading =
  | { ok: true; key: QuickfireKey }
  | { ok: false; problems: Array<string> }

/** The key of `set`: it answers each of its cards in order, says why of every choice, and is proved. */
export function readKey(body: unknown, set: QuickfireSet): KeyReading {
  const parsed = KeySchema.safeParse(body)
  if (!parsed.success)
    return { ok: false, problems: issueLines(parsed.error, "the key") }
  const key = parsed.data
  const problems: Array<string> = []
  if (key.set !== set.id) problems.push(`it answers ${key.set}, not ${set.id}`)
  if (key.answers.length !== set.cards.length) {
    problems.push("it answers each card once")
  }
  for (const [i, card] of set.cards.entries()) {
    const answer = key.answers[i]
    if (answer?.card !== card.id) {
      problems.push(`card "${card.id}": its answer isn't in its place`)
      continue
    }
    if (answer.kind === "knowledge" && card.kind === "knowledge") {
      problems.push(...proofProblems(card, answer.proof))
    } else if (answer.kind !== card.kind) {
      problems.push(`card "${card.id}": its answer is a ${answer.kind}'s`)
    }
    const letters = card.choices.map(({ id }) => id).join("")
    if (answer.whys.map(({ id }) => id).join("") !== letters) {
      problems.push(`card "${card.id}": it says why of each choice, in order`)
    }
    if (!letters.includes(answer.right)) {
      problems.push(`card "${card.id}": it has no choice ${answer.right}`)
    }
  }
  return problems.length === 0 ? { ok: true, key } : { ok: false, problems }
}
