/**
 * Proves a program (RR41, paulgsc/some-ui#4475): compiles and runs it with
 * its language's own tools, in a box where the routine's environment is out
 * of its reach (`./apart`, PA1), and says what they did.
 *
 * Where that box can't be had, or a tool is missing in it, nothing is
 * proved: `NothingRun`, never a run that blames the program.
 */
import { existsSync } from "node:fs"
import {
  chmod,
  cp,
  mkdir,
  readFile,
  realpath,
  writeFile,
} from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { z } from "zod"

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
    const ran = compile.status === 0 ? run(["./main"], RUN_SECONDS) : null
    return recorded({ toolchain, compile, run: ran })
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
  const name = `@typescript/typescript-${process.platform}-${process.arch}`
  try {
    // From `typescript` itself, the one package pnpm links the binary's to.
    const typescript = createRequire(import.meta.url).resolve(
      "typescript/package.json"
    )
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

/** The React program's file, which holds JSX. */
const REACT_FILE = "main.tsx"

/** What a React program may import, and the page it renders in: this package's own, at its versions. */
const REACT_PACKAGES = [
  "react",
  "react-dom",
  "@types/react",
  "@types/react-dom",
  "happy-dom",
] as const

/**
 * Copies `name`, as `from` depends on it, and all it depends on into the
 * box's `node_modules`, and gives its version. Types a package only depends
 * on for its own (`@types/node`) stay behind.
 */
async function copyPackage(
  work: string,
  name: string,
  from: string,
  seen: Set<string> = new Set()
): Promise<string> {
  const lookup = createRequire(from).resolve.paths(name) ?? []
  const folder = lookup
    .map((path) => join(path, name))
    .find((path) => existsSync(join(path, "package.json")))
  if (folder === undefined)
    throw new NothingRun([
      `nothing was run: ${name} isn't installed; run pnpm install`,
    ])
  const manifest = join(folder, "package.json")
  const { version, dependencies = {} } = ManifestSchema.parse(
    JSON.parse(await readFile(manifest, "utf8"))
  )
  if (seen.has(name)) return version
  seen.add(name)
  await cp(folder, join(work, "node_modules", name), {
    recursive: true,
    dereference: true,
  })
  const real = await realpath(manifest)
  for (const dependency of Object.keys(dependencies))
    if (!dependency.startsWith("@types/"))
      await copyPackage(work, dependency, real, seen)
  return version
}

const ManifestSchema = z.object({
  version: z.string(),
  dependencies: z.record(z.string(), z.string()).optional(),
})

/**
 * The names a page has which stay node's own: its clock, its console and
 * what works on any value. Every node from 22.18 has them, so none is missed.
 */
const NODES = [
  ...["atob", "btoa", "console", "crypto", "performance"],
  ...["clearImmediate", "clearInterval", "clearTimeout"],
  ...["global", "globalThis", "process", "queueMicrotask"],
  ...["setImmediate", "setInterval", "setTimeout", "structuredClone"],
]

/**
 * Gives a React program the page it renders in before its first line: every
 * name a browser's window has, since tsc takes them all and one missing would
 * throw where a browser doesn't. A name node has too is the page's, but
 * for those in `NODES`: a node to come may have more (from 25, a
 * `localStorage` that holds nothing), and the web's classes take one another: node's `FormData` refuses a form,
 * which React only logs, so its action would seem never to run. JavaScript's
 * own names, node's timers and its console stay node's, and the page throws
 * JavaScript's own errors. A page's `fetch` answers nothing: node's `fetch` sends a page's
 * form as "[object Object]", so a program stands in for the answer it is about.
 */
const PAGE = `import { Window } from "happy-dom"
import { runInNewContext } from "node:vm"
const window = new Window()
const kept = new Set([
  ...runInNewContext("Object.getOwnPropertyNames(globalThis)"),
  ...${JSON.stringify(NODES)},
])
for (const name of ["Error", "RangeError", "SyntaxError", "TypeError"]) window[name] = globalThis[name]
const names = new Set()
for (let from = window; from !== null && from !== Object.prototype; from = Object.getPrototypeOf(from))
  for (const name of Object.getOwnPropertyNames(from)) names.add(name)
for (const name of names) {
  if (kept.has(name)) continue
  const value = window[name]
  if (value === undefined) continue
  // A method keeps its window; a class is itself.
  const bound = typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value
  Object.defineProperty(globalThis, name, { value: bound, writable: true, configurable: true })
}
window.fetch = () => {
  throw new Error("fetch answers nothing in a proof: give the program one of its own")
}
// One fetch by either name, so one a program stands in is the one it calls.
Object.defineProperty(globalThis, "fetch", {
  get: () => window.fetch,
  set: (own) => { window.fetch = own },
  configurable: true,
})
globalThis.window = window
globalThis.IS_REACT_ACT_ENVIRONMENT = true
`

/** `source` compiled and run as TypeScript; with `react`, as a program that may import React. */
const typeScriptIn = (
  source: string,
  react: boolean
): Promise<{ run: Runs["typescript"]; react: string }> =>
  apart(async ({ work, run }) => {
    const { compiler } = LANGUAGE_FACTS.typescript
    const file = react ? REACT_FILE : LANGUAGE_FACTS.typescript.file
    // A copy, since this checkout may be under the home the box covers.
    await cp(tscFolder(), join(work, TSC_HOME), { recursive: true })
    const tsc = `./${TSC_HOME}/${compiler}`
    const toolchain = versionOf(
      run,
      [tsc, "--version"],
      "tsc doesn't run here"
    ).replace(/^Version /, "")
    const [node = "", erases] = versionOf(
      run,
      [
        ...NODE,
        "-p",
        "`${process.versions.node} ${process.features.typescript}`",
      ],
      "node isn't here, or is only under the home a program can't see"
    ).split(" ")
    if (erases !== "strip" && erases !== "transform")
      throw new NothingRun([
        `nothing was run: node ${node} can't run TypeScript by erasing its types; use 22.18 or later`,
      ])
    await writeFile(join(work, file), source)
    // A module, as this repository's own packages are.
    await writeFile(join(work, "package.json"), '{ "type": "module" }\n')
    let version = ""
    if (react) {
      const seen = new Set<string>()
      const versions = new Map<string, string>()
      for (const name of REACT_PACKAGES)
        versions.set(name, await copyPackage(work, name, import.meta.url, seen))
      version = versions.get("react") ?? ""
      await writeFile(join(work, "page.js"), PAGE)
      // The box's own user writes what tsc makes of the program.
      await mkdir(join(work, "made"))
      await chmod(join(work, "made"), 0o777)
    }
    const compile = run(
      [
        tsc,
        file,
        "--pretty",
        ...TSC_FLAGS.filter((flag) => !react || flag !== "--noEmit"),
        ...(react ? ["--jsx", "react-jsx", "--outDir", "made"] : []),
      ],
      COMPILE_SECONDS
    )
    const ran =
      compile.status === 0
        ? run(
            [
              ...NODE,
              "--disable-warning=ExperimentalWarning",
              ...(react ? ["--import", "./page.js", "made/main.js"] : [file]),
            ],
            RUN_SECONDS
          )
        : null
    return {
      run: typeScriptRun({ source, file, toolchain, node, compile, run: ran }),
      react: version,
    }
  })

const proveTypeScript = async (source: string): Promise<Runs["typescript"]> =>
  (await typeScriptIn(source, false)).run

/**
 * What a React program does, and the React it ran with: TypeScript that may
 * import `react` and `react-dom`, in a page of its own (happy-dom), so a card
 * about a hook is proved by React itself (#4474).
 */
export const proveReact = (
  source: string
): Promise<{ run: Runs["typescript"]; react: string }> =>
  typeScriptIn(source, true)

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
