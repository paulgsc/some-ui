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

/** The exit status node leaves for an error nothing caught. */
const UNCAUGHT = 1

export type TypeScriptRan = {
  readonly source: string
  readonly toolchain: string
  readonly node: string
  /** tsc's exit status and all it printed; null when it was stopped. */
  readonly compile: { readonly status: number | null; readonly stdout: string }
  /** node's, when tsc took the program. */
  readonly run: {
    readonly status: number | null
    readonly stopped: "time" | "output" | null
    readonly stdout: string
    readonly stderr: string
  } | null
}

const bytesOf = (text: string): number => new TextEncoder().encode(text).length

/** `text`'s first `PRINTED_MOST` bytes, never part of a character. */
const kept = (text: string): string =>
  new TextDecoder()
    .decode(new TextEncoder().encode(text).slice(0, PRINTED_MOST))
    // A cut through a character leaves a replacement mark: drop it.
    .replace(bytesOf(text) > PRINTED_MOST ? /\uFFFD+$/ : /$^/, "")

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

export function typeScriptRun(ran: TypeScriptRan): TypeScriptRun {
  const { compile, run } = ran
  const by = {
    language: "typescript",
    toolchain: ran.toolchain,
    node: ran.node,
  } as const
  if (compile.status === null)
    return { ...by, outcome: "stopped", why: "time", stdout: "", stderr: "" }
  if (compile.status !== 0 || run === null) {
    const printed = plainText(compile.stdout)
    const stderr = kept(printed)
    const { file } = LANGUAGE_FACTS.typescript
    const all = tscDiagnostics(printed, file, ran.source)
    return {
      ...by,
      outcome: "compile-error",
      code: all[0]?.code ?? null,
      stderr,
      // As many as start within what is kept.
      diagnostics: all.slice(0, tscDiagnostics(stderr, file, "").length),
    }
  }
  const stdout = kept(run.stdout)
  const stderr = kept(ownWords(run.stderr))
  const stopped = (
    why: "time" | "memory" | "output" | "exit"
  ): TypeScriptRun => ({
    ...by,
    outcome: "stopped",
    why,
    stdout,
    stderr,
  })
  if (run.stopped !== null) return stopped(run.stopped)
  if (bytesOf(run.stdout) > PRINTED_MOST) return stopped("output")
  if (run.status === 0) return { ...by, outcome: "prints", stdout }
  if (run.status === UNCAUGHT)
    return { ...by, outcome: "throws", stdout, stderr }
  return stopped(
    /JavaScript heap out of memory/.test(run.stderr) ? "memory" : "exit"
  )
}
