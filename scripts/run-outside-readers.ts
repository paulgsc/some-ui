#!/usr/bin/env node
// Runs the tests that read files outside their workspace, for the files
// changed since `--base` (default HEAD^1, a pull request's merge commit in
// CI): ORD1, packages/eslint/src/outside-readers.ts. pr.yml's unit-test job
// runs it after turbo's own, which selects by workspace and can't know of
// these.
import { execFileSync } from "node:child_process"
import { parseArgs } from "node:util"

// oxlint-disable-next-line no-restricted-imports
import { gitOrNull } from "../packages/eslint/src/git-tree.ts"
// oxlint-disable-next-line no-restricted-imports
import { readersToRun } from "../packages/eslint/src/outside-readers.ts"
import { ROOT, workspaces } from "./outside-readers-tree.ts"

const { values } = parseArgs({
  options: { base: { type: "string", default: "HEAD^1" } },
})
const diff = gitOrNull(ROOT, [
  "diff",
  "--name-only",
  "--no-renames",
  "-z",
  values.base,
])
if (diff === null) throw new Error(`no such base: ${values.base}`)

const run = readersToRun(diff.split("\0").filter(Boolean), workspaces())
const pnpm = (args: ReadonlyArray<string>): void => {
  execFileSync("pnpm", [...args], { cwd: ROOT, stdio: "inherit" })
}
if (run.size > 0) {
  // What each imports from the workspaces it does depend on.
  pnpm([
    ...["turbo", "run", "build", "--output-logs=errors-only"],
    ...[...run.keys()].map((dir) => `--filter={./${dir}}^...`),
  ])
}
for (const [dir, tests] of run) {
  // oxlint-disable-next-line no-console
  console.log(`[outside-readers] ${dir}: ${tests.join(", ")}`)
  // Each workspace's runs, so one failure doesn't hide the next.
  try {
    pnpm(["--filter", `./${dir}`, "exec", "vitest", "run", ...tests])
  } catch {
    process.exitCode = 1
  }
}
// oxlint-disable-next-line no-console
if (run.size === 0) console.log("[outside-readers] none to run")
