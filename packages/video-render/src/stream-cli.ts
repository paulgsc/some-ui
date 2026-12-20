/**
 * The livestream source's commands (#3969), run on the owner's computer
 * only: the raw recording, its frames, its words and the known lines never
 * leave it (the owner's decision 1 on #3969; LSR3, LSR5 in
 * `docs/conversation-essays.md`). Built into one file, `stream.mjs`
 * (`pnpm --filter @some-ui/video-render stream:bundle`), it needs only Node
 * and the tools (`./stream-tools`) there, no install of this repo:
 *
 *   node stream.mjs index <recording> --setup <setup.json> --raw <dir> --out <dir> [--known <known-lines.json>] [--every <seconds>]
 *   node stream.mjs cut <recording> --setup <setup.json> --raw <dir> --from <h:mm:ss> --to <h:mm:ss> --out <dir>
 *
 * `--raw` is the folder for what is raw (the index's words, the work
 * folders' frames and sound), which no session reads; `--out` holds only
 * what a session may read: `index.md`, `evidence.json` and `cut.mp4`. The
 * two are apart, neither inside the other.
 *
 * `index` hears the recording, places the known lines over what it heard
 * (`./stream-known`), finds the scene cuts and reads a frame every few
 * seconds. It writes `index.json`, raw, for `cut` alone, and `index.md`,
 * with every find replaced by its kind (`redactedLines`, `redactedWords`):
 * the only index a session reads. `cut` redacts one span
 * (`./stream-redaction`) and keeps `cut.mp4` only when it is cleared and a
 * second, unlike read and hearing of the written cut find nothing (LSR3).
 * Its `evidence.json` holds what was read with every find replaced by its
 * kind.
 *
 * What either prints is a refusal's own words, or the name of the step that
 * failed: never a file's contents, which an error could quote.
 */

import { existsSync, realpathSync, rmSync } from "node:fs"
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises"
import { basename, dirname, join, resolve, sep } from "node:path"
import { parseArgs } from "node:util"

import { clockTime } from "@some-ui/core-utils"
import { z } from "zod"

import { fail, Refused } from "./refused"
import { parseKnownLines, placeKnownLines } from "./stream-known"
import { STREAM_POLICY } from "./stream-policy"
import {
  blockedText,
  BoxSchema,
  cleared,
  evidenceText,
  recheckFinds,
  redact,
  redactionFilter,
  sampleTimes,
  STREAM_EVIDENCE_SCHEMA,
  unheardStretches,
  unreadStretches,
  type Sample,
  type StreamEvidence,
} from "./stream-redaction"
import {
  findsInWords,
  joinMarked,
  mostlyInside,
  redactedLines,
  redactedWords,
  webcamRefusal,
} from "./stream-scan"
import {
  checkTesseract,
  cutThrough,
  framesAt,
  hear,
  pictureChanges,
  probe,
  readFrame,
  scenes,
  sha256,
} from "./stream-tools"

/** The owner's setup for one recording, on their computer. */
const SetupSchema = z.strictObject({
  regions: z.strictObject({
    phone: BoxSchema.optional(),
    webcam: BoxSchema.optional(),
    records: z.array(BoxSchema).optional(),
  }),
  terms: z.array(z.string()),
  chrome: z.array(z.string()),
})

const INDEX_SCHEMA = "stream.index/1"

/** What `cut` reads of an index: whose recording it is, and its words. */
const IndexSchema = z.object({
  schema: z.literal(INDEX_SCHEMA),
  sha256: z.string(),
  words: z.array(
    z.object({ text: z.string(), startMs: z.number(), endMs: z.number() })
  ),
})

/** The step under way, named when one fails for a reason other than a refusal. */
let step = "starting"

const say = (line: string): void => {
  process.stdout.write(`${line}\n`)
}

/** A file of the owner's read as JSON and checked, refused by name alone if it isn't. */
async function readOwn<T>(
  file: string,
  schema: z.ZodType<T>,
  what: string
): Promise<T> {
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(file, "utf8"))
  } catch {
    return fail([`${what} can't be read as JSON`])
  }
  const parsed = schema.safeParse(raw)
  return parsed.success
    ? parsed.data
    : fail([
        `${what} isn't what it should be at ${parsed.error.issues
          .map((i) => i.path.join(".") || "its top")
          .join(", ")}`,
      ])
}

