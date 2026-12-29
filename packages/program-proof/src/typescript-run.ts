/**
 * What tsc and node did with a program, read into the run that says so
 * (`TypeScriptRun`). The processes themselves are `./prove`'s.
 */
import { LANGUAGE_FACTS } from "./language"
import { plainText, tscDiagnostics } from "./tsc-printout"
import type { TypeScriptRun } from "./typescript"

/**
 * The most bytes a run keeps of what was printed: as many as home keeps of a
 * Rust program's (paulgsc/server `crates/rust_runner`), so a run stays a
 * small part of the file that carries it.
 */
export const PRINTED_MOST = 4 * 1024

/** What one process printed and how it ended: `status` is null when it was stopped. */
type Ended = {
  readonly status: number | null
  readonly stopped: "time" | "output" | null
  readonly stdout: string
  readonly stderr: string
}

export type TypeScriptRan = {
  readonly source: string
  readonly toolchain: string
  readonly node: string
  /** tsc's. It prints its errors to `stdout`. */
  readonly compile: Ended
  /** node's, when tsc took the program. */
  readonly run: Ended | null
}

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)

/** `text`'s first `PRINTED_MOST` bytes, never part of a character. */
function kept(text: string): string {
  const bytes = bytesOf(text)
  if (bytes.length <= PRINTED_MOST) return text
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true })
  // Streaming, it holds back a character cut short rather than marking it.
  return decoder.decode(bytes.slice(0, PRINTED_MOST), { stream: true })
}

/** tsc's words with the box's folder gone from the names of its own files. */
const tscWords = (stdout: string): string =>
  plainText(stdout).replaceAll(/^( {2})?\.tsc\/(?=lib\.)/gm, "$1")

/**
 * What node says of an uncaught error, as the program's writer can read it:
 * the box's folder gone from its paths, and node's own frames with them.
 */
const ownWords = (stderr: string): string =>
  stderr
    .replaceAll(/(?:file:\/\/)?\/tmp\/work\//g, "")
    .split("\n")
    .filter((line) => !/^\s+at .*\bnode:internal\//.test(line))
    .join("\n")

/** The last line node prints when an error nothing caught ended it, and only then. */
const UNCAUGHT = /\nNode\.js v\S+\s*$/

/** Whether node refused the program's syntax, so none of it ran: no frame is the program's. */
const refusedSyntax = (stderr: string): boolean =>
  /^SyntaxError\b/m.test(stderr) && !/^\s+at .*\bmain\.ts\b/m.test(stderr)

export function typeScriptRun(ran: TypeScriptRan): TypeScriptRun {
  const { compile, run } = ran
  const by = {
    language: "typescript",
    toolchain: ran.toolchain,
    node: ran.node,
  } as const
  const stopped = (
    why: "time" | "memory" | "output" | "exit",
    { stdout, stderr }: Pick<Ended, "stdout" | "stderr">
  ): TypeScriptRun => ({
    ...by,
    outcome: "stopped",
    why,
    stdout: kept(stdout),
    stderr: kept(stderr),
  })
  if (compile.status !== 0 || run === null) {
    const printed = tscWords(compile.stdout)
    const said = { stdout: "", stderr: `${printed}${compile.stderr}` }
    if (compile.stopped !== null) return stopped(compile.stopped, said)
    const { file } = LANGUAGE_FACTS.typescript
    const all = tscDiagnostics(printed, file, ran.source)
    const [first] = all
    // tsc fell over, or printed another way: never the program's error.
    if (first === undefined) return stopped("exit", said)
    const stderr = kept(printed)
    return {
      ...by,
      outcome: "compile-error",
      code: first.code,
      stderr,
      // As many as start within what is kept.
      diagnostics: all.slice(
        0,
        Math.max(1, tscDiagnostics(stderr, file, "").length)
      ),
    }
  }
  const said = { stdout: run.stdout, stderr: ownWords(run.stderr) }
  if (run.stopped !== null) return stopped(run.stopped, said)
  if (bytesOf(run.stdout).length > PRINTED_MOST) return stopped("output", said)
  if (run.status === 0) return { ...by, outcome: "prints", stdout: run.stdout }
  if (UNCAUGHT.test(run.stderr) && !refusedSyntax(said.stderr))
    return {
      ...by,
      outcome: "throws",
      stdout: run.stdout,
      stderr: kept(said.stderr),
    }
  return stopped(
    /JavaScript heap out of memory/.test(run.stderr) ? "memory" : "exit",
    said
  )
}
