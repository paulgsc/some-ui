/**
 * The Monday routine's code (RR18, paulgsc/some-ui#2693): `pull`, `prepare`,
 * `finish` and `put`, and the on-call routine's `fold` (RR34, C2565),
 * `reflections` and `reply` (RR40, C2755, C2757), which Monday's run uses too.
 * `ROUTINE.md` says when each runs; the model only writes the values file
 * between `prepare` and `finish`, the fold's before `fold`, and the replies
 * between `reflections` and `reply`.
 */
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { parseArgs } from "node:util"
import type { RustcRun } from "@rust-rounds/lib/formats"
import { ReadingsFileSchema } from "@rust-rounds/lib/formats/chapter"
import { CodeRepoSchema } from "@rust-rounds/lib/formats/code-ref"
import { ACADEMY_ON_CODE_FROM } from "@rust-rounds/lib/formats/week-id"
import type { CodeHeads, Prepared } from "@rust-rounds/lib/monday/bundle"
import { prepare } from "@rust-rounds/lib/monday/bundle"
import type { Finished, WhatIfRun } from "@rust-rounds/lib/monday/finish"
import { finish, programsOf, whatIfsOf } from "@rust-rounds/lib/monday/finish"
import { fold, foldsAtOnce } from "@rust-rounds/lib/monday/fold"
import type { AskedWhatIf } from "@rust-rounds/lib/monday/held-runs"
import { heldRuns } from "@rust-rounds/lib/monday/held-runs"
import { notesNamed } from "@rust-rounds/lib/monday/mailbox"
import { heldBack, inPutOrder } from "@rust-rounds/lib/monday/put-order"
import { indexWeeks, WeekRecordSchema } from "@rust-rounds/lib/monday/record"
import type { TakesUp } from "@rust-rounds/lib/monday/reply"
import { answersOf, DaySchema } from "@rust-rounds/lib/monday/reply"
import {
  recorded,
  RUN_SECONDS,
  RUSTC_FLAGS,
  toolchainOf,
} from "@rust-rounds/lib/monday/rustc"
import {
  FoldValuesSchema,
  REPLY_SCHEMA,
  ValuesSchema,
} from "@rust-rounds/lib/monday/values"
import type { ReadFile } from "@some-ui/core-utils"
import { CODE_REPO_NAMES, CODE_REPOS } from "@some-ui/core-utils"
import { clonesOf, gitOut, readAt } from "@some-ui/video-render/clones"
import {
  fail,
  get,
  here,
  jsonFilesIn,
  jsonText,
  list,
  mailboxFromEnv,
  put,
  readJson,
  Refused,
  runCommand,
  transcriptName,
} from "@some-ui/video-render/node"
import { z } from "zod"
import type { Apart } from "./apart"
import { apart } from "./apart"

import { publish, sourcePages } from "./readings"
import { readDay } from "./replies"

const USAGE = [
  "usage: monday pull --to <dir>",
  "       monday prepare --from <dir> [--now <instant>] [--repo <owner/repo>=<clone>]…",
  "       monday finish --from <dir>",
  "       monday fold --from <dir> [--now <instant>] [--repo <owner/repo>=<clone>]…",
  "       monday reflections --to <dir> [--every] [--now <instant>]",
  "       monday reply --from <dir>",
  "       monday put --from <dir> [--testing <clone of paulgsc/testing>]",
]

/** The newest of home's Rust Rounds indexes: the greatest name, as the README says. */
const RUST_INDEX = /^index-rust-\d{8}T\d{9}Z\.json$/

/**
 * `brief`'s weeks, essays and answers; home's final record of each week past its
 * deadline, from the newest `rust` index; and the transcripts of every note
 * those records name.
 */
