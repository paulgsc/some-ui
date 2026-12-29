/**
 * Proves a program (RR41, paulgsc/some-ui#4475): compiles and runs it with
 * its language's own tools, in a box where the routine's environment is out
 * of its reach (`./apart`, PA1), and says what they did.
 *
 * Where that box can't be had, or a tool is missing in it, nothing is
 * proved: `NothingRun`, never a run that blames the program.
 */
import { cp, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"

import type { Apart } from "./apart"
import { apart, NothingRun } from "./apart"
import type { Language } from "./language"
import { LANGUAGE_FACTS } from "./language"
import type { Runs } from "./proof"
import { recorded, RUSTC_FLAGS, toolchainOf } from "./rust-run"
import { TSC_FLAGS } from "./typescript"
import { typeScriptRun } from "./typescript-run"

/** How long a program may take to compile. */
const COMPILE_SECONDS = 60

/** A run's limit, as home's sandbox stops a program that waits or loops. */
const RUN_SECONDS = 5

/** The version a tool in the box says it is, or a refusal when it can't. */
function versionOf(
  run: Apart["run"],
  command: ReadonlyArray<string>,
  missing: string
): string {
  const said = run(command, COMPILE_SECONDS)
  if (said.status !== 0)
    throw new NothingRun([
      `nothing was run: ${missing}`,
      said.stderr.trim() || said.stdout.trim(),
    ])
  return said.stdout.trim()
}

const proveRust = (source: string): Promise<Runs["rust"]> =>
  apart(async ({ work, run }) => {
    const { compiler, file } = LANGUAGE_FACTS.rust
    const toolchain = toolchainOf(
      versionOf(
        run,
        [compiler, "--version"],
        "rustc isn't here; install a current stable rustc"
      )
    )
    await writeFile(join(work, file), source)
    const compile = run(
      [compiler, file, ...RUSTC_FLAGS, "-o", "main"],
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

/** node with none of the routine's own options for it, which aren't the program's. */
const NODE = ["env", "-u", "NODE_OPTIONS", "node"] as const

/** Where the box keeps the compiler, inside its folder. */
const TSC_HOME = ".tsc"

/**
 * The folder holding the pinned tsc: its binary and the `lib.*.d.ts` it reads
 * beside it, for this machine.
 */
function tscFolder(): string {
  // From `typescript` itself, the one package pnpm links the binary's to.
  const typescript = createRequire(import.meta.url).resolve(
    "typescript/package.json"
  )
  const name = `@typescript/typescript-${process.platform}-${process.arch}`
  try {
    return join(
      dirname(createRequire(typescript).resolve(`${name}/package.json`)),
      "lib"
    )
  } catch {
    throw new NothingRun([
      `nothing was run: ${name}, the TypeScript compiler, isn't installed; run pnpm install`,
    ])
  }
}

const proveTypeScript = (source: string): Promise<Runs["typescript"]> =>
  apart(async ({ work, run }) => {
    const { compiler, file } = LANGUAGE_FACTS.typescript
    // A copy, since this checkout may be under the home the box covers.
    await cp(tscFolder(), join(work, TSC_HOME), { recursive: true })
    const tsc = `./${TSC_HOME}/${compiler}`
    const toolchain = versionOf(
      run,
      [tsc, "--version"],
      "tsc doesn't run here"
    ).replace(/^Version /, "")
    const node = versionOf(
      run,
      [...NODE, "--version"],
      "node isn't here, or is only under the home a program can't see"
    ).replace(/^v/, "")
    await writeFile(join(work, file), source)
    // A module, as this repository's own packages are.
    await writeFile(join(work, "package.json"), '{ "type": "module" }\n')
    const compile = run([tsc, file, "--pretty", ...TSC_FLAGS], COMPILE_SECONDS)
    const ran =
      compile.status === 0
        ? run(
            [...NODE, "--disable-warning=ExperimentalWarning", file],
            RUN_SECONDS
          )
        : null
    return typeScriptRun({ source, toolchain, node, compile, run: ran })
  })

/** Each language's prover: a new language owes one. */
const PROVERS: {
  readonly [L in Language]: (source: string) => Promise<Runs[L]>
} = { rust: proveRust, typescript: proveTypeScript }

/** What `source` does, compiled and run once as its language's program. */
export function prove<L extends Language>(
  language: L,
  source: string
): Promise<Runs[L]> {
  return PROVERS[language](source)
}

/** The least program of each language that compiles and runs. */
const LEAST: Readonly<Record<Language, string>> = {
  rust: "fn main() {}\n",
  typescript: "export {}\n",
}

/** Refuses (`NothingRun`) unless a program in `language` compiles and runs here. */
export async function provesHere(language: Language): Promise<void> {
  const run = await prove(language, LEAST[language])
  if (run.outcome !== "prints")
    throw new NothingRun([
      `nothing was run: ${LANGUAGE_FACTS[language].compiler} can't compile and run a program here`,
      "compileStderr" in run ? run.compileStderr.trim() : "",
      "stderr" in run ? run.stderr.trim() : "",
    ])
}
