/**
 * The livestream source's commands (#3969), run on the owner's computer
 * only: the raw recording, its frames, its words, the known lines and the
 * evidence never leave it (the owner's decision 1 on #3969; LSR3, LSR5 in
 * `docs/conversation-essays.md`). Built into one file, `stream.mjs`
 * (`pnpm --filter @some-ui/video-render stream:bundle`), it needs only Node
 * and the tools (`./stream-tools`) there, no install of this repo:
 *
 *   node stream.mjs index <recording> --out <dir> [--known <known-lines.json>] [--model small.en] [--every 10]
 *   node stream.mjs cut <recording> --setup <setup.json> --index <dir> --from <h:mm:ss> --to <h:mm:ss> --out <dir>
 *
 * `index` hears the recording with a local Whisper, places the known lines
 * over what it heard (`./stream-known`), finds the scene cuts and reads a
 * frame every `--every` seconds, into `index.json` and a readable
 * `index.md`. `cut` redacts one span of at most `mostCutMs`
 * (`./stream-redaction`) and writes `cut.mp4` only when it is cleared and a
 * second read of the written cut, its frames between the first read's and
 * its sound, finds nothing (LSR3). `evidence.json` is written first, as
 * not cleared, and rewritten at the end.
 *
 * `setup.json` is the owner's and stays with the recording: the regions of
 * their layout, their private terms and app chrome (`./stream-scan`).
 */

import { existsSync, rmSync } from "node:fs"
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises"
import { basename, join, resolve } from "node:path"
import { parseArgs } from "node:util"

import { z } from "zod"

import {
  parseKnownLines,
  placeKnownLines,
  type PlacedWord,
} from "./stream-known"
import {
  blockedText,
  cleared,
  redact,
  redactionFilter,
  STREAM_EVIDENCE_SCHEMA,
  STREAM_REDACTION_POLICY,
  type Sample,
  type StreamEvidence,
} from "./stream-redaction"
import {
  findsInFrame,
  findsInWords,
  mostlyInside,
  overlaps,
  sameWord,
  type Box,
} from "./stream-scan"
import {
  cutThrough,
  framesAt,
  hear,
  probe,
  readFrame,
  scenes,
  sha256,
} from "./stream-tools"

