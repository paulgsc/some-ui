/**
 * What tsc and node did with a program, read into the run that says so
 * (`TypeScriptRun`). The processes themselves are `./prove`'s.
 */
import { LANGUAGE_FACTS } from "./language"
import type { Ended } from "./printed"
import { isCut, kept } from "./printed"
import { plainText, tscDiagnostics } from "./tsc-printout"
import type { TypeScriptRun } from "./typescript"

export type TypeScriptRan = {
  readonly source: string
  readonly toolchain: string
  readonly node: string
  /** tsc's. It prints its errors to `stdout`. */
  readonly compile: Ended
  /** node's, when tsc took the program. */
  readonly run: Ended | null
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
    .filter((line) => !/^\s+at (?:async )?(?:.*\()?node:/.test(line))
    .join("\n")

/** The last line node prints when an error nothing caught ended it; it exits 1 then. */
const UNCAUGHT = /\nNode\.js v\S+\s*$/

/** Whether node refused the program's syntax, so none of it ran: a SyntaxError from loading the module, or from erasing its types. */
const refusedSyntax = (stderr: string): boolean =>
  /^SyntaxError.*\n\s+at .*\(node:internal\/modules\//m.test(stderr) ||
  /\bERR_(?:INVALID|UNSUPPORTED)_TYPESCRIPT_SYNTAX\b/.test(stderr)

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
    // tsc exits 1 or 2 for a program's errors, each at a place in a file.
    // Anything else is tsc fallen over, set up wrong or printing another way.
    if (
      first === undefined ||
      first.at === null ||
      (compile.status !== 1 && compile.status !== 2)
    )
      return stopped("exit", said)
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
  if (isCut(run.stdout)) return stopped("output", said)
  if (run.status === 0) return { ...by, outcome: "prints", stdout: run.stdout }
  if (
    run.status === 1 &&
    UNCAUGHT.test(run.stderr) &&
    !refusedSyntax(run.stderr)
  )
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
