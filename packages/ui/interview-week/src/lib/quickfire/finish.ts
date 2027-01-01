/**
 * The Quickfire routine's finish (QF5, paulgsc/some-ui#4474): the model's
 * values made into this week's sets and their keys (`./key`'s `offer`) and
 * the closed week's essay (`./essay`), or every problem with them.
 *
 * QP1: a card whose key isn't proved is never offered. Each program a card
 * names is run here, by its subject's own tools, and has to do what the card
 * says; each sentence it quotes from the documentation has to be on that page
 * as it is asked for now. A proof the model only states is refused, since the
 * run and the page are what these ports answer. What no check here can tell is
 * whether that proof settles the choice marked right: the routine rereads
 * each card for that.
 * Family: each subject; each kind of proof (a run, a page); and where on a
 * page the words sit: in its text, or where a browser never draws them (a
 * comment, an attribute, an element of core-utils' `UNDRAWN`).
 * Tolerance: words a page hides by its styling, until they are asked for, or
 * by where they sit in a drawing or a formula.
 * Proof: "QP1" and "what a page says" in `__tests__/routine.test.ts`.
 *
 * QP2: a proof that can't be made costs its own set and no other.
 * Family: each subject, and how each kind of its proof fails: a run that is
 * stopped or throws; a page that is refused, throws, ends at no address, or
 * is nested past reading.
 * Proof: `provedAlone`, and "QP2" in `__tests__/routine.test.ts`.
 */
import { issueLines } from "@interview-week/lib/issues"
import { EMPLOYERS, employersIn } from "@interview-week/lib/monday/employers"
import { carriedRefusal } from "@interview-week/lib/quickfire/carried"
import { quickfireEssay } from "@interview-week/lib/quickfire/essay"
import {
  DocsSchema,
  offer,
  PROOFS,
  writtenFields,
} from "@interview-week/lib/quickfire/key"
import { quoteProblem } from "@interview-week/lib/quickfire/page"
import type {
  Bundle,
  CardSlot,
  Published,
  SetSlot,
} from "@interview-week/lib/quickfire/routine"
import { keyFileName, setFileName } from "@interview-week/lib/quickfire/routine"
import type { Subject } from "@interview-week/lib/quickfire/set"
import { TextSchema } from "@interview-week/lib/week"
import {
  expectMatches,
  RustExpectSchema,
  TypeScriptExpectSchema,
} from "@some-ui/program-proof"
import type { ProgramRun } from "@some-ui/program-proof"
import { z } from "zod"

/** Which routine a set says wrote it. */
const BY = "claude-routine"

/** Less than this is in many errors' messages. */
const SAYS_LEAST = 8

/** Whether what is expected would hold of any mistake: a throw, a panic, or a refusal with no code (a brace left out has none). */
const needsSays = (
  expect: z.infer<typeof RustExpectSchema | typeof TypeScriptExpectSchema>
): boolean =>
  expect.outcome === "throws" ||
  expect.outcome === "panics" ||
  (expect.outcome === "compile-error" && expect.code === null)

/** What proves a fact, as the model writes it: a program to run, or a page that says it. */
export const ProofValuesSchema = z.discriminatedUnion("kind", [
  z
    .strictObject({
      kind: z.literal("run"),
      program: TextSchema,
      /** What it does, which the run has to show. */
      expect: z.union([RustExpectSchema, TypeScriptExpectSchema]),
      /** Some of the error's message, where nothing else tells it from any other mistake (`needsSays`). */
      says: TextSchema.min(
        SAYS_LEAST,
        `says is at least ${SAYS_LEAST} characters of the error's message, without its class's name`
      ).optional(),
    })
    .refine(
      ({ expect, says }) => needsSays(expect) === (says !== undefined),
      "says is some of the error's message, for a program that throws or panics, or that rustc refuses with no code: write it there, and only there"
    ),
  DocsSchema,
])

const CardValuesSchema = z.strictObject({
  ...writtenFields,
  /** A new fact's; one asked again keeps its own. */
  concept: writtenFields.concept.optional(),
  proof: z
    .array(ProofValuesSchema)
    .min(1, "a key with no proof can't be offered"),
})
type CardValues = z.infer<typeof CardValuesSchema>