/** `h:mm:ss`, `mm:ss` or seconds, as ms; null for anything else. */
export function clockMs(text: string): number | null {
  if (text.trim() === "") return null
  const parts = text.split(":").map(Number)
  if (parts.length > 3 || parts.some((p) => !Number.isFinite(p) || p < 0))
    return null
  return Math.round(parts.reduce((acc, p) => acc * 60 + p, 0) * 1000)
}

/**
 * The work folders now in use, removed if the run is stopped (Ctrl-C, a
 * kill, a closed terminal, Windows' Ctrl-Break), when no `finally` runs:
 * they hold raw frames and sound.
 */
const working = new Set<string>()
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const)
  process.on(signal, () => {
    for (const dir of working)
      try {
        rmSync(dir, { recursive: true, force: true })
      } catch {
        // Ignored: a file a tool still holds (Windows) keeps the folder
        // under --raw, which stays home; printing would show its path.
      }
    process.exit(130)
  })

/** A fresh work folder under the raw folder, its own, removed after `run` however it ends. */
async function inWork(
  raw: string,
  run: (work: string) => Promise<void>
): Promise<void> {
  const work = await mkdtemp(join(raw, ".stream-work-"))
  working.add(work)
  try {
    await run(work)
  } finally {
    await rm(work, { recursive: true, force: true })
    working.delete(work)
  }
}

/**
 * The output and raw folders, made, refused when they are one or one holds
 * the other: what a session reads and what it never reads stay apart.
 */
async function folders(
  outArg: string,
  rawArg: string,
  own: ReadonlyArray<string>
): Promise<{ readonly out: string; readonly raw: string }> {
  await mkdir(resolve(outArg), { recursive: true })
  await mkdir(resolve(rawArg), { recursive: true })
  // Compared as the file system names them (links, short names, a drive's
  // other spellings resolved), and in any case on Windows.
  const real = (p: string): string => {
    const at = realpathSync.native(resolve(p))
    return process.platform === "win32" ? at.toLowerCase() : at
  }
  const out = real(outArg)
  const raw = real(rawArg)
  const holds = (a: string, b: string): boolean =>
    b === a || b.startsWith(a.endsWith(sep) ? a : a + sep)
  if (holds(out, raw) || holds(raw, out))
    return fail(["--out and --raw are two folders, neither inside the other"])
  // The output folder holds only what a session may read: not the
  // recording, the setup or the known lines.
  for (const file of own)
    if (holds(out, real(dirname(file))))
      return fail([
        "--out may not hold the recording, the setup or the known lines",
      ])
  return { out: resolve(outArg), raw: resolve(rawArg) }
}

/** Sample times with the picture's changes added, in order, each once. */
const withChanges = (
  times: ReadonlyArray<number>,
  changes: ReadonlyArray<number>
): ReadonlyArray<number> =>
  [...new Set([...times, ...changes])].sort((a, b) => a - b)