async function pull(dir: string): Promise<void> {
  const mailbox = mailboxFromEnv()
  await mkdir(join(dir, "brief"), { recursive: true })
  await mkdir(join(dir, "records"), { recursive: true })
  await mkdir(join(dir, "transcript"), { recursive: true })
  const index = (await list(mailbox, "index"))
    .filter((item) => RUST_INDEX.test(item.name))
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .at(-1)
  const weeks =
    index === undefined ? [] : indexWeeks(await get(mailbox, "index", index))
  for (const { week, record } of weeks) {
    await writeFile(join(dir, "records", `${week}.json`), jsonText(record))
  }
  let briefCount = 0
  for (const item of await list(mailbox, "brief")) {
    if (!/^rust-(week|essay|answer)-/.test(item.name)) continue
    await writeFile(
      join(dir, "brief", item.name),
      jsonText(await get(mailbox, "brief", item))
    )
    briefCount += 1
  }
  const records = (await jsonFilesIn(join(dir, "records"))).flatMap((file) => {
    const parsed = WeekRecordSchema.safeParse(file.body)
    return parsed.success ? [parsed.data] : []
  })
  const wanted = notesNamed(records)
  let heard = 0
  for (const item of await list(mailbox, "transcript")) {
    const note = transcriptName(item.name)?.note ?? null
    if (note === null || !wanted.has(note)) continue
    await writeFile(
      join(dir, "transcript", item.name),
      jsonText(await get(mailbox, "transcript", item))
    )
    heard += 1
  }
  console.log(
    `pulled ${briefCount} weeks, essays and answers, ${weeks.length} records${index === undefined ? " (home has put no Rust Rounds index yet)" : ""}, ${heard} transcripts of ${wanted.size} notes`
  )
}

/**
 * The clones next week's real code is read from (RR32), as `prepare` found
 * them: each repository's folder and the commit it stood at. `finish` reads
 * at those commits, so a clone pulled since changes nothing it reads.
 */
const CodeFileSchema = z.partialRecord(
  CodeRepoSchema,
  z.strictObject({ clone: z.string(), commit: z.string() })
)
type CodeFile = z.infer<typeof CodeFileSchema>

/** `<run>/code.json`, or none when this run was prepared without it. */
async function codeIn(dir: string): Promise<CodeFile> {
  let held: unknown
  try {
    held = await readJson(join(dir, "code.json"))
  } catch {
    return {}
  }
  const parsed = CodeFileSchema.safeParse(held)
  if (!parsed.success) fail(["code.json isn't prepare's: run prepare again"])
  return parsed.data
}

/** Each repository's commit, as the bundle gives them. */
const headsOf = (code: CodeFile): CodeHeads =>
  Object.fromEntries(
    Object.entries(code).map(([repo, held]) => [repo, held.commit])
  )

/** A file at a commit, from the clones `prepare` was given. */
const readerOf = (code: CodeFile): ReadFile =>
  readAt(
    new Map(
      CodeRepoSchema.options.flatMap((repo): Array<[string, string]> => {
        const held = code[repo]
        return held === undefined ? [] : [[CODE_REPOS[repo], held.clone]]
      })
    )
  )

/**
 * Each `--repo <owner/repo>=<clone>` (`clonesOf`, as `render` reads it), a
 * repository the week's real code may name, and the commit it stands at;
 * paulgsc/some-ui is this checkout unless given.
 */
function clonesGiven(given: ReadonlyArray<string>): CodeFile {
  const clones = new Map(clonesOf(given))
  const own = gitOut(process.cwd(), ["rev-parse", "--show-toplevel"])
  if (!clones.has(CODE_REPOS["some-ui"]) && own !== undefined)
    clones.set(CODE_REPOS["some-ui"], own)
  const code: CodeFile = {}
  for (const [repo, clone] of clones) {
    const name = CODE_REPO_NAMES.find((r) => CODE_REPOS[r] === repo)
    if (name === undefined)
      fail([
        `--repo ${repo}: real code is read from ${CODE_REPO_NAMES.map((r) => CODE_REPOS[r]).join(" and ")} only`,
      ])
    const commit = gitOut(clone, ["rev-parse", "HEAD"])
    if (commit === undefined) fail([`--repo ${repo}: it has no commit`])
    code[name] = { clone, commit }
  }
  return code
}

/** What `prepare` makes of the run's folder at `now`. */
async function preparedIn(dir: string, now: Date): Promise<Prepared> {
  return prepare({
    now,
    brief: await jsonFilesIn(join(dir, "brief")),
    records: (await jsonFilesIn(join(dir, "records"))).map((file) => file.body),
    transcripts: await jsonFilesIn(join(dir, "transcript")),
    code: headsOf(await codeIn(dir)),
  })
}