const ValuesSchema = z.strictObject({
  schema: z.literal("some-ui.quickfire-values/1"),
  /** Each card is read on its own, so one's mistake hides no other's. */
  sets: z.array(
    z.strictObject({ id: z.string(), cards: z.array(z.unknown()) })
  ),
  /** Each essay's words, as `./essay` reads them. */
  essays: z.array(z.unknown()),
})

/** Words that say which choice is right, the ones a check can know. */
const TELLS =
  /\b(?:right|correct|wrong|incorrect) (?:answer|choice|one|option)\b|\banswer(?:'s| is)\b/i

/** What the routine runs and reads, which a test stands in for. */
export type Proving = {
  /** Runs `program` with `subject`'s own tools. */
  readonly run: (
    subject: "rust" | "typescript" | "react",
    program: string
  ) => Promise<{ readonly run: ProgramRun; readonly react?: string }>
  /** The page at `url` as it answers now, or why there is none. */
  readonly page: (url: string) => Promise<
    | {
        readonly ok: true
        readonly html: string
        /** Where it was in the end, since a site may send the reader on. */
        readonly at: string
      }
    | {
        readonly ok: false
        readonly why: string
        /** The site answered that it has no such page. */
        readonly isGone?: true
      }
  >
}

/** The words of a question and its code, however they are spaced. */
const askKey = (question: string, code: string | null): string =>
  JSON.stringify([
    question.trim().replace(/\s+/g, " ").toLowerCase(),
    code?.replace(/\s+/g, " ").trim() ?? null,
  ])

/** What a run did, for the model to put right. */
const didOf = (run: ProgramRun): string =>
  run.outcome === "compile-error"
    ? `it was refused, ${run.code ?? "with no code"}: ${run.stderr.slice(0, 600)}`
    : run.outcome === "prints"
      ? `it printed ${JSON.stringify(run.stdout.slice(0, 600))}`
      : `it ${run.outcome === "stopped" ? `was stopped (${run.why})` : run.outcome}: ${run.stderr.slice(0, 600)}`

/** The first error a compiler gave, in its own words. */
const firstError = (
  run: Extract<ProgramRun, { outcome: "compile-error" }>
): string =>
  "language" in run
    ? (run.diagnostics[0]?.message ?? "")
    : (/^error(?:\[E\d+\])?: (.*)$/m.exec(run.stderr)?.[1] ?? "")

/**
 * The message of the error that ended a run, or that refused it, without its class's name, the
 * line of source node prints above it or the stack below; nothing for a run
 * no error ended.
 */
export const endedSaying = (run: ProgramRun): string =>
  run.outcome === "throws"
    ? (/\n[ \t]*\^+[ \t]*\n\n?(?:[\w$ [\]]*: )?([\s\S]*?)(?=\n {4}at |\n\nNode\.js|$)/.exec(
        run.stderr
      )?.[1] ?? "")
    : run.outcome === "compile-error"
      ? firstError(run)
      : run.outcome === "panics"
        ? (/panicked at [^\n]*\n([\s\S]*?)(?=\nnote: |$)/.exec(
            run.stderr
          )?.[1] ?? "")
        : ""

type Proved =
  | {
      readonly proof: unknown
      /** What it did, for a program. */
      readonly run: Exclude<ProgramRun, { outcome: "stopped" }> | null
    }
  | { readonly problem: string }

/** One proof, made here: the run or the page it names, or why it doesn't hold. */
async function proved(
  subject: Subject,
  proof: z.infer<typeof ProofValuesSchema>,
  proving: Proving
): Promise<Proved> {
  if (proof.kind === "docs") {
    if (!PROOFS[subject].docs.includes(new URL(proof.url).host))
      return { problem: `${proof.url} isn't ${subject}'s own docs` }
    const page = await proving.page(proof.url)
    if (!page.ok)
      return {
        problem:
          page.isGone === true
            ? `${proof.url} doesn't exist: ${page.why}; correct the address`
            : `${proof.url} can't be read now: ${page.why}. That says nothing of the card, so leave it as it is`,
      }
    if (!PROOFS[subject].docs.includes(new URL(page.at).host))
      return {
        problem: `${proof.url} led to ${page.at}, which isn't ${subject}'s own docs`,
      }
    const why = quoteProblem(page.html, proof.says)
    return why === null
      ? { proof, run: null }
      : { problem: `${proof.url}: ${why}` }
  }
  const { runs } = PROOFS[subject]
  if (runs === null)
    return { problem: `${subject} is proved by its docs, not by a run` }
  const { run, react } = await proving.run(runs, proof.program)
  const isSaid =
    proof.says === undefined || endedSaying(run).includes(proof.says)
  return run.outcome !== "stopped" && expectMatches(proof.expect, run) && isSaid
    ? {
        proof: {
          kind: "run",
          program: proof.program,
          ...(react === undefined ? {} : { react }),
          run,
        },
        run,
      }
    : {
        problem: `its program doesn't do what it says (${JSON.stringify({ ...proof.expect, says: proof.says })}): ${didOf(run)}`,
      }
}

/**
 * `proved`, whatever it throws said of its own card (QP2): a tool that is
 * missing here, or a page nested deeper than the stack holds.
 */
export async function provedAlone(
  ...of: Parameters<typeof proved>
): Promise<Proved> {
  try {
    return await proved(...of)
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)
    const [, proof] = of
    return {
      problem:
        proof.kind === "docs" ? `${proof.url} can't be read: ${why}` : why,
    }
  }
}

