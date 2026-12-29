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
 */
import { issueLines } from "@interview-week/lib/issues"
import { EMPLOYERS, employersIn } from "@interview-week/lib/monday/employers"
import { carriedRefusal } from "@interview-week/lib/quickfire/carried"
import { quickfireEssay } from "@interview-week/lib/quickfire/essay"
import type { QuickfireEssay } from "@interview-week/lib/quickfire/essay"
import {
  DocsSchema,
  offer,
  PROOFS,
  writtenFields,
} from "@interview-week/lib/quickfire/key"
import { pageSays } from "@interview-week/lib/quickfire/page"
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

const CardValuesSchema = z.strictObject({
  ...writtenFields,
  /** A new fact's; one asked again keeps its own. */
  concept: writtenFields.concept.optional(),
  proof: z
    .array(
      z.discriminatedUnion("kind", [
        z
          .strictObject({
            kind: z.literal("run"),
            program: TextSchema,
            /** What it does, which the run has to show. */
            expect: z.union([RustExpectSchema, TypeScriptExpectSchema]),
            /** For one that throws or panics, some of its error's message, since any mistake throws. */
            says: TextSchema.min(
              SAYS_LEAST,
              `says is at least ${SAYS_LEAST} characters of the error's message, without its class's name`
            ).optional(),
          })
          .refine(
            ({ expect, says }) =>
              ["throws", "panics"].includes(expect.outcome) ===
              (says !== undefined),
            "says is what a program that throws or panics says as it ends: write it there, and only there"
          ),
        DocsSchema,
      ])
    )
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
  readonly page: (
    url: string
  ) => Promise<
    | { readonly ok: true; readonly html: string }
    | { readonly ok: false; readonly why: string }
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

/**
 * The message of the error that ended a run, without its class's name, the
 * line of source node prints above it or the stack below; nothing for a run
 * no error ended.
 */
const endedSaying = (run: ProgramRun): string =>
  run.outcome === "throws"
    ? (/\n[ \t]*\^+[ \t]*\n\n?(?:[\w$ [\]]*: )?([\s\S]*?)(?=\n {4}at |\n\nNode\.js|$)/.exec(
        run.stderr
      )?.[1] ?? "")
    : run.outcome === "panics"
      ? (/panicked at [^\n]*\n([\s\S]*?)(?=\nnote: |$)/.exec(run.stderr)?.[1] ??
        "")
      : ""

type Proved = { readonly proof: unknown } | { readonly problem: string }

/** One proof, made here: the run or the page it names, or why it doesn't hold. */
async function proved(
  subject: Subject,
  proof: CardValues["proof"][number],
  proving: Proving
): Promise<Proved> {
  if (proof.kind === "docs") {
    if (!PROOFS[subject].docs.includes(new URL(proof.url).host))
      return { problem: `${proof.url} isn't ${subject}'s own docs` }
    const page = await proving.page(proof.url)
    if (!page.ok) return { problem: `${proof.url} can't be read: ${page.why}` }
    return pageSays(page.html, proof.says)
      ? { proof }
      : { problem: `${proof.url} doesn't say "${proof.says}"` }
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
      }
    : {
        problem: `its program doesn't do what it says (${JSON.stringify({ ...proof.expect, says: proof.says })}): ${didOf(run)}`,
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
      const made = await proved(slot.topic, proof, context.proving)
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
  return {
    files,
    problems: files.flatMap(({ name, body }) => {
      const why = carriedRefusal(body)
      return why === null
        ? []
        : [
            `${name}: the mailbox would refuse it, since ${why}; write that card another way`,
          ]
    }),
  }
}

const inOrder = (ids: ReadonlyArray<string>): string => ids.join(", ") || "none"

/** The files the model's `values` make for what `bundle` is owed, or every problem. */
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
}): Promise<
  | {
      readonly ok: true
      readonly files: ReadonlyArray<{ name: string; body: unknown }>
      /** The takes each essay leaves out to keep its length, for the summary. */
      readonly leftOut: ReadonlyArray<string>
    }
  | { readonly ok: false; readonly problems: ReadonlyArray<string> }
> {
  const { bundle, commit, date, resumeEmployers } = input
  const parsed = ValuesSchema.safeParse(input.values)
  if (!parsed.success)
    return { ok: false, problems: issueLines(parsed.error, "the values") }
  const values = parsed.data
  const problems: Array<string> = []
  const files: Array<{ name: string; body: unknown }> = []
  const leftOut: Array<string> = []

  const wanted = inOrder(bundle.sets.map(({ id }) => id))
  if (inOrder(values.sets.map(({ id }) => id)) !== wanted)
    problems.push(`sets: write each set owed once, in order: ${wanted}`)
  if (values.essays.length !== bundle.essays.length)
    problems.push(`essays: ${bundle.essays.length} owed, in the bundle's order`)
  if (problems.length > 0) return { ok: false, problems }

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
  for (const [i, slot] of bundle.sets.entries()) {
    const made = await setMade(
      slot,
      values.sets[i]?.cards ?? [],
      new Date(bundle.now),
      context
    )
    files.push(...made.files)
    problems.push(...made.problems)
  }
  for (const [i, owed] of bundle.essays.entries()) {
    const essay: QuickfireEssay = quickfireEssay({
      owed,
      words: values.essays[i],
      commit,
      date,
      resumeEmployers,
    })
    if (essay.ok) {
      files.push({ name: essay.name, body: essay.body })
      leftOut.push(...essay.leftOut)
    } else problems.push(...essay.problems.map((p) => `${owed.week}: ${p}`))
  }
  return problems.length === 0
    ? { ok: true, files, leftOut }
    : { ok: false, problems }
}
