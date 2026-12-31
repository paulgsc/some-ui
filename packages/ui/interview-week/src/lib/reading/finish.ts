/**
 * The answers the Quickfire routine puts (paulgsc/some-ui#4697), from what the
 * model wrote and what `./owed` says is owed: each program run and each page
 * read here, by the tools that prove a card (`../quickfire/finish`), so a
 * reading says only what one of them showed beside it.
 *
 * Each answer stands alone. One that fails is left out with its problems and
 * is owed again on the next run, and so is a reflection past the night's
 * readings, which is said to wait.
 */
import { issueLines } from "@interview-week/lib/issues"
import { carriedRefusal } from "@interview-week/lib/quickfire/carried"
import type { Proving } from "@interview-week/lib/quickfire/finish"
import {
  endedSaying,
  ProofValuesSchema,
  provedAlone,
} from "@interview-week/lib/quickfire/finish"
import { SUBJECTS } from "@interview-week/lib/quickfire/set"
import type { ReadingBundle, Said } from "@interview-week/lib/reading/owed"
import {
  answerFileName,
  isReflection,
  READINGS_A_NIGHT,
} from "@interview-week/lib/reading/owed"
import type { ReadingBlock } from "@interview-week/lib/reading/page"
import {
  READING_SCHEMA,
  ReadingAnswerSchema,
  ReadingLineSchema,
  WordBlockSchema,
} from "@interview-week/lib/reading/page"
import { TextSchema } from "@interview-week/lib/week"
import { z } from "zod"

/** A reading's most words, its programs and quotes left out: a few minutes. Policy (C771). */
const WORDS_MOST = 900
/** A program's most lines and columns, so it is read whole. Policy (C771). */
const CODE_MOST = { lines: 40, columns: 80 } as const

const [RunValuesSchema, DocsValuesSchema] = ProofValuesSchema.options
const subject = z.enum(SUBJECTS)

const BlockValuesSchema = z.discriminatedUnion("kind", [
  ...WordBlockSchema.options,
  z.strictObject({
    kind: z.literal("code"),
    subject,
    /** The whole program, what it does and, where a proof needs it, the error's words (`RunValuesSchema`). */
    text: TextSchema,
    expect: z.unknown(),
    says: z.unknown().optional(),
  }),
  z.strictObject({
    kind: z.literal("source"),
    subject,
    ...DocsValuesSchema.omit({ kind: true }).shape,
  }),
])
type BlockValues = z.infer<typeof BlockValuesSchema>

const about = ReadingLineSchema
const note = z.string()
const AnswerValuesSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    note,
    outcome: z.literal("written"),
    about,
    page: z.strictObject({
      title: ReadingLineSchema,
      covers: ReadingLineSchema,
      blocks: z.array(BlockValuesSchema).min(1),
    }),
  }),
  z.strictObject({
    note,
    outcome: z.literal("refused"),
    about,
    why: ReadingLineSchema,
  }),
  z.strictObject({ note, outcome: z.literal("none") }),
])
type AnswerValues = z.infer<typeof AnswerValuesSchema>

const ValuesSchema = z.strictObject({
  schema: z.literal("some-ui.reading-values/1"),
  /** Each is read on its own, so one's mistake hides no other's. */
  answers: z.array(z.unknown()),
})

type Made<T> =
  | { readonly ok: true; readonly made: T }
  | { readonly ok: false; readonly problems: ReadonlyArray<string> }

const no = (...problems: ReadonlyArray<string>): Made<never> => ({
  ok: false,
  problems,
})

async function blockMade(
  block: BlockValues,
  proving: Proving
): Promise<Made<ReadingBlock>> {
  if (block.kind === "code") {
    const lines = block.text.split("\n")
    if (
      lines.length > CODE_MOST.lines ||
      lines.some((line) => line.length > CODE_MOST.columns)
    )
      return no(
        `a program is at most ${CODE_MOST.lines} lines of ${CODE_MOST.columns} characters`
      )
    const proof = RunValuesSchema.safeParse({
      kind: "run",
      program: block.text,
      expect: block.expect,
      ...(block.says === undefined ? {} : { says: block.says }),
    })
    if (!proof.success) return no(...issueLines(proof.error, "the program"))
    const ran = await provedAlone(block.subject, proof.data, proving)
    if ("problem" in ran) return no(ran.problem)
    if (ran.run === null) return no("its program wasn't run")
    const { run } = ran
    return {
      ok: true,
      made: {
        kind: "code",
        language: block.subject === "rust" ? "rust" : "typescript",
        text: block.text,
        outcome: run.outcome,
        output:
          run.outcome === "prints"
            ? run.stdout
            : run.outcome === "compile-error" && run.code !== null
              ? `${run.code}: ${endedSaying(run)}`
              : endedSaying(run),
      },
    }
  }
  if (block.kind !== "source") return { ok: true, made: block }
  const { subject: of, kind, ...page } = block
  const read = await provedAlone(of, { kind: "docs", ...page }, proving)
  return "problem" in read
    ? no(read.problem)
    : { ok: true, made: { kind, ...page } }
}

