/**
 * The interview week's Monday routine (IW4, paulgsc/some-ui#2935): `pull`,
 * `prepare`, `finish` and `put`. `ROUTINE.md` says when each runs; the model
 * only writes the values file between `prepare` and `finish`.
 */
import { execFileSync } from "node:child_process"
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { Prepared } from "@interview-week/lib/monday/bundle"
import {
  ESSAY_FILE,
  prepare,
  STEP_FILE,
  stepOutcome,
  WEEK_FILE,
} from "@interview-week/lib/monday/bundle"
import type { Doc } from "@interview-week/lib/monday/corpus"
import {
  callsOf,
  docsOf,
  epicsOf,
  invariantsOf,
} from "@interview-week/lib/monday/corpus"
import {
  RESUME_DATA,
  resumeEmployers,
} from "@interview-week/lib/monday/employers"
import { finish } from "@interview-week/lib/monday/finish"
import { factsWindow } from "@interview-week/lib/monday/window"
import { pacificDay } from "@some-ui/core-utils"
import { callsInTree } from "@some-ui/eslint-kit/calls"
import type { Call } from "@some-ui/eslint-kit/calls"
import type { Parsed, Rehearsal } from "@some-ui/job-desk"
import {
  applicationsOf,
  BRIEF_PREFIX,
  parseDecisions,
  parseJobBrief,
  parseMailEvent,
  rehearsalsOwed,
  unnamedIn,
} from "@some-ui/job-desk"
import type { Listed, Mailbox } from "@some-ui/video-render/node"
import {
  fail,
  get,
  jsonFilesIn,
  jsonText,
  list,
  mailboxFromEnv,
  readJson,
} from "@some-ui/video-render/node"
import { z } from "zod"

import { remadeBundle, root, routineCommand, writeOut } from "./routine"

/** The folder the jobs record's files are pulled into, beside `brief`. */
const JOBS = "jobs"

/** Home's Jobs index, of which the mailbox keeps only the latest: it says what I recorded on the phone (#4295). */
const JOBS_INDEX = /^index-jobs-\d{8}T\d{9}Z\.json$/

/** Home's Jobs index, or `null` when there is none; listed again, once, when home puts a newer one in between. */
async function jobsIndex(mailbox: Mailbox): Promise<unknown> {
  const read = async (): Promise<unknown> => {
    const item = (await list(mailbox, "index")).find((one) =>
      JOBS_INDEX.test(one.name)
    )
    return item === undefined ? null : get(mailbox, "index", item)
  }
  // Ignored: the one listed went as a newer came, so the listing is read again, and a second failure is thrown.
  return read().catch(() => read())
}

/**
 * `brief`'s interview weeks, steps' sessions and essays (an essay's `next`
 * feeds the week's opening, IW10); the jobs record a step's session is owed
 * from (#3844): `brief`'s decks, the `outcome` folder, home's Jobs index, and
 * each decisions file the index doesn't name yet; and the command that reads the last week's epics.
 */
async function pull(dir: string): Promise<void> {
  const mailbox = mailboxFromEnv()
  await mkdir(join(dir, "brief"), { recursive: true })
  await mkdir(join(dir, JOBS, "brief"), { recursive: true })
  let count = 0
  let jobs = 0
  for (const item of await list(mailbox, "brief")) {
    const ours =
      WEEK_FILE.test(item.name) ||
      STEP_FILE.test(item.name) ||
      ESSAY_FILE.test(item.name)
    const deck = item.name.startsWith(BRIEF_PREFIX)
    if (!ours && !deck) continue
    await writeFile(
      join(dir, ours ? "brief" : join(JOBS, "brief"), item.name),
      jsonText(await get(mailbox, "brief", item))
    )
    if (ours) count += 1
    else jobs += 1
  }
  /** `folder`'s `item`, kept under `<run>/jobs`. */
  const keep = async (folder: string, item: Listed): Promise<void> => {
    await writeFile(
      join(dir, JOBS, folder, item.name),
      jsonText(await get(mailbox, folder, item))
    )
    jobs += 1
  }
  await mkdir(join(dir, JOBS, "outcome"), { recursive: true })
  await mkdir(join(dir, JOBS, "decisions"), { recursive: true })
  for (const item of await list(mailbox, "outcome")) {
    if (item.name.endsWith(".json")) await keep("outcome", item)
  }
  const said = await jobsIndex(mailbox)
  if (said !== null) {
    await writeFile(join(dir, JOBS, "index.json"), jsonText(said))
    jobs += 1
  }
  const decisions = await list(mailbox, "decisions")
  const archived = await list(mailbox, "decisions", "archived")
  const names = [...archived, ...decisions].map((item) => item.name)
  await writeFile(join(dir, JOBS, "decisions.json"), jsonText(names))
  const unnamed = new Set(unnamedIn(said, names))
  for (const item of decisions) {
    if (unnamed.has(item.name)) await keep("decisions", item)
  }
  const { from, to } = factsWindow(pacificDay(new Date()))
  console.log(
    [
      `pulled ${count} interview weeks, steps' sessions and essays, and ${jobs} files of the jobs record`,
      "now read the epics that moved and the pull requests merged in the last week:",
      `pnpm --filter @some-ui/video-render render call-facts --from ${from} --to ${to} > ${join(dir, "facts.json")}`,
    ].join("\n")
  )
}

const FactsSchema = z.looseObject({
  pulls: z.array(
    z.looseObject({
      repo: z.enum(["some-ui", "server"]),
      number: z.number(),
      title: z.string(),
    })
  ),
  epics: z.array(
    z.looseObject({
      repo: z.enum(["some-ui", "server"]),
      number: z.number(),
      title: z.string(),
      why: z.string().nullable().default(null),
      whereWeAre: z.string().nullable(),
    })
  ),
})

