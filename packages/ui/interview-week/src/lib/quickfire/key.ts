/**
 * Quickfire's key, `some-ui.quickfire-key/1` (QF1, paulgsc/some-ui#4470;
 * C3025), and the cards as the routine writes them. The routine writes each
 * card whole; `offer` splits it in two files: the set the phone gets
 * (`./set`) and this key, which only the routine reads, and tells in the
 * week's essay after it closes. Nothing the package exports may import this
 * module or the sample cards (`__tests__/apart.test.ts`), so no build of the
 * app holds a key.
 *
 * **A key is proved, not remembered.** A knowledge card's proof is a run of
 * its subject's own tools on a whole program that holds the card's code, or
 * the official documentation's page and version, or both; `PROOFS` lists what
 * counts for each subject. A decision's proof is its recorded call at a
 * commit.
 *
 * What no check here can tell: that the run or the page settles the choice
 * marked right. Whoever writes or reviews a card reads that.
 */
import {
  ChoiceIdSchema,
  CARDS,
  CardIdSchema,
  CHOICES,
  CodeSchema,
  issueLines,
  LEVELS,
  QUICKFIRE_SET_SCHEMA,
  readSet,
  repeated,
  setIdOf,
  SUBJECTS,
  TOPICS,
} from "@interview-week/lib/quickfire/set"
import type { QuickfireSet, Subject } from "@interview-week/lib/quickfire/set"
import { TextSchema } from "@interview-week/lib/week"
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

/** Each subject's own proofs: the tools that settle it and its official documentation's hosts. */
const PROOFS: Record<
  Subject,
  { readonly tools: ReadonlyArray<Tool>; readonly docs: ReadonlyArray<string> }
> = {
  rust: { tools: ["rustc"], docs: ["doc.rust-lang.org"] },
  typescript: {
    tools: ["tsc", "node"],
    docs: ["www.typescriptlang.org", "developer.mozilla.org"],
  },
  react: { tools: ["react"], docs: ["react.dev"] },
  nextjs: { tools: ["next"], docs: ["nextjs.org"] },
}

/**
 * How a card reads at a glance, in seconds (the owner's "quick fire"). Policy
 * (C771), held where cards are written, so moving it refuses no set a phone
 * already has. The width is what the phone's code card shows unwrapped.
 */
const SHORT = {
  question: 140,
  choice: 80,
  codeLines: 12,
  codeColumns: 40,
} as const

const OutcomeSchema = z.discriminatedUnion("outcome", [
  /** The tool refused it; `code` is the first error's, or null when it has none. */
  z.strictObject({
    outcome: z.literal("refused"),
    code: TextSchema.nullable(),
    says: TextSchema,
  }),
  z.strictObject({ outcome: z.literal("accepted") }),
  z.strictObject({ outcome: z.literal("prints"), stdout: TextSchema }),
  z.strictObject({ outcome: z.literal("panics"), says: TextSchema }),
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
  call: z.string().regex(/^C\d+$/, "a call's id, like C266"),
  commit: z.string().regex(FULL_COMMIT, "a commit's 40 hex digits"),
})

/** What the card tests, stable across weeks: the decay record's row (QF5). */
const ConceptSchema = z.strictObject({ id: CardIdSchema, name: TextSchema })

const writtenFields = {
  id: CardIdSchema,
  question: TextSchema.max(SHORT.question),
  code: CodeSchema.refine(({ text }) => {
    const lines = text.split("\n")
    return (
      lines.length <= SHORT.codeLines &&
      lines.every((line) => line.length <= SHORT.codeColumns)
    )
  }, `a card's code is at most ${SHORT.codeLines} lines of ${SHORT.codeColumns} characters`).optional(),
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

/** What a card's proof gets wrong for its subject. */
function proofProblems(card: WrittenCard): Array<string> {
  if (card.kind === "decision") return []
  const { tools, docs } = PROOFS[card.subject]
  return card.proof.flatMap((proof) => {
    if (proof.kind === "docs") {
      return docs.includes(new URL(proof.url).host)
        ? []
        : [`card "${card.id}": ${proof.url} isn't ${card.subject}'s own docs`]
    }
    const problems: Array<string> = []
    if (!tools.includes(proof.tool)) {
      problems.push(
        `card "${card.id}": ${proof.tool} doesn't prove ${card.subject}`
      )
    }
    if (card.code !== undefined && !proof.program.includes(card.code.text)) {
      problems.push(`card "${card.id}": its run isn't of the code it shows`)
    }
    return problems
  })
}

/** A card split: what is offered, and its answer. */
function split(
  setId: string,
  written: WrittenCard
): { card: QuickfireSet["cards"][number]; answer: Answer } {
  // By text first, so the order written, where the right one may habitually
  // sit, can't reach the shuffle.
  const order = shuffledBySeed(
    [...written.choices].sort((a, b) => (a.text < b.text ? -1 : 1)),
    fnv1a(`${setId}:${written.id}`)
  ).map((choice, i) => ({ ...choice, id: "ABCDEF".charAt(i) }))
  const shown = {
    id: written.id,
    question: written.question,
    ...(written.code === undefined ? {} : { code: written.code }),
    choices: order.map(({ id, text }) => ({ id, text })),
  }
  const told = {
    card: written.id,
    right: order.find(({ right }) => right)?.id ?? "",
    whys: order.map(({ id, why }) => ({ id, why })),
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
  if (!parsed.success) return { ok: false, problems: issueLines(parsed.error) }
  const { topic, cards } = parsed.data
  const { id: week, opens, due } = weekAround(now)
  const id = setIdOf(week, topic)
  const halves = cards.map((card) => split(id, card))
  const read = readSet({
    schema: QUICKFIRE_SET_SCHEMA,
    id,
    topic,
    by,
    opens,
    due,
    cards: halves.map(({ card }) => card),
  })
  const problems = [
    ...cards.flatMap(proofProblems),
    ...(read.ok ? [] : read.problems),
  ]
  if (!read.ok || problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    set: read.set,
    key: {
      schema: QUICKFIRE_KEY_SCHEMA,
      set: id,
      answers: halves.map(({ answer }) => answer),
    },
  }
}

type KeyReading =
  | { ok: true; key: QuickfireKey }
  | { ok: false; problems: Array<string> }

/** The key of `set`: it answers each of its cards once, and says why of every choice. */
export function readKey(body: unknown, set: QuickfireSet): KeyReading {
  const parsed = KeySchema.safeParse(body)
  if (!parsed.success) return { ok: false, problems: issueLines(parsed.error) }
  const key = parsed.data
  const problems: Array<string> = []
  if (key.set !== set.id) problems.push(`it answers ${key.set}, not ${set.id}`)
  for (const id of repeated(key.answers.map(({ card }) => card))) {
    problems.push(`card "${id}": it is answered twice`)
  }
  for (const { card } of key.answers) {
    if (!set.cards.some(({ id }) => id === card)) {
      problems.push(`card "${card}": the set has no such card`)
    }
  }
  for (const card of set.cards) {
    const answer = key.answers.find((each) => each.card === card.id)
    if (answer === undefined) {
      problems.push(`card "${card.id}": it has no answer`)
      continue
    }
    if (answer.kind !== card.kind) {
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