async function prepareIn(
  dir: string,
  now: Date,
  repos: ReadonlyArray<string>
): Promise<void> {
  const code = clonesGiven(repos)
  await writeFile(join(dir, "code.json"), jsonText(code))
  const { bundle } = await preparedIn(dir, now)
  await writeFile(join(dir, "bundle.json"), jsonText(bundle))
  console.log(
    [
      `essays to write: ${bundle.essays.map((e) => e.week).join(", ") || "none"}`,
      ...bundle.waiting.map(
        (w) =>
          `waiting: ${w.week}, ${w.why}${w.takes.length === 0 ? "" : `; takes with no words: ${w.takes.join(", ")}`}`
      ),
      ...bundle.gone.map(
        (week) =>
          `won't be written: ${week}, as home's index no longer lists its record`
      ),
      ...(bundle.next?.focus ?? []).map((f) => `focus to fold: ${f.line}`),
      ...(bundle.next?.notFolded ?? []).map(
        (f) => `focus for a later Monday: ${f.line}`
      ),
      ...(bundle.next?.unheardFocus ?? []).map(
        (f) => `focus home heard nothing in: ${f.line}`
      ),
      `next week: ${bundle.next?.id ?? "already in the mailbox"}`,
      `due a recheck: ${bundle.due.map((d) => `${d.id} (${d.why})`).join(", ") || "none"}`,
      `real code: ${
        bundle.next?.code === null || bundle.next === null
          ? "none this week"
          : Object.entries(bundle.next.code)
              .map(([repo, commit]) => `${repo} at ${commit}`)
              .join(", ") || "no clone given"
      }`,
      ...bundle.unread.map((u) => `unread: ${u.name}, ${u.why}`),
      ...bundle.newer.map(
        (n) =>
          `stop: brief's newest revision of ${n.week} is r${n.rev}, which this checkout doesn't read; pull main and prepare again`
      ),
    ].join("\n")
  )
}

/**
 * Each of the values' week's programs and academy starters, compiled and run
 * as home records them, by the keys `finish` reads them by.
 */
async function runPrograms(
  tickets: Parameters<typeof programsOf>[0]
): Promise<Record<string, RustcRun>> {
  if (tickets.length === 0) return {}
  const version = await apart(({ run }) =>
    run(["rustc", "--version"], COMPILE_SECONDS)
  )
  if (version.status !== 0)
    fail([
      "rustc didn't run: install a current stable rustc",
      version.stderr.trim(),
    ])
  const toolchain = toolchainOf(version.stdout)
  const runs: Record<string, RustcRun> = {}
  for (const { key, program } of programsOf(tickets)) {
    runs[key] = await apart(async ({ work, run }) => {
      await writeFile(join(work, "main.rs"), program)
      const compile = run(
        ["rustc", "main.rs", ...RUSTC_FLAGS, "-o", "main"],
        COMPILE_SECONDS
      )
      // Never a compile error: an `expect` of one would take it for its own.
      if (compile.stopped !== null)
        return {
          outcome: "stopped",
          toolchain,
          compileStderr: compile.stderr,
          why: "time",
          stdout: "",
          stderr: "",
        }
      const ran = compile.status === 0 ? run(["./main"], RUN_SECONDS) : null
      return recorded({
        toolchain,
        compile,
        run: ran && { ...ran, timedOut: ran.stopped === "time" },
      })
    })
  }
  return runs
}

/** Ends the command unless the least program compiles and runs here, apart. */
async function rustcRuns(): Promise<void> {
  await apart(async ({ work, run }) => {
    await writeFile(join(work, "main.rs"), "fn main() {}\n")
    const compile = run(
      ["rustc", "main.rs", ...RUSTC_FLAGS, "-o", "main"],
      COMPILE_SECONDS
    )
    const ran = compile.status === 0 ? run(["./main"], RUN_SECONDS) : compile
    if (ran.status !== 0)
      fail([
        "nothing was run: rustc can't compile and run a program here",
        ran.stderr.trim(),
      ])
  })
}

/** How long a program may take to compile. */
const COMPILE_SECONDS = 60

/** How long a what-if's command may run: a test run of one package, with its install. */
const WHAT_IF_SECONDS = 15 * 60

/** One what-if, in `work`: its base's files, its patch, then its command. */
function tryWhatIf(
  clone: string,
  { base, patch, run: command }: AskedWhatIf,
  work: string,
  run: Apart["run"]
): WhatIfRun {
  // A history of its own: the clone's is the routine's, which git refuses
  // to read as another user.
  const files = spawnSync(
    "bash",
    ["-c", COPY_OUT, "copy-out", clone, base, work],
    { encoding: "utf8" }
  )
  if (files.status !== 0) return { kind: "notRun", why: files.stderr.trim() }
  const applied = spawnSync("git", ["-C", work, "apply"], {
    input: patch.endsWith("\n") ? patch : `${patch}\n`,
    encoding: "utf8",
  })
  if (applied.status !== 0)
    return { kind: "notApplied", why: applied.stderr.trim() }
  // Every command's errors go with its output, not only the last's.
  const ran = run(["bash", "-c", `exec 2>&1\n${command}`], WHAT_IF_SECONDS)
  if (ran.stopped === "output")
    return { kind: "notRun", why: "it printed more than is kept" }
  return { kind: "ran", status: ran.status ?? 124, tail: ran.stdout }
}

