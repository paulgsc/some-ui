/**
 * Reviews an essay's script before it is voiced (#4291, C2985): fresh
 * listeners hear all of it, a quarter of it, or nothing, and answer the
 * plan's questions; markers score them, and read the whole for what repeats,
 * overloads or doesn't earn its place. `docs/conversation-essays.md`, "The
 * review", is the method, and `@some-ui/video-render`'s `essay-review` reads
 * what they said.
 *
 *   pnpm --filter www review:essay --plan <plan.json> --script <script.json> --out <review.json> --listener <model> --marker <model> [--openings <openings.json>] [--heard <dir>]
 *
 * - `--plan` is `EssayReviewPlanSchema`: the goal, what the essay sets out to
 *   do, and the questions with their facts, written before the script.
 * - `--listener` and `--marker` are models `claude --model` takes: a small
 *   one listens, a larger one marks.
 * - `--openings` is the openings the owner has judged, fetched from Drive
 *   (`podcast/reference/openings.json`), for a plan whose audience is strangers: viewers read the script's among them
 *   first (`./review-panel`), and a run they can't judge stops there.
 * - `--heard` holds `<take>.heard.json` for each take of the owner's the
 *   script plays, for a span that shows no words of its own.
 *
 * Each listener is its own run of `claude` with no tools, settings or
 * project instructions, started in an empty folder, so nothing of this
 * repository reaches it: a listener who knows the project isn't one.
 */
import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as pause } from "node:timers/promises"
import { parseArgs, promisify } from "node:util"

import {
  ESSAY_PANEL_POLICY,
  ESSAY_REVIEW_POLICY,
  ESSAY_REVIEW_SCHEMA,
  EssayReviewPlanSchema,
  firstMinute,
  JudgedOpeningsSchema,
  linesOfShare,
  openingProblem,
  SCRIPT_MARKS,
  readHeard,
  reviewedSpeech,
  SHARES,
  sheetScores,
  spanWords,
  stretchProblems,
} from "@some-ui/video-render"
import type {
  EssayReview,
  EssayReviewPlan,
  ReviewedLine,
  Share,
} from "@some-ui/video-render"
import { z } from "zod"

import { fail, here, runCommand } from "./command"
import { HeardSchema, readAs, ScriptSchema } from "./conversation-script-schema"
import { spokenOf } from "./review-gate"
import { panelOf } from "./review-panel"

const { values } = parseArgs({
  options: {
    plan: { type: "string" },
    script: { type: "string" },
    out: { type: "string" },
    listener: { type: "string" },
    marker: { type: "string" },
    openings: { type: "string" },
    heard: { type: "string" },
  },
})

/** How the listeners are run. */
const RUNS = {
  atOnce: 12,
  tries: 3,
  timeoutMs: 400_000,
  restMs: 5_000,
} as const

const LISTENER =
  "You are an ordinary person taking part in a listening test. You know everyday things, but nothing about the subject except what you are given. Be honest about what you don't know."
const MARKER =
  "You are a careful, plain-spoken reader. You mark strictly and evenly, and you flag what truly bothers you and no more."

type Asker = (
  who: keyof EssayReview["models"],
  prompt: string
) => Promise<string>

/** Asks a fresh model, `RUNS.atOnce` at a time, from the empty folder `cwd`. */
function asker(models: EssayReview["models"], cwd: string): Asker {
  let running = 0
  const waiting: Array<() => void> = []
  const once = promisify(execFile)
  return async (who, prompt) => {
    if (running >= RUNS.atOnce)
      await new Promise<void>((go) => waiting.push(go))
    else running += 1
    try {
      const run = once(
        "claude",
        [
          "-p",
          "--model",
          models[who],
          "--tools",
          "",
          "--strict-mcp-config",
          "--setting-sources",
          "",
          "--no-session-persistence",
          "--system-prompt",
          who === "marker" ? MARKER : LISTENER,
        ],
        { cwd, timeout: RUNS.timeoutMs, maxBuffer: 16 * 1024 * 1024 }
      )
      // A child gone before it reads its prompt is told by its exit, below.
      run.child.stdin?.on("error", () => undefined)
      run.child.stdin?.end(prompt)
      return (await run).stdout.trim()
    } finally {
      // The place goes to the next in line, or is given back.
      const next = waiting.shift()
      if (next === undefined) running -= 1
      else next()
    }
  }
}

/** What `claude` prints when it can't run, which it says on stdout. */
const Said = z.object({ stdout: z.string().trim().min(1) })

/** Asks until the answer reads as `schema`, at most `RUNS.tries` times. */
async function answer<T>(
  ask: () => Promise<string>,
  schema: z.ZodType<T>,
  what: string
): Promise<T> {
  let why = ""
  for (let i = 0; i < RUNS.tries; i++) {
    if (i > 0) await pause(RUNS.restMs * i)
    try {
      const said = await ask()
      const json = /\{[\s\S]*\}/u.exec(said)?.[0] ?? said
      return schema.parse(JSON.parse(json))
    } catch (error) {
      const said = Said.safeParse(error)
      why = said.success
        ? said.data.stdout
        : error instanceof Error
          ? error.message
          : String(error)
    }
  }
  return fail([
    `${what}: no answer that can be read, after ${String(RUNS.tries)} tries: ${why}`,
  ])
}

