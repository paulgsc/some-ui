#!/usr/bin/env node
// Guardrail: ORD1 (#4306). A test that names a path out of its workspace, to
// files its workspace doesn't depend on, is listed in
// packages/eslint/src/outside-readers.ts with what it reads, so
// scripts/run-outside-readers.ts runs it when they change; and the list names
// only paths that are there. Whole-tree, with no install, as
// check-test-layout.ts is.
// oxlint-disable-next-line no-restricted-imports
import {
  isTestCode,
  outsideReads,
  staleEntries,
  unlistedReaders,
} from "../packages/eslint/src/outside-readers.ts"
import { exists, FILES, read, workspaces } from "./outside-readers-tree.ts"

const graph = workspaces()
const reads = FILES.filter((file) => isTestCode(file) && exists(file)).flatMap(
  (file) => outsideReads(file, read(file), graph, exists)
)
const problems = [
  ...unlistedReaders(reads).map(
    ({ test, line, reads: path }) =>
      `${test}:${String(line)} reads ${path === "." ? "from the repo root" : path}, which its workspace doesn't depend on: a change there alone wouldn't run it. Declare the dependency, move the test to the package that owns the file, or list it in packages/eslint/src/outside-readers.ts.`
  ),
  ...staleEntries(exists).map(
    (path) =>
      `packages/eslint/src/outside-readers.ts names ${path}, which isn't there.`
  ),
]

for (const problem of problems) {
  // oxlint-disable-next-line no-console
  console.error(`[outside-readers] ${problem}`)
}
if (problems.length > 0) process.exitCode = 1
// oxlint-disable-next-line no-console
else console.log(`[outside-readers] ok (${String(reads.length)} paths)`)