/** What a card's words get wrong for the slot it fills. */
function slotProblems(
  card: CardValues,
  slot: CardSlot,
  met: ReadonlySet<string>,
  asked: ReadonlySet<string>,
  employers: ReadonlyArray<string>
): Array<string> {
  const problems: Array<string> = []
  if (slot.again === null) {
    if (card.concept === undefined)
      problems.push("a new fact names its concept")
    else if (met.has(card.concept.id))
      problems.push(
        `"${card.concept.id}" was asked already; choose another fact`
      )
  } else if (card.concept !== undefined) {
    problems.push(
      `it asks "${slot.again.id}" again; leave its concept out, which code fills`
    )
  }
  if (asked.has(askKey(card.question, card.code?.text ?? null)))
    problems.push("it was asked in the same words before; ask it another way")
  const shown = [card.question, ...card.choices.map(({ text }) => text)]
  if (shown.some((text) => TELLS.test(text)))
    problems.push("its question or a choice speaks of the right answer")
  const words = [
    ...shown,
    card.code?.text ?? "",
    card.concept?.name ?? "",
    ...card.choices.map(({ why }) => why),
  ]
  for (const name of new Set(
    words.flatMap((text) => employersIn(text, employers))
  ))
    problems.push(`it names ${name}, a company; a card names none`)
  return problems
}

type Made = {
  readonly files: ReadonlyArray<{ name: string; body: unknown }>
  readonly problems: ReadonlyArray<string>
}

/** One set's two files, its key first, once every card is proved. */
async function setMade(
  slot: SetSlot,
  cards: ReadonlyArray<unknown>,
  now: Date,
  context: {
    readonly proving: Proving
    readonly employers: ReadonlyArray<string>
    readonly asked: ReadonlySet<string>
  }
): Promise<Made> {
  if (cards.length !== slot.cards.length)
    return {
      files: [],
      problems: [
        `${slot.id}: write its ${slot.cards.length} cards, in the bundle's order`,
      ],
    }
  const met = new Set(slot.met.map(({ id }) => id))
  const problems: Array<string> = []
  const written: Array<object> = []
  for (const [i, body] of cards.entries()) {
    const own = slot.cards[i]
    if (own === undefined) continue
    const at = `${slot.id}, card ${i + 1}`
    const read = CardValuesSchema.safeParse(body)
    if (!read.success) {
      problems.push(
        ...issueLines(read.error, "the card").map((line) => `${at}: ${line}`)
      )
      continue
    }
    const card = read.data
    const proofs: Array<unknown> = []
    problems.push(
      ...slotProblems(card, own, met, context.asked, context.employers).map(
        (problem) => `${at}: ${problem}`
      )
    )
    if (card.concept !== undefined) met.add(card.concept.id)
    for (const proof of card.proof) {
      const made = await provedAlone(slot.topic, proof, context.proving)
      if ("problem" in made) problems.push(`${at}: ${made.problem}`)
      else proofs.push(made.proof)
    }
    const { again } = own
    written.push({
      kind: "knowledge",
      subject: slot.topic,
      level: own.level,
      question: card.question,
      ...(card.code === undefined ? {} : { code: card.code }),
      choices: card.choices,
      concept:
        again === null ? card.concept : { id: again.id, name: again.name },
      proof: proofs,
    })
  }
  if (problems.length > 0) return { files: [], problems }
  const offered = offer({ topic: slot.topic, cards: written }, now, BY)
  if (!offered.ok)
    return {
      files: [],
      problems: offered.problems.map((problem) => `${slot.id}: ${problem}`),
    }
  const files = [
    { name: keyFileName(slot.id), body: offered.key },
    { name: setFileName(slot.id), body: offered.set },
  ]
  const refused = files.flatMap(({ name, body }) => {
    const why = carriedRefusal(body)
    return why === null
      ? []
      : [
          `${name}: the mailbox would refuse it, since ${why}; write that card another way`,
        ]
  })
  return { files: refused.length === 0 ? files : [], problems: refused }
}