async function index(file: string): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(4),
    options: {
      out: { type: "string" },
      raw: { type: "string" },
      setup: { type: "string" },
      known: { type: "string" },
      every: {
        type: "string",
        default: String(STREAM_POLICY.indexEverySeconds.default),
      },
    },
  })
  if (
    values.out === undefined ||
    values.raw === undefined ||
    values.setup === undefined
  )
    return fail(["index takes --setup, --raw and --out"])
  const every = Number(values.every)
  if (!Number.isFinite(every) || every < STREAM_POLICY.indexEverySeconds.least)
    return fail([
      `--every is a number of seconds, at least ${String(STREAM_POLICY.indexEverySeconds.least)}`,
    ])
  step = "reading the setup"
  const setup = await readOwn(values.setup, SetupSchema, "the setup")
  const known =
    values.known === undefined
      ? null
      : await readOwn(values.known, z.unknown(), "the known lines")
  const lines = known === null ? null : parseKnownLines(known)
  if (lines !== null && !lines.ok)
    return fail(["the known lines aren't stream.known-lines/1"])
  step = "checking Tesseract"
  await checkTesseract()
  const { out, raw } = await folders(values.out, values.raw, [
    file,
    values.setup,
    ...(values.known === undefined ? [] : [values.known]),
  ])
  // `--out` holds no index.
  await rm(join(out, "index.json"), { force: true })
  step = "probing the recording"
  const facts = await probe(file)
  const camera = webcamRefusal(setup.regions, facts.frame)
  if (camera !== null) return fail([camera])
  const own = { terms: setup.terms, chrome: setup.chrome }
  await inWork(raw, async (work) => {
    step = "hearing the recording"
    say(`${step}…`)
    const heard = await hear(
      file,
      facts.tracks,
      STREAM_POLICY.models.first,
      work
    )
    if (heard === null)
      return fail(["Whisper heard nothing it could give words for"])
    const placed =
      lines === null
        ? heard.map((w) => ({ ...w, who: "unknown" }))
        : placeKnownLines(lines.value, heard).words
    step = "finding scenes"
    say(`${step}…`)
    const cuts =
      (await scenes(file, work)) ?? fail(["the scenes can't be found"])
    step = "reading frames"
    say(`${step}…`)
    const shot = await framesAt(
      file,
      sampleTimes(0, facts.durationMs, every * 1000),
      join(work, "frames"),
      "first"
    )
    const seen: Array<{ atMs: number; lines: ReadonlyArray<string> }> = []
    for (const { atMs, png } of shot)
      seen.push({
        atMs,
        lines: await (async (): Promise<ReadonlyArray<string>> => {
          const read = await readFrame(png, "first")
          return read === null
            ? ["[unread]"]
            : redactedLines(read, setup.regions, own)
        })(),
      })
    step = "writing the index"
    const sum = await sha256(file)
    await writeFile(
      join(raw, "index.json"),
      `${JSON.stringify({
        schema: INDEX_SCHEMA,
        recording: basename(file),
        sha256: sum,
        durationMs: facts.durationMs,
        words: placed,
      })}\n`
    )
    // What a session reads: who spoke, in runs, and the screens, every find
    // replaced by its kind, read over all the words at once so a number
    // said across two runs is found whole.
    const marks = redactedWords(placed, own)
    const runs: Array<{ atMs: number; who: string; words: Array<string> }> = []
    placed.forEach((w, k) => {
      const said = marks[k] ?? `[unread]`
      const last = runs.at(-1)
      if (last?.who === w.who) last.words.push(said)
      else runs.push({ atMs: w.startMs, who: w.who, words: [said] })
    })
    const events = [
      ...cuts.map((s) => ({ atMs: s.startMs, line: "— scene —" })),
      ...runs.map((r) => ({
        atMs: r.atMs,
        line: `${r.who}: ${joinMarked(r.words)}`,
      })),
      ...seen.map((f) => ({
        atMs: f.atMs,
        line: `[screen] ${f.lines.slice(0, 6).join(" | ")}`,
      })),
    ].sort((a, b) => a.atMs - b.atMs)
    await writeFile(
      join(out, "index.md"),
      `# Recording ${sum.slice(0, 12)}\n\n${events.map((e) => `- ${clockTime(e.atMs)} ${e.line}`).join("\n")}\n`
    )
    say("wrote index.md in the output folder")
  })
}