/** A clone's files at a commit, in a repository of their own. */
const COPY_OUT = `
set -eo pipefail
git -C "$1" archive "$2" | tar -x -C "$3"
cd "$3"
git init -q
git add -A
git -c user.name=routine -c user.email=routine@localhost \\
  -c commit.gpgsign=false commit -q --no-verify -m "$2"
`

/** The body of `<run>/what-ifs.json`, or undefined when it can't be read. */
async function heldBody(dir: string): Promise<unknown> {
  try {
    return await readJson(join(dir, "what-ifs.json"))
  } catch {
    return undefined
  }
}

/**
 * Each of the tickets' what-ifs (RR38), run as the owner's box would:
 * the files of its base from its repository's clone (fetched when the clone
 * lacks it), its patch applied, then its command from their root, by the
 * keys `finish` reads them by. Each run is kept in `<run>/what-ifs.json` as it
 * ends, and one already there isn't run again (`heldRuns`), so a round that
 * fixes something else runs none of them.
 */
async function tryWhatIfs(
  dir: string,
  tickets: Parameters<typeof whatIfsOf>[0],
  code: CodeFile,
  week: string | null
): Promise<Record<string, WhatIfRun>> {
  // `finish` refuses every what-if of such a week: none is worth a run.
  if (week === null || week < ACADEMY_ON_CODE_FROM) return {}
  const tried: Record<string, WhatIfRun> = {}
  const asked = whatIfsOf(tickets, headsOf(code))
  const runs = heldRuns(asked, await heldBody(dir))
  const keep = (): Promise<void> =>
    writeFile(join(dir, "what-ifs.json"), jsonText(runs))
  await keep()
  for (const each of asked) {
    const clone = code[each.repo]?.clone
    if (clone === undefined) {
      tried[each.key] = { kind: "notRun", why: `no clone of ${each.repo}` }
      continue
    }
    const has = (): boolean =>
      spawnSync("git", ["-C", clone, "cat-file", "-e", `${each.base}^{commit}`])
        .status === 0
    if (!has())
      spawnSync("git", ["-C", clone, "fetch", "-q", "origin", each.base])
    // A named base is only to apply it earlier: never a commit the clone's
    // prepared head doesn't hold, which nobody meant to run.
    const head = code[each.repo]?.commit
    const before = (at: string): boolean =>
      spawnSync("git", [
        "-C",
        clone,
        "merge-base",
        "--is-ancestor",
        each.base,
        at,
      ]).status === 0
    // A shallow clone's history stops at its depth, so an earlier base past
    // it reads as foreign until the whole history is there.
    if (
      head !== undefined &&
      !before(head) &&
      spawnSync("git", ["-C", clone, "rev-parse", "--is-shallow-repository"], {
        encoding: "utf8",
      }).stdout.trim() === "true"
    )
      spawnSync("git", [
        "-C",
        clone,
        "fetch",
        "-q",
        "--unshallow",
        "--filter=blob:none",
        "origin",
      ])
    if (head !== undefined && !before(head)) {
      tried[each.key] = { kind: "foreignBase", head }
      continue
    }
    const last = runs.find(({ key }) => key === each.key)
    if (last !== undefined) {
      tried[each.key] = { kind: "ran", status: last.status, tail: last.tail }
      continue
    }
    const did = await apart(({ work, run }) =>
      tryWhatIf(clone, each, work, run)
    )
    tried[each.key] = did
    if (did.kind !== "ran") continue
    runs.push({ ...each, status: did.status, tail: did.tail })
    await keep()
  }
  return tried
}

/**
 * The bundle `prepare` wrote is made again from the same folder and moment,
 * so `finish` builds from code's facts, never from a bundle edited since.
 */