/** An essay's words, by the week they say they are of. */
const weekSaid = (words: unknown): unknown =>
  typeof words === "object" && words !== null && "week" in words
    ? words.week
    : undefined

export type FinishedQuickfire = Made & {
  /** The takes each essay leaves out to keep its length, for the summary. */
  readonly leftOut: ReadonlyArray<string>
}

/**
 * The files the model's `values` make for what `bundle` is owed, and every
 * problem. Each set and each essay stands alone: one that fails, or isn't
 * written, is left out with its problems and is owed again on the next run, so
 * a docs site that is down costs its own subject and no other (C3032).
 */
export async function finishQuickfire(input: {
  readonly bundle: Bundle
  readonly values: unknown
  readonly proving: Proving
  /** The public cards, which are never offered. */
  readonly published: ReadonlyArray<Published>
  readonly commit: string
  /** The day it is written. */
  readonly date: string
  /** The owner's own employers (`resumeEmployers`), added to the closed list. */
  readonly resumeEmployers: ReadonlyArray<string>
}): Promise<FinishedQuickfire> {
  const { bundle, commit, date, resumeEmployers } = input
  const parsed = ValuesSchema.safeParse(input.values)
  if (!parsed.success)
    return {
      files: [],
      problems: issueLines(parsed.error, "the values"),
      leftOut: [],
    }
  const values = parsed.data
  const files: Array<{ name: string; body: unknown }> = []
  const leftOut: Array<string> = []
  const problems = values.sets.flatMap(({ id }) =>
    bundle.sets.some((slot) => slot.id === id)
      ? []
      : [`${id}: no set of that id is owed`]
  )

  const context = {
    proving: input.proving,
    employers: [...EMPLOYERS, ...resumeEmployers],
    asked: new Set([
      ...input.published.map(({ question, code }) =>
        askKey(question, code?.text ?? null)
      ),
      ...bundle.sets.flatMap(({ cards }) =>
        cards.flatMap(({ again }) =>
          (again?.asked ?? []).map(({ question, code }) =>
            askKey(question, code)
          )
        )
      ),
    ]),
  }
  for (const slot of bundle.sets) {
    const [own, again] = values.sets.filter(({ id }) => id === slot.id)
    if (own === undefined || again !== undefined) {
      problems.push(
        `${slot.id}: ${own === undefined ? "not written" : "written twice"}`
      )
      continue
    }
    const made = await setMade(slot, own.cards, new Date(bundle.now), context)
    files.push(...made.files)
    problems.push(...made.problems)
  }
  for (const owed of bundle.essays) {
    const words = values.essays.find((each) => weekSaid(each) === owed.week)
    if (words === undefined) {
      problems.push(`${owed.week}'s essay: not written`)
      continue
    }
    const essay = quickfireEssay({ owed, words, commit, date, resumeEmployers })
    if (essay.ok) {
      files.push({ name: essay.name, body: essay.body })
      leftOut.push(...essay.leftOut)
    } else
      problems.push(...essay.problems.map((p) => `${owed.week}'s essay: ${p}`))
  }
  return { files, problems, leftOut }
}