async function cut(file: string): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(4),
    options: {
      setup: { type: "string" },
      raw: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      out: { type: "string" },
    },
  })
  if (
    values.setup === undefined ||
    values.out === undefined ||
    values.raw === undefined
  )
    return fail(["cut takes --setup, --raw and --out"])
  const { out, raw } = await folders(values.out, values.raw, [
    file,
    values.setup,
  ])
  // `--out` holds no index.
  await rm(join(out, "index.json"), { force: true })
  const video = join(out, "cut.mp4")
  const evidenceFile = join(out, "evidence.json")
  // Before anything is read, no earlier run's cut or clearance is left.
  step = "clearing an earlier cut"
  await rm(video, { force: true })
  await writeFile(
    evidenceFile,
    `${JSON.stringify({ schema: STREAM_EVIDENCE_SCHEMA, cleared: false, blocked: ["not yet run"] })}\n`
  )
  const fromMs = clockMs(values.from ?? "")
  const toMs = clockMs(values.to ?? "")
  if (fromMs === null || toMs === null || toMs <= fromMs)
    return fail(["cut takes --from and --to, the end after the start"])
  const { sampleEveryMs, mostCutMs, recheckPhase, models } = STREAM_POLICY
  if (toMs - fromMs > mostCutMs)
    return fail([`a cut runs at most ${clockTime(mostCutMs)}`])
  step = "reading the setup"
  const setup = await readOwn(values.setup, SetupSchema, "the setup")
  step = "checking Tesseract"
  await checkTesseract()
  step = "probing the recording"
  const facts = await probe(file)
  const camera = webcamRefusal(setup.regions, facts.frame)
  if (camera !== null) return fail([camera])
  if (toMs > facts.durationMs)
    return fail([`the recording ends at ${clockTime(facts.durationMs)}`])
  step = "reading the index"
  const indexed = await readOwn(
    join(raw, "index.json"),
    IndexSchema,
    "the index"
  )
  const sum = await sha256(file)
  if (indexed.sha256 !== sum) return fail(["the index is of another recording"])
  if (indexed.words.length === 0)
    return fail(["the index heard nothing of the recording"])
  const span = { fromMs, toMs }
  const own = { terms: setup.terms, chrome: setup.chrome }
  await inWork(raw, async (work) => {
    step = "finding where the picture changes"
    const edge = {
      fromMs: Math.max(0, fromMs - sampleEveryMs),
      toMs: Math.min(facts.durationMs, toMs + sampleEveryMs),
    }
    const changes =
      (await pictureChanges(
        file,
        edge.fromMs,
        edge.toMs,
        setup.regions.webcam,
        work
      )) ?? fail(["where the picture changes can't be found"])
    step = "reading the span's frames"
    say(`${step}…`)
    const shots = await framesAt(
      file,
      withChanges(sampleTimes(edge.fromMs, edge.toMs, sampleEveryMs), changes),
      join(work, "frames"),
      "first"
    )
    const samples: Array<Sample> = []
    for (const { atMs, png } of shots) {
      const lines = await readFrame(png, "first")
      samples.push(
        lines === null ? { atMs, read: false } : { atMs, read: true, lines }
      )
    }
    const r = redact(
      span,
      samples,
      indexed.words,
      setup.regions,
      own,
      facts.frame
    )
    const evidence = (
      recheck: ReadonlyArray<string>,
      done: boolean
    ): StreamEvidence => ({
      schema: STREAM_EVIDENCE_SCHEMA,
      recording: { sha256: sum },
      span,
      samples: samples.map((s) => ({
        atMs: s.atMs,
        read: s.read,
        lines: s.read ? [...redactedLines(s.lines, setup.regions, own)] : [],
      })),
      blurs: [...r.blurs],
      mutes: [...r.mutes],
      blocked: r.blocked.map(blockedText),
      cleared: done && cleared(r) && recheck.length === 0,
      recheck: [...recheck],
    })
    await writeFile(evidenceFile, evidenceText(evidence([], false)))
    if (!cleared(r))
      return fail(["The span can't be cleared:", ...r.blocked.map(blockedText)])
    step = "cutting"
    const graph = join(work, "redaction.txt")
    const mixed =
      facts.tracks > 1
        ? `${Array.from({ length: facts.tracks }, (_, k) => `[0:a:${String(k)}]`).join("")}amix=inputs=${String(facts.tracks)}:normalize=0[mix];\n`
        : ""
    await writeFile(
      graph,
      mixed + redactionFilter(r, facts.tracks > 1 ? "mix" : "0:a")
    )
    say(
      `cutting with ${String(r.blurs.length)} cover(s) and ${String(r.mutes.length)} mute(s)…`
    )
    const partial = join(work, "cut.partial.mp4")
    if (!(await cutThrough(file, span, graph, partial, work)))
      return fail(["ffmpeg could not write the cut"])
    step = "reading the cut again"
    say(`${step}, unlike the first read, and hearing it…`)
    const length = toMs - fromMs
    const changedAgain =
      (await pictureChanges(partial, 0, length, setup.regions.webcam, work)) ??
      fail(["where the cut's picture changes can't be found"])
    const again = await framesAt(
      partial,
      withChanges(
        sampleTimes(0, length, sampleEveryMs, sampleEveryMs * recheckPhase),
        changedAgain
      ),
      join(work, "recheck"),
      "second"
    )
    const seenAgain: Array<string> = []
    for (const { atMs, png } of again) {
      const lines = await readFrame(png, "second")
      if (lines === null)
        seenAgain.push(
          `the cut's frame at ${clockTime(atMs)} could not be read`
        )
      else
        for (const f of recheckFinds(
          lines,
          atMs,
          r,
          samples,
          setup.regions,
          own
        ))
          // Where, and how sure OCR was: numbers, never the text it read.
          seenAgain.push(
            `at ${clockTime(atMs)} a ${f.kind} can still be read at ${String(f.box.x)},${String(f.box.y)} ${String(f.box.width)}x${String(f.box.height)}, read at ${String(Math.round(Math.min(...lines.flatMap((l) => l.words.filter((w) => mostlyInside(w.box, f.box)).map((w) => w.conf)), 100)))}`
          )
    }
    const heardAgain = await hear(
      partial,
      1,
      models.second,
      join(work, "rehear")
    )
    // The first hearing's words in the cut no mute covers, on the cut's
    // clock: the second must hear them, window by window.
    const unmuted = indexed.words
      .filter((w) => w.startMs >= fromMs && w.endMs <= toMs)
      .map((w) => ({
        text: w.text,
        startMs: w.startMs - fromMs,
        endMs: w.endMs - fromMs,
      }))
      .filter(
        (w) => !r.mutes.some((m) => w.startMs < m.toMs && w.endMs > m.fromMs)
      )
    const recheck = [
      ...unreadStretches(
        again.map((f) => f.atMs),
        { fromMs: 0, toMs: length },
        sampleEveryMs
      ).map(
        (g) =>
          `the cut was not read again from ${clockTime(g.fromMs)} to ${clockTime(g.toMs)}`
      ),
      ...seenAgain,
      ...(heardAgain === null
        ? ["the cut could not be heard again"]
        : [
            ...unheardStretches(unmuted, heardAgain, r.mutes, length).map(
              (g) =>
                `the cut was not heard again from ${clockTime(g.fromMs)} to ${clockTime(g.toMs)}`
            ),
            ...findsInWords(heardAgain, own).map(
              (f) => `at ${clockTime(f.startMs)} a ${f.kind} can still be heard`
            ),
          ]),
    ]
    if (recheck.length > 0) {
      await writeFile(evidenceFile, evidenceText(evidence(recheck, false)))
      return fail([
        "The cut still shows or says what it mustn't, so it was not kept:",
        ...recheck,
      ])
    }
    // Into the output folder, across drives if they differ, and only then
    // is the evidence written as cleared.
    step = "keeping the cut"
    const landing = join(out, ".cut.partial.mp4")
    // Removed if the run is stopped or the copy fails: `--out` keeps only
    // its three files.
    working.add(landing)
    try {
      await copyFile(partial, landing)
      await rename(landing, video)
    } finally {
      await rm(landing, { force: true })
      working.delete(landing)
    }
    await writeFile(evidenceFile, evidenceText(evidence(recheck, true)))
    say("cleared: cut.mp4 in the output folder")
  })
}

async function main(): Promise<void> {
  const [command, given] = process.argv.slice(2)
  if (given === undefined || !existsSync(given))
    return fail(["usage: stream <index|cut> <recording> …"])
  // Every tool runs in a work folder of its own, so the recording is named
  // by its whole path.
  const file = resolve(given)
  if (command === "index") return index(file)
  if (command === "cut") return cut(file)
  return fail(["the commands are index and cut"])
}

await main().catch((e: unknown) => {
  // A refusal's words are the runner's own; anything else may quote a file
  // it read, so only the step is named.
  process.stderr.write(
    e instanceof Refused ? `${e.message}\n` : `failed while ${step}\n`
  )
  process.exitCode = 1
})