async function finishIn(dir: string): Promise<void> {
  const held = z
    .object({ now: z.iso.datetime() })
    .safeParse(await readJson(join(dir, "bundle.json")))
  if (!held.success) fail(["bundle.json isn't prepare's: run prepare again"])
  const { bundle, history } = await preparedIn(dir, new Date(held.data.now))
  if (jsonText(bundle) !== (await readFile(join(dir, "bundle.json"), "utf8"))) {
    fail(["bundle.json changed since prepare wrote it: run prepare again"])
  }
  const values = await readJson(join(dir, "values.json"))
  const parsed = ValuesSchema.safeParse(values)
  const runs = await runPrograms(
    parsed.success ? (parsed.data.week?.tickets ?? []) : []
  )
  await writeFile(join(dir, "runs.json"), jsonText(runs))
  const code = await codeIn(dir)
  const tried = await tryWhatIfs(
    dir,
    parsed.success ? (parsed.data.week?.tickets ?? []) : [],
    code,
    bundle.next?.id ?? null
  )
  const finished = finish({
    bundle,
    history,
    values,
    runs,
    tried,
    read: readerOf(code),
    page: await sourcePages(
      parsed.success ? (parsed.data.week?.tickets ?? []) : [],
      bundle.next?.id ?? null
    ),
  })
  if (!finished.ok)
    fail(["not ready:", ...finished.problems.map((p) => `- ${p}`)])
  await writeOut(dir, finished)
}

/**
 * The focus in `<run>/fold.json` folded into its open week (C2565): the
 * revision and the ask's answer, written to `<run>/out` for `put`. The real
 * code its tickets read is read at each clone's commit now.
 */
async function foldIn(
  dir: string,
  now: Date,
  repos: ReadonlyArray<string>
): Promise<void> {
  const code = clonesGiven(repos)
  const values = await readJson(join(dir, "fold.json"))
  const brief = await jsonFilesIn(join(dir, "brief"))
  // An ask answered at once, or refused, runs no program or what-if.
  const early = foldsAtOnce(brief, now, values)
  if (early !== null) {
    if (!early.ok) fail(["not ready:", ...early.problems.map((p) => `- ${p}`)])
    return writeOut(dir, early)
  }
  const parsed = FoldValuesSchema.safeParse(values)
  const tickets = parsed.success ? parsed.data.tickets : []
  const runs = await runPrograms(tickets)
  await writeFile(join(dir, "runs.json"), jsonText(runs))
  const tried = await tryWhatIfs(
    dir,
    tickets,
    code,
    parsed.success ? parsed.data.week : null
  )
  const folded = fold({
    brief,
    now,
    values,
    runs,
    tried,
    heads: headsOf(code),
    read: readerOf(code),
    page: await sourcePages(tickets, parsed.success ? parsed.data.week : null),
  })
  if (!folded.ok) fail(["not ready:", ...folded.problems.map((p) => `- ${p}`)])
  await writeOut(dir, folded)
}

/**
 * What was made, in place of what was there, listed: the files to put, in
 * `<run>/out`, and the week's readings to publish, in `<run>/readings.json`.
 */
async function writeOut(
  dir: string,
  { files, readings, leftOut }: Extract<Finished, { ok: true }>
): Promise<void> {
  await rm(join(dir, "out"), { recursive: true, force: true })
  await rm(join(dir, READINGS), { force: true })
  await mkdir(join(dir, "out"))
  for (const file of files) {
    await writeFile(join(dir, "out", file.name), jsonText(file.body))
  }
  if (readings !== null)
    await writeFile(join(dir, READINGS), jsonText(readings))
  console.log(
    [
      "ready:",
      ...files.map((f) => `- ${f.name}`),
      ...(readings === null ? [] : [`- ${READINGS}, for put to publish`]),
      ...leftOut.map((each) => `left out, its source out of reach: ${each}`),
    ].join("\n")
  )
}

/** The day's reflections in the run's folder, from `reflections` to `reply`. */
const REFLECTIONS = "reflections.json"

/** The day's reflections, each with what was said and what was read, into `<run>/reflections.json`. */
async function reflectionsTo(
  dir: string,
  now: Date,
  takes: TakesUp
): Promise<void> {
  const day = await readDay(mailboxFromEnv(), {
    now,
    takes,
    rustcRuns,
  })
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, REFLECTIONS), jsonText(day))
  console.log(
    [
      `${day.due.length} to reply to, ${day.later} not due yet`,
      ...day.due.map(
        ({ ask, week, ticket, reading }) =>
          `- ${ask}: ${week}, ${ticket.id}, on "${reading.what}"${reading.chapter === null ? " (its chapter couldn't be read: read it at its link)" : ""}`
      ),
      ...day.refused.map(({ ask, note }) => `refused: ${ask}: ${note}`),
      ...day.waiting.map(({ ask, why }) => `waiting: ${ask}: ${why}`),
    ].join("\n")
  )
}