const BoxSchema = z.strictObject({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

/** The owner's setup for one recording, on their computer. */
const SetupSchema = z.strictObject({
  regions: z.strictObject({
    phone: BoxSchema.optional(),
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
  durationMs: z.number(),
  words: z.array(
    z.object({ text: z.string(), startMs: z.number(), endMs: z.number() })
  ),
})

/** A run that stops, and why, in the owner's words. */
class Refused extends Error {}

const fail = (lines: ReadonlyArray<string>): never => {
  throw new Refused(lines.join("\n"))
}

const say = (line: string): void => {
  process.stdout.write(`${line}\n`)
}

/** `h:mm:ss`, `mm:ss` or seconds, as ms; null for anything else. */
export function clockMs(text: string): number | null {
  if (text.trim() === "") return null
  const parts = text.split(":").map(Number)
  if (parts.length > 3 || parts.some((p) => !Number.isFinite(p) || p < 0))
    return null
  return Math.round(parts.reduce((acc, p) => acc * 60 + p, 0) * 1000)
}

const clock = (ms: number): string => {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${String(h)}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`
}

/** Every `everyMs` from `fromMs` through `toMs`, offset by `phaseMs`, and `toMs` itself. */
const times = (
  fromMs: number,
  toMs: number,
  everyMs: number,
  phaseMs = 0
): ReadonlyArray<number> => {
  const out: Array<number> = []
  for (let t = fromMs + phaseMs; t < toMs; t += everyMs) out.push(t)
  out.push(Math.max(fromMs, toMs - 50))
  return out
}

/** Each stretch of a `length` ms cut that `read` times leave wider than `everyMs` unread, its edges included. */
function unreadStretches(
  read: ReadonlyArray<number>,
  length: number,
  everyMs: number
): ReadonlyArray<readonly [number, number]> {
  const edges = [0, ...[...read].sort((a, b) => a - b), length]
  return edges.flatMap((t, i) => {
    const next = edges[i + 1]
    return next !== undefined && next - t > everyMs ? [[t, next] as const] : []
  })
}

/** Heard words as runs by one voice: a line each for `index.md`. */
function said(
  words: ReadonlyArray<PlacedWord>
): ReadonlyArray<{ readonly atMs: number; readonly line: string }> {
  const out: Array<{ atMs: number; who: string; words: Array<string> }> = []
  for (const w of words) {
    const last = out.at(-1)
    if (last?.who === w.who) last.words.push(w.text)
    else out.push({ atMs: w.startMs, who: w.who, words: [w.text] })
  }
  return out.map((r) => ({
    atMs: r.atMs,
    line: `${r.who}: ${r.words.join(" ")}`,
  }))
}

async function index(file: string): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(4),
    options: {
      out: { type: "string" },
      known: { type: "string" },
      model: { type: "string", default: "small.en" },
      every: { type: "string", default: "10" },
    },
  })
  if (values.out === undefined) return fail(["index takes --out"])
  const out = resolve(values.out)
  await mkdir(out, { recursive: true })
  const probed = probe(file)
  if (!probed.ok) return fail(probed.problems)
  const facts = probed.value
  // A folder of its own, so no folder of the owner's is ever removed.
  const work = await mkdtemp(join(out, ".stream-work-"))
  working.add(work)
  try {
    const known =
      values.known === undefined
        ? null
        : parseKnownLines(JSON.parse(await readFile(values.known, "utf8")))
    if (known !== null && !known.ok)
      return fail([`${String(values.known)}:`, ...known.problems])
    say("hearing the recording…")
    const heard = await hear(file, facts.tracks, values.model, work, null)
    if (heard === null) return fail(["Whisper wrote nothing readable"])
    const placed =
      known === null
        ? {
            words: heard.map((w) => ({ ...w, who: "unknown" as const })),
            unplaced: [],
          }
        : placeKnownLines(known.value, heard)
    say("finding scenes…")
    const cuts = await scenes(file, work)
    say("reading frames…")
    const every = Number(values.every) * 1000
    const shot = await framesAt(
      file,
      times(0, facts.durationMs, every),
      join(work, "frames")
    )
    const seen = shot.map(({ atMs, png }) => ({
      atMs,
      lines: (readFrame(png) ?? []).map((l) =>
        l.words.map((w) => w.text).join(" ")
      ),
    }))
    await writeFile(
      join(out, "index.json"),
      `${JSON.stringify({
        schema: INDEX_SCHEMA,
        recording: basename(file),
        sha256: await sha256(file),
        ...facts,
        words: placed.words,
        unplacedLines: placed.unplaced,
        scenes: cuts,
        frames: seen,
      })}\n`
    )
    const events = [
      ...cuts.map((s) => ({ atMs: s.startMs, line: "— scene —" })),
      ...said(placed.words),
      ...seen.map((f) => ({
        atMs: f.atMs,
        line: `[screen] ${f.lines.slice(0, 6).join(" | ")}`,
      })),
    ].sort((a, b) => a.atMs - b.atMs)
    await writeFile(
      join(out, "index.md"),
      `# ${basename(file)}\n\n${events.map((e) => `- ${clock(e.atMs)} ${e.line}`).join("\n")}\n`
    )
    say(`wrote ${join(out, "index.md")}`)
  } finally {
    await rm(work, { recursive: true, force: true })
    working.delete(work)
  }
}

async function cut(file: string): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(4),
    options: {
      setup: { type: "string" },
      index: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      out: { type: "string" },
      model: { type: "string", default: "small.en" },
    },
  })
  if (
    values.setup === undefined ||
    values.out === undefined ||
    values.index === undefined
  )
    return fail(["cut takes --setup, --index and --out"])
  const out = resolve(values.out)
  await mkdir(out, { recursive: true })
  const video = join(out, "cut.mp4")
  const evidenceFile = join(out, "evidence.json")
  // Before anything is read, no earlier run's cut or clearance is left.
  await rm(video, { force: true })
  await writeFile(
    evidenceFile,
    `${JSON.stringify({ schema: STREAM_EVIDENCE_SCHEMA, cleared: false, blocked: ["not yet run"] })}\n`
  )
  const fromMs = clockMs(values.from ?? "")
  const toMs = clockMs(values.to ?? "")
  if (fromMs === null || toMs === null || toMs <= fromMs)
    return fail(["cut takes --from and --to, the end after the start"])
  const { sampleEveryMs, mostCutMs } = STREAM_REDACTION_POLICY
  if (toMs - fromMs > mostCutMs)
    return fail([`a cut runs at most ${clock(mostCutMs)}`])
  const setup = SetupSchema.parse(
    JSON.parse(await readFile(values.setup, "utf8"))
  )
  const probed = probe(file)
  if (!probed.ok) return fail(probed.problems)
  const facts = probed.value
  if (toMs > facts.durationMs)
    return fail([`the recording ends at ${clock(facts.durationMs)}`])
  const indexed = IndexSchema.parse(
    JSON.parse(await readFile(join(values.index, "index.json"), "utf8"))
  )
  const sum = await sha256(file)
  if (indexed.sha256 !== sum)
    return fail([`${values.index}: its index is of another recording`])
  if (indexed.words.length === 0)
    return fail([`${values.index}: its index heard nothing of the recording`])
  const work = await mkdtemp(join(out, ".stream-work-"))
  working.add(work)
  const span = { fromMs, toMs }
  const own = { terms: setup.terms, chrome: setup.chrome }
  const partial = join(work, "cut.partial.mp4")
  try {
    say("reading the span's frames…")
    const edge = {
      fromMs: Math.max(0, fromMs - sampleEveryMs),
      toMs: Math.min(facts.durationMs, toMs + sampleEveryMs),
    }
    const shots = await framesAt(
      file,
      times(edge.fromMs, edge.toMs, sampleEveryMs),
      join(work, "frames")
    )
    const samples: Array<Sample> = shots.map(({ atMs, png }) => {
      const lines = readFrame(png)
      return lines === null
        ? { atMs, read: false }
        : { atMs, read: true, lines }
    })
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
      recording: { file: basename(file), sha256: sum },
      span,
      samples: samples.map((s) => ({
        atMs: s.atMs,
        read: s.read,
        lines: s.read
          ? s.lines.map((l) => l.words.map((w) => w.text).join(" "))
          : [],
      })),
      blurs: [...r.blurs],
      mutes: [...r.mutes],
      blocked: r.blocked.map(blockedText),
      cleared: done && cleared(r) && recheck.length === 0,
      recheck: [...recheck],
    })
    const write = async (e: StreamEvidence): Promise<void> => {
      await writeFile(
        join(out, "evidence.json"),
        `${JSON.stringify(e, null, 2)}\n`
      )
    }
    await write(evidence([], false))
    if (!cleared(r))
      return fail(["The span can't be cleared:", ...r.blocked.map(blockedText)])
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
      `cutting with ${String(r.blurs.length)} blur(s) and ${String(r.mutes.length)} mute(s)…`
    )
    cutThrough(file, span, graph, partial)
    say(
      "reading the cut again, between the first read's frames, and hearing it…"
    )
    const length = toMs - fromMs
    const again = await framesAt(
      partial,
      times(0, length, sampleEveryMs, sampleEveryMs / 2),
      join(work, "recheck")
    )
    const seenAgain = again.flatMap(({ atMs, png }) => {
      const lines = readFrame(png)
      if (lines === null)
        return [`the cut's frame at ${clock(atMs)} could not be read`]
      // A doubtful word is forgiven only where it was already judged:
      // mostly inside a blur (the blurred pixels' noise), or the same word,
      // in any case, that the first read saw where it lies a sample either
      // side (a clear word reread badly beside a blur, "mail" as "Mail").
      // Anything else, text changed in place or a line scrolled in, is
      // something the first read never saw.
      const blurred = r.blurs
        .filter((b) => b.fromMs <= atMs && atMs <= b.toMs)
        .map((b) => b.box)
      const seenWords = samples
        .filter((x) => Math.abs(x.atMs - fromMs - atMs) <= sampleEveryMs)
        .flatMap((x) => (x.read ? x.lines : []))
        .flatMap((l) => l.words)
      const seenHere = (f: { readonly box: Box }, text: string): boolean =>
        seenWords.some((w) => sameWord(w.text, text) && overlaps(w.box, f.box))
      return lines
        .flatMap((l) =>
          findsInFrame([l], setup.regions, own).map((f) => ({
            ...f,
            // A doubtful find is one word's: its own box.
            text:
              l.words.find(
                (w) =>
                  w.box.x === f.box.x &&
                  w.box.y === f.box.y &&
                  w.box.width === f.box.width &&
                  w.box.height === f.box.height
              )?.text ?? "",
          }))
        )
        .filter(
          (f) =>
            f.kind !== "doubtful" ||
            !(
              blurred.some((box) => mostlyInside(f.box, box)) ||
              seenHere(f, f.text)
            )
        )
        .map((f) => `at ${clock(atMs)} a ${f.kind} can still be read`)
    })
    const heardAgain = await hear(
      partial,
      1,
      values.model,
      join(work, "rehear"),
      null
    )
    const recheck = [
      // Every stretch of the cut is read again, as the first read was.
      ...unreadStretches(
        again.map((f) => f.atMs),
        length,
        sampleEveryMs
      ).map(
        ([a, b]) => `the cut was not read again from ${clock(a)} to ${clock(b)}`
      ),
      ...seenAgain,
      ...(heardAgain === null
        ? ["the cut could not be heard again"]
        : findsInWords(heardAgain, own).map(
            (f) => `at ${clock(f.startMs)} a ${f.kind} can still be heard`
          )),
    ]
    await write(evidence(recheck, true))
    if (recheck.length > 0)
      return fail([
        "The cut still shows or says what it mustn't, so it was not kept:",
        ...recheck,
      ])
    await rename(partial, video)
    say(`cleared: ${video}`)
  } finally {
    await rm(work, { recursive: true, force: true })
    working.delete(work)
  }
}

/**
 * The work folders now in use, removed if the run is stopped (Ctrl-C), when
 * no `finally` runs: they hold raw frames and sound.
 */
const working = new Set<string>()
// Ctrl-C, a kill, a closed terminal, and Windows' Ctrl-Break.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const)
  process.on(signal, () => {
    for (const dir of working) rmSync(dir, { recursive: true, force: true })
    process.exit(130)
  })

async function main(): Promise<void> {
  const [command, file] = process.argv.slice(2)
  if (file === undefined || !existsSync(file))
    return fail(["usage: stream <index|cut> <recording> …"])
  if (command === "index") return index(file)
  if (command === "cut") return cut(file)
  return fail([`${String(command)}: the commands are index and cut`])
}

await main().catch((e: unknown) => {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`)
  process.exitCode = 1
})
