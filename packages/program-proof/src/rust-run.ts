/**
 * A run of a program with a real rustc, read the way home records one
 * (`RustcRun`, paulgsc/server `crates/rust_runner`), so a routine checks each
 * `expect` before it puts a week. Home records a week's Rust programs again,
 * in its sandbox, and that recording is what the owner sees; this check keeps
 * a wrong guess from reaching home.
 *
 * Home's profile: `rustc --edition 2024 -C opt-level=0` (`recording.rs`).
 * The process itself is `./prove`'s; this reads its result.
 */
import type { Ended } from "./printed"
import { isCut, kept } from "./printed"
import type { RustcRun } from "./rust"

/** The flags home records with, after the source file. */
export const RUSTC_FLAGS = ["--edition", "2024", "-C", "opt-level=0"] as const

/** The exit status a Rust panic leaves (`std::process::exit` aside). */
const PANIC_STATUS = 101

/** What happened when the program was compiled, and then run if it compiled. */
export type Ran = {
  readonly toolchain: string
  readonly compile: Ended
  readonly run: Ended | null
}

/** The first error's code in rustc's human output: `error[E0502]: …`, or null for `error: …`. */
function firstErrorCode(stderr: string): string | null {
  const match = /^error(?:\[(E\d{4})\])?:/m.exec(stderr)
  return match?.[1] ?? null
}

/**
 * Whether rustc refused the program: one of its errors has a code or a place
 * in the program. It exits 1 with neither when the machine failed it (no
 * linker, a link that broke, a full disk), and another way when it crashed
 * or was killed.
 */
const refused = ({ status, stderr }: Ended): boolean =>
  status === 1 &&
  // A blank line ends each diagnostic.
  stderr
    .split("\n\n")
    .some((said) => /^error(?:\[E\d{4}\]|:[^]*\n *--> )/m.test(said))

/** The run as home would record it, but never the program's error when rustc or its linker fell over. */
export function recorded({ toolchain, compile, run }: Ran): RustcRun {
  const compileStderr = kept(compile.stderr)
  const stopped = (why: "time" | "output" | "exit"): RustcRun => ({
    outcome: "stopped",
    toolchain,
    compileStderr,
    why,
    stdout: kept(run?.stdout ?? ""),
    stderr: kept(run?.stderr ?? ""),
  })
  if (compile.status !== 0 || run === null)
    return refused(compile)
      ? {
          outcome: "compile-error",
          toolchain,
          code: firstErrorCode(compile.stderr),
          stderr: compileStderr,
          span: null,
        }
      : stopped(compile.stopped ?? "exit")
  if (run.stopped !== null) return stopped(run.stopped)
  // Either stream past what is kept, as home says it.
  if (isCut(run.stdout) || isCut(run.stderr)) return stopped("output")
  const { stdout } = run
  if (run.status === 0)
    return { outcome: "prints", toolchain, compileStderr, stdout }
  if (run.status === PANIC_STATUS)
    return {
      outcome: "panics",
      toolchain,
      compileStderr,
      stdout,
      stderr: run.stderr,
    }
  return stopped("exit")
}

/** The version in `rustc --version`'s line: `1.97.0`. */
export function toolchainOf(versionLine: string): string {
  return /^rustc (\S+)/.exec(versionLine.trim())?.[1] ?? versionLine.trim()
}