const Sheet = z.object({ answer: z.string().min(1) })

const numbered = (rows: ReadonlyArray<string>): string =>
  rows.map((row, i) => `${String(i + 1)}. ${row}`).join("\n")

const spoken = (lines: ReadonlyArray<ReviewedLine>): string =>
  lines.map((l) => `${String(l.n)}. ${l.words}`).join("\n")

/** What a listener who heard `lines` (null: nothing) answers, scored by a marker who isn't told what they heard. */
async function sheet(
  ask: Asker,
  plan: EssayReviewPlan,
  lines: ReadonlyArray<ReviewedLine> | null
): Promise<Array<number>> {
  const questions = numbered(plan.questions.map((q) => q.ask))
  const { answer: answers } = await answer(
    () =>
      ask(
        "listener",
        [
          lines === null
            ? "You have heard nothing about this. Answer from what you already know."
            : `This is what you heard, as text. It may be the whole of something or only a part.\n\n<heard>\n${spoken(lines)}\n</heard>`,
          `The setting: ${plan.setting}`,
          `Answer each question in one to four plain sentences. Be specific. If you don't know, write "I don't know", and don't guess at names.\n\n${questions}`,
          'Reply with only JSON: {"answer": "every answer, numbered, in one string"}',
        ].join("\n\n")
      ),
    Sheet,
    "a listener"
  )
  const key = plan.questions
    .map(
      (q, i) =>
        `Question ${String(i + 1)}: ${q.ask}\n${q.facts.map((f, k) => `  fact ${String(k + 1)}: ${f}`).join("\n")}`
    )
    .join("\n")
  const { stated } = await answer(
    () =>
      ask(
        "marker",
        `For each question, list which numbered facts the answer sheet states. The same meaning is enough. Ignore anything else.\n\n<key>\n${key}\n</key>\n\n<sheet>\n${answers}\n</sheet>\n\nReply with only JSON: {"stated": [[fact numbers for question 1], [for question 2], ...]}, ${String(plan.questions.length)} lists, [] for none.`
      ),
    z.object({
      stated: z.array(z.array(z.number())).length(plan.questions.length),
    }),
    "a marker of answers"
  )
  return sheetScores(plan, stated)
}

const MarksSchema = z.object({
  marks: z.array(
    z
      .object({
        mark: z.enum(SCRIPT_MARKS),
        from: z.number().int(),
        to: z.number().int(),
        says: z.string(),
      })
      .refine((m) => m.from <= m.to)
  ),
})

const MARKING = `Go through this script once, in order, as if hearing it. Line numbers are at the left. Flag stretches of lines, each with one short note:
- "repeat": it says again what was already said, and adds nothing. Don't flag saying something again where that helps a listener keep it.
- "too-much": it pours out more new things than a listener could hold, with no pause and nothing small to keep. In the note, write the one short sentence they could keep.
- "about-itself": spoken facts about the piece's own making or labelling (names of voices, versions, repositories, file names, dates, who made it) that a listener does nothing with.
- "off-topic": it leaves the subject.
- "unneeded": a listener could lose it without being less able to do anything the piece sets out to do.
A line can have more than one flag. Reply with only JSON: {"marks": [{"mark": "...", "from": n, "to": n, "says": "..."}]}, [] for none.`

/** What the script speaks, line by line; a span's words are those it shows, or its take's. */
async function linesOf(script: string): Promise<Array<ReviewedLine>> {
  const lines: Array<ReviewedLine> = []
  for (const row of (await readAs(ScriptSchema, here(script))).turns) {
    if ("chapter" in row) continue
    let words = row.who === "mo" ? row.shown : row.said
    if (row.who === "mo" && words === undefined) {
      if (values.heard === undefined)
        fail([
          `${String(row.n)}: it plays ${row.take} and shows no words: say where the take's hearing is, --heard`,
        ])
      const file = join(here(values.heard), `${row.take}.heard.json`)
      words = spanWords((await readAs(HeardSchema, file)).words, row)
        .map((w) => w.text.trim())
        .join(" ")
    }
    lines.push({ n: row.n, spoken: spokenOf(row), words: words ?? "" })
  }
  return lines
}

/** The answers in a review of any version. */
const AnswersSchema = z.object({
  findings: z.array(z.object({ answer: z.unknown() })),
})