/** Every tracked markdown file of the checkout, by its path. */
async function markdown(top: string): Promise<Array<Doc>> {
  const paths = execFileSync("git", ["-C", top, "ls-files", "-z", "*.md"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter((p) => p !== "" && !p.includes("node_modules/"))
    .sort()
  return Promise.all(
    paths.map(async (path) => ({
      path,
      text: await readFile(join(top, path), "utf8"),
    }))
  )
}

/** The calls record in the checkout at `top`, through its one loader. */
function recordIn(top: string): ReadonlyArray<Call> {
  const record = callsInTree(top)
  if (record.layout === "none")
    return fail([`${top} holds no calls record: run from some-ui's main`])
  if (record.calls === null)
    return fail([
      `the calls record in ${top} can't be read: pnpm check:calls says why`,
    ])
  return record.calls
}

/** Every file of `folder` that `parse` reads, by name; one it can't read is said and left out. */
async function readable<T>(
  folder: string,
  parse: (raw: string) => Parsed<T>
): Promise<Array<{ name: string; file: T }>> {
  const names = await readdir(folder).catch((): Array<string> => {
    // Ignored: a folder `pull` never made holds nothing.
    return []
  })
  const files: Array<{ name: string; file: T }> = []
  for (const name of names.filter((n) => n.endsWith(".json")).sort()) {
    const parsed = parse(await readFile(join(folder, name), "utf8"))
    if (parsed.ok) files.push({ name, file: parsed.value })
    else console.error(`left out ${join(folder, name)}: ${parsed.problem}`)
  }
  return files
}

/**
 * The real steps owed a session on `now`'s day (#3844), from the jobs record
 * `pull` copied, less those whose session `brief` already holds.
 */
async function rehearsalsIn(
  dir: string,
  now: Date,
  brief: ReadonlyArray<{ readonly name: string }>
): Promise<ReadonlyArray<Rehearsal>> {
  const at = join(dir, JOBS)
  const decks = await readable(join(at, "brief"), parseJobBrief)
  const read = applicationsOf({
    index: await readJson(join(at, "index.json")).catch(() => {
      // Ignored: `pull` found none, which is said just below.
      return null
    }),
    names: z
      .array(z.string())
      .parse(await readJson(join(at, "decisions.json"))),
    files: await readable(join(at, "decisions"), parseDecisions),
  })
  if (!read.ok) {
    console.error(`no step's session this run: ${read.problem}`)
    return []
  }
  return rehearsalsOwed({
    mail: (await readable(join(at, "outcome"), parseMailEvent)).map(
      (f) => f.file
    ),
    recorded: read.value.recorded,
    since: read.value.since,
    held: decks.map((d) => d.name),
    briefs: decks,
    today: pacificDay(now),
    rehearsed: new Set(brief.flatMap(({ name }) => stepOutcome(name) ?? [])),
  }).owed
}

/** What `prepare` makes of the run's folder and the checkout at `now`. */
async function preparedIn(dir: string, now: Date): Promise<Prepared> {
  const facts = FactsSchema.safeParse(
    await readJson(join(dir, "facts.json")).catch(() => {
      // Ignored: a missing or unreadable file is refused just below, saying which command writes it.
      return null
    })
  )
  if (!facts.success) {
    fail([
      `${join(dir, "facts.json")} isn't render call-facts' output: run the command pull printed`,
    ])
  }
  const top = root()
  const docs = await markdown(top)
  const brief = await jsonFilesIn(join(dir, "brief"))
  return prepare({
    now,
    // The body of work is the checkout's: a ready answer's sources are read at this commit.
    commit: execFileSync("git", ["-C", top, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim(),
    brief,
    rehearsals: await rehearsalsIn(dir, now, brief),
    corpus: {
      calls: callsOf(recordIn(top)),
      epics: epicsOf(facts.data.epics),
      docs: docsOf(docs),
      invariants: invariantsOf(docs),
      pulls: facts.data.pulls.map(({ repo, number, title }) => ({
        repo,
        number,
        title,
      })),
    },
  })
}

async function prepareIn(dir: string, now: Date): Promise<void> {
  const { bundle } = await preparedIn(dir, now)
  await writeFile(join(dir, "bundle.json"), jsonText(bundle))
  console.log(
    [
      `next week: ${bundle.next?.id ?? "already in the mailbox"}`,
      ...(bundle.next === null
        ? []
        : [
            `questions: ${bundle.next.questions.map((q) => q.id).join(", ")}`,
            `cards: ${bundle.next.cards.map((c) => c.id).join(", ")}`,
          ]),
      ...bundle.steps.map(
        (s) => `step: ${s.id}, a ${s.kind} with ${s.company} on ${s.on}`
      ),
      ...bundle.unread.map((u) => `unread: ${u.name}, ${u.why}`),
    ].join("\n")
  )
}

/** `finish` builds from the bundle made again, never from one edited since (`remadeBundle`). */
async function finishIn(dir: string): Promise<void> {
  const bundle = await remadeBundle(
    dir,
    async (now) => (await preparedIn(dir, now)).bundle
  )
  await writeOut(
    dir,
    finish({
      bundle,
      values: await readJson(join(dir, "values.json")),
      resumeEmployers: resumeEmployers(
        await readFile(join(root(), RESUME_DATA), "utf8")
      ),
    })
  )
}

await routineCommand("monday", {
  pull,
  prepare: prepareIn,
  finish: finishIn,
})