/** The words a reader reads, beside programs and quotes. */
const wordsIn = (blocks: ReadonlyArray<BlockValues>): number =>
  blocks
    .flatMap((block) =>
      block.kind === "code" || block.kind === "source"
        ? []
        : "term" in block
          ? [block.term, block.text]
          : [block.text]
    )
    .join(" ")
    .split(/\s+/).length

async function pageMade(
  page: Extract<AnswerValues, { outcome: "written" }>["page"],
  proving: Proving
): Promise<Made<object>> {
  const { blocks } = page
  const problems: Array<string> = []
  if (!blocks.some(({ kind }) => kind === "code" || kind === "source"))
    problems.push("nothing in it is settled by a program or a page")
  const words = wordsIn(blocks)
  if (words > WORDS_MOST)
    problems.push(`it is ${words} words; a reading is at most ${WORDS_MOST}`)
  const made: Array<ReadingBlock> = []
  for (const [i, block] of blocks.entries()) {
    const one = await blockMade(block, proving)
    if (one.ok) made.push(one.made)
    else
      problems.push(...one.problems.map((why) => `its block ${i + 1}: ${why}`))
  }
  return problems.length > 0
    ? no(...problems)
    : { ok: true, made: { ...page, blocks: made } }
}

/** The file that answers `said`, or why it can't be put. */
async function answerMade(
  said: Said,
  values: AnswerValues,
  at: string,
  proving: Proving
): Promise<Made<{ name: string; body: unknown }>> {
  const page =
    values.outcome === "written" ? await pageMade(values.page, proving) : null
  if (page?.ok === false) return page
  const body = ReadingAnswerSchema.safeParse({
    ...values,
    schema: READING_SCHEMA,
    ref: said.ref,
    at,
    ...(page === null ? {} : { page: page.made }),
  })
  if (!body.success) return no(...issueLines(body.error, "the answer"))
  const why = carriedRefusal(body.data)
  return why === null
    ? { ok: true, made: { name: answerFileName(said.note), body: body.data } }
    : no(`the mailbox would refuse it, since ${why}; write it another way`)
}

const noteSaid = (answer: unknown): unknown =>
  typeof answer === "object" && answer !== null && "note" in answer
    ? answer.note
    : undefined

export type FinishedReadings = {
  readonly files: ReadonlyArray<{ name: string; body: unknown }>
  readonly problems: ReadonlyArray<string>
  /** Reflections left for the next run, the night's readings being written. */
  readonly waiting: ReadonlyArray<string>
}

export async function finishReadings(input: {
  readonly bundle: ReadingBundle
  readonly values: unknown
  readonly proving: Proving
}): Promise<FinishedReadings> {
  const { bundle, proving } = input
  const parsed = ValuesSchema.safeParse(input.values)
  if (!parsed.success)
    return {
      files: [],
      problems: issueLines(parsed.error, "the values"),
      waiting: [],
    }
  const { answers } = parsed.data
  const files: Array<{ name: string; body: unknown }> = bundle.unheard.map(
    (body) => ({ name: answerFileName(body.note), body })
  )
  const given = [...bundle.reflections, ...bundle.reasons]
  const problems = answers.flatMap((answer) =>
    given.some((said) => said.note === noteSaid(answer))
      ? []
      : [`${String(noteSaid(answer))}: nothing of that note is owed`]
  )
  const waiting: Array<string> = []
  let readings = 0
  for (const said of given) {
    const [own, again] = answers.filter(
      (answer) => noteSaid(answer) === said.note
    )
    if (again !== undefined) {
      problems.push(`${said.note}: answered twice`)
      continue
    }
    if (own === undefined) {
      // A reason owes one only when it asks.
      if (!isReflection(said.ref)) continue
      if (readings >= READINGS_A_NIGHT) waiting.push(said.note)
      else problems.push(`${said.note}: not answered`)
      continue
    }
    const read = AnswerValuesSchema.safeParse(own)
    if (!read.success) {
      problems.push(
        ...issueLines(read.error, "the answer").map(
          (line) => `${said.note}: ${line}`
        )
      )
      continue
    }
    const values = read.data
    if (values.outcome === "written") {
      readings += 1
      if (readings > READINGS_A_NIGHT) {
        problems.push(
          `${said.note}: a run writes at most ${READINGS_A_NIGHT} readings; leave this one out, and the next run takes it`
        )
        continue
      }
    }
    const made = await answerMade(said, values, bundle.now, proving)
    if (made.ok) files.push(made.made)
    else problems.push(...made.problems.map((why) => `${said.note}: ${why}`))
  }
  return { files, problems, waiting }
}