async function main(): Promise<void> {
  const { plan: planFile, script, out, listener, marker, openings } = values
  if (
    planFile === undefined ||
    script === undefined ||
    out === undefined ||
    listener === undefined ||
    marker === undefined
  )
    fail([
      "usage: review:essay --plan <plan.json> --script <script.json> --out <review.json> --listener <model> --marker <model> [--openings <openings.json>] [--heard <dir>]",
    ])
  const plan = await readAs(EssayReviewPlanSchema, here(planFile))
  if (plan.audience === "strangers" && openings === undefined)
    fail([
      "it is for strangers, so viewers read its opening among ones the owner has judged: fetch podcast/reference/openings.json from Drive and pass it, --openings",
    ])
  const lines = await linesOf(script)
  const outOfOrder = lines.filter((l, i) => i > 0 && l.n <= lines[i - 1].n)
  if (outOfOrder.length > 0)
    fail(
      outOfOrder.map(
        (l) => `line ${String(l.n)}: number the lines upwards, each once`
      )
    )
  // Answers are somebody's work: a second review goes beside them.
  if (
    existsSync(here(out)) &&
    (await readAs(AnswersSchema, here(out))).findings.some(
      (f) => f.answer !== null
    )
  )
    fail([`${out} holds answers already: name another file for this review`])
  const models = { listener, marker, viewer: ESSAY_PANEL_POLICY.model }
  const empty = await mkdtemp(join(tmpdir(), "essay-review-"))
  try {
    const ask = asker(models, empty)
    const panel =
      plan.audience === "owner" || openings === undefined
        ? null
        : await panelOf(
            (prompt, schema) =>
              answer(() => ask("viewer", prompt), schema, "a viewer"),
            lines.map((l) => l.words).join(" "),
            (await readAs(JudgedOpeningsSchema, here(openings))).openings
          )
    const stopped = panel === null ? null : openingProblem(panel)
    if (panel !== null && stopped !== null)
      fail([stopped, ...stretchProblems(panel)])
    const each = <T>(make: () => Promise<T>): Promise<Array<T>> =>
      Promise.all(
        Array.from({ length: ESSAY_REVIEW_POLICY.listeners }, () => make())
      )
    const sheetsOf = (of: Share): Promise<Array<Array<number>>> =>
      each(() => sheet(ask, plan, linesOfShare(lines, of)))
    const [nothing, shares, marks, purposes, kept] = await Promise.all([
      each(() => sheet(ask, plan, null)),
      Promise.all(SHARES.map(sheetsOf)),
      each(async () => {
        const prompt = `${MARKING}\n\n<script>\n${spoken(lines)}\n</script>`
        return (
          await answer(() => ask("marker", prompt), MarksSchema, "a marker")
        ).marks
      }),
      each(async () => {
        const { purpose } = await answer(
          () =>
            ask(
              "listener",
              `Someone hears only the first minute of something:\n\n<heard>\n${spoken(firstMinute(lines))}\n</heard>\n\nReply with only JSON: {"purpose": "in one sentence, what it is for (to teach, inform, entertain, tell a story or give an opinion) and what you expect to have by its end"}`
            ),
          z.object({ purpose: z.string().min(1) }),
          "a listener of the first minute"
        )
        const { same } = await answer(
          () =>
            ask(
              "marker",
              `A piece was made for this goal:\n${plan.goal}\n\nAfter one minute, a listener took it to be for this:\n${purpose}\n\nWould someone who wants the goal know from that minute that this is the piece for it? Reply with only JSON: {"same": true or false}`
            ),
          z.object({ same: z.boolean() }),
          "a marker of the purpose"
        )
        return { heardAs: purpose, isGoal: same }
      }),
      each(async () => {
        const { kept: rows } = await answer(
          () =>
            ask(
              "marker",
              `<script>\n${spoken(lines)}\n</script>\n\nThis piece set out to do these things:\n${numbered(plan.promises)}\n\nFor each, did it fully do so? Reply with only JSON: {"kept": [true or false, ...]}, ${String(plan.promises.length)} of them, false for only partly.`
            ),
          z.object({ kept: z.array(z.boolean()).length(plan.promises.length) }),
          "a marker of what it set out to do"
        )
        return rows
      }),
    ])
    const [whole, start, middle, end] = shares
    const read = readHeard(plan, lines, {
      sheets: { nothing, whole, start, middle, end },
      marks,
      purposes,
      kept,
    })
    const review: EssayReview = {
      schema: ESSAY_REVIEW_SCHEMA,
      goal: plan.goal,
      at: new Date().toISOString(),
      audience: plan.audience,
      models,
      lines: reviewedSpeech(lines),
      panel,
      ...read,
      findings: [
        ...read.findings,
        ...(panel === null ? [] : stretchProblems(panel)).map((says) => ({
          kind: "stretch" as const,
          lines: null,
          says,
          answer: null,
        })),
      ],
    }
    await writeFile(here(out), `${JSON.stringify(review, null, 1)}\n`)
    const { scores, rent, findings } = review
    console.log(
      `heard nothing ${scores.nothing.toFixed(2)}, all of it ${scores.whole.toFixed(2)}`
    )
    for (const of of ["start", "middle", "end"] as const)
      console.log(
        `the ${of} quarter: ${scores[of].toFixed(2)}, rent ${rent[of]?.toFixed(2) ?? "unknown"}`
      )
    for (const f of findings)
      console.log(
        `${f.kind}${f.lines === null ? "" : ` ${f.lines.join("-")}`}: ${f.says}`
      )
    console.log(
      `wrote ${out}: ${String(findings.length)} findings to answer (cut, changed or kept, and why)`
    )
  } finally {
    await rm(empty, { recursive: true, force: true })
  }
}

await runCommand(main)