/** The answers to put, from `<run>/reply.json`; with nothing to reply to, none is needed. */
async function replyFrom(dir: string): Promise<void> {
  const day = DaySchema.parse(await readJson(join(dir, REFLECTIONS)))
  const replies = join(dir, "reply.json")
  if (day.due.length > 0 && !existsSync(replies))
    fail([`write ${replies} first: a reply for each of ${day.due.length}`])
  const answers = answersOf(
    day,
    day.due.length === 0
      ? { schema: REPLY_SCHEMA, replies: [] }
      : await readJson(replies)
  )
  if (!answers.ok)
    fail(["not ready:", ...answers.problems.map((p) => `- ${p}`)])
  await writeOut(dir, { ...answers, readings: null, leftOut: [] })
}

/** The week's readings in the run's folder, until `put` publishes them. */
const READINGS = "readings.json"

/** Publishes the run's readings, if it made any, through `clone`; says so, or refuses with what to do. */
async function publishFrom(dir: string, clone?: string): Promise<void> {
  if (!existsSync(join(dir, READINGS))) return
  const made = ReadingsFileSchema.parse(await readJson(join(dir, READINGS)))
  if (clone === undefined)
    fail([
      "readings: not published: run the same put again with `--testing <a clone of paulgsc/testing>`, which puts nothing twice",
    ])
  const done = await publish(made, clone)
  if (!done.ok)
    fail([
      `readings: not published: ${done.why}`,
      "once that is put right, run the same put again, which puts nothing twice",
    ])
  console.log(done.said)
}

/** Puts every file in `<run>/out` into `brief`: a week first, an answer last. */
async function putFrom(dir: string, testing?: string): Promise<void> {
  const mailbox = mailboxFromEnv()
  const files = inPutOrder(await jsonFilesIn(join(dir, "out")))
  const lines: Array<string> = []
  const refused: Array<string> = []
  for (const file of files) {
    if (heldBack(file.name, refused)) {
      lines.push(`${file.name}: not put, since a put before it was refused`)
      continue
    }
    const { status, text } = await put(mailbox, "brief", file.name, file.body)
    const ok = status === 201 || status === 200
    if (!ok) refused.push(file.name)
    lines.push(`${file.name}: ${status}${ok ? "" : ` ${text.trim()}`}`)
  }
  // Said before publishing, so whatever stops that, this was said.
  console.log(lines.join("\n"))
  // Once the week is in, so no other week's ticket opens these.
  if (!refused.some((name) => name.startsWith("rust-week-")))
    await publishFrom(dir, testing)
  if (refused.length > 0) fail(["a put was refused"])
}

/** `--now` as given, or the clock's. */
function instantOf(given: string | undefined): Date {
  const now = given === undefined ? new Date() : new Date(given)
  if (Number.isNaN(now.getTime()))
    fail([`--now ${given ?? ""} isn't an instant`])
  return now
}

await runCommand(async () => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      to: { type: "string" },
      from: { type: "string" },
      now: { type: "string" },
      repo: { type: "string", multiple: true },
      testing: { type: "string" },
      every: { type: "boolean" },
    },
  })
  const [command] = positionals
  switch (command) {
    case "pull": {
      if (values.to === undefined) fail(USAGE)
      return pull(here(values.to))
    }
    case "prepare": {
      if (values.from === undefined) fail(USAGE)
      return prepareIn(
        here(values.from),
        instantOf(values.now),
        values.repo ?? []
      )
    }
    case "finish": {
      if (values.from === undefined) fail(USAGE)
      return finishIn(here(values.from))
    }
    case "fold": {
      if (values.from === undefined) fail(USAGE)
      return foldIn(here(values.from), instantOf(values.now), values.repo ?? [])
    }
    case "reflections": {
      if (values.to === undefined) fail(USAGE)
      return reflectionsTo(
        here(values.to),
        instantOf(values.now),
        values.every === true ? "every" : "due"
      )
    }
    case "reply": {
      if (values.from === undefined) fail(USAGE)
      return replyFrom(here(values.from))
    }
    case "put": {
      if (values.from === undefined) fail(USAGE)
      return putFrom(
        here(values.from),
        values.testing === undefined ? undefined : here(values.testing)
      )
    }
    default: {
      throw new Refused(USAGE.join("\n"))
    }
  }
})
