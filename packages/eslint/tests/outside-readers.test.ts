/**
 * ORD1 (src/outside-readers.ts holds the claim): a test that reads files
 * outside its workspace runs when they change.
 *
 * Proved here: what counts as an outside read (each way a path leaves, over a
 * small tree), and that for each listed file, changed alone, the unit-test
 * job both starts and picks its test. That every test in the tree is listed
 * is `pnpm check:outside-readers`.
 */
import { existsSync, readFileSync } from "node:fs"
import { join, posix } from "node:path"
import { fileURLToPath } from "node:url"
import { worktreeFiles } from "@eslint/git-tree.js"
import {
  covers,
  OUTSIDE_READERS,
  outsideReads,
  readersToRun,
  staleEntries,
  unlistedReaders,
  workspaceOf,
  workspacesOf,
} from "@eslint/outside-readers.js"
import picomatch from "picomatch"
import { describe, expect, it } from "vitest"
import { parse } from "yaml"

const small = workspacesOf(
  new Map([
    ["apps/a", '{"name":"a","dependencies":{"b":"workspace:*"}}'],
    ["packages/b", '{"name":"b","devDependencies":{"c":"workspace:*"}}'],
    ["packages/c", '{"name":"c"}'],
    ["packages/d", '{"name":"d"}'],
  ])
)
const TEST = "apps/a/src/x.test.ts"
const ABSENT = ["packages/d/missing", "apps/NOTES.md"]
const found = (text: string): Array<string> =>
  outsideReads(TEST, text, small, (path) => !ABSENT.includes(path)).map(
    ({ reads }) => reads
  )

describe("what counts as reading outside a workspace", () => {
  it.each([
    [
      "another workspace",
      '"../../../packages/d/x.json"',
      ["packages/d/x.json"],
    ],
    ["in single quotes", "'../../../packages/d/x.json'", ["packages/d/x.json"]],
    ["a template's start", "`../../../packages/d/${n}`", ["packages/d"]],
    ["a file in no workspace", '"../../../scripts/x.sh"', ["scripts/x.sh"]],
    ["the root itself", '"../../../"', ["."]],
    ["from the workspace, where it runs", '"../../NOTES.md"', ["NOTES.md"]],
    ["its own files", '"../lib/x.ts"', []],
    ["a dependency's", '"../../../packages/b/x.ts"', []],
    ["a dependency's dependency's", '"../../../packages/c/x.ts"', []],
    ["nothing there", '"../../../packages/d/missing"', []],
  ])("%s", (_, text, reads) => {
    expect(found(text)).toEqual(reads)
  })

  it("names the line, and only what no entry lists", () => {
    const reads = outsideReads(
      TEST,
      '\n"../../../scripts/x.sh"',
      small,
      () => true
    )
    expect(reads).toEqual([{ test: TEST, line: 2, reads: "scripts/x.sh" }])
    expect(unlistedReaders(reads, [])).toEqual(reads)
    expect(
      unlistedReaders(reads, [
        { test: "apps/a/src/", reads: ["scripts/"], runs: "when-read-changes" },
      ])
    ).toEqual([])
    // Listed, for something else.
    expect(
      unlistedReaders(reads, [
        { test: "apps/a/src/", reads: ["docs/"], runs: "when-read-changes" },
      ])
    ).toEqual(reads)
  })

  it("names an entry's path that isn't there", () => {
    expect(
      staleEntries(
        (path) => path !== "gone",
        [{ test: TEST, reads: ["gone/", "here"], runs: "when-read-changes" }]
      )
    ).toEqual(["gone/"])
  })
})

const ROOT = fileURLToPath(new URL("../../../", import.meta.url))
const files = worktreeFiles(ROOT)
const workspaces = workspacesOf(
  new Map(
    files
      .filter(
        (file) => file.endsWith("/package.json") && !file.includes("fixtures")
      )
      .map((file) => [
        posix.dirname(file),
        readFileSync(join(ROOT, file), "utf8"),
      ])
  )
)

const at = (value: unknown, ...keys: ReadonlyArray<string | number>): unknown =>
  keys.reduce<unknown>((inner, key) => Reflect.get(Object(inner), key), value)

const values = (value: unknown): ReadonlyArray<unknown> =>
  typeof value === "object" && value !== null ? Object.values(value) : []

/** The patterns that start the unit-test job: `node`'s and `ci`'s. */
const starts = ((): ReadonlyArray<string> => {
  const workflow: unknown = parse(
    readFileSync(join(ROOT, ".github/workflows/_detect-changes.yml"), "utf8")
  )
  const steps = values(at(workflow, "jobs")).flatMap(
    (job): ReadonlyArray<unknown> => values(at(job, "steps"))
  )
  const filters: unknown = parse(
    String(
      at(
        steps.find((step) => at(step, "id") === "filter"),
        "with",
        "filters"
      )
    )
  )
  return ["node", "ci"].flatMap((name) => values(at(filters, name)).map(String))
})()

const run = OUTSIDE_READERS.filter(
  (entry) => entry.runs === "when-read-changes"
)

describe("a listed test runs when a file it reads changes (ORD1)", () => {
  it.each(run.flatMap(({ test, reads }) => reads.map((read) => [read, test])))(
    "%s runs %s",
    (read, test) => {
      const file = files.find((path) => covers(read, path)) ?? ""
      expect(existsSync(join(ROOT, file)) && file !== "").toBe(true)
      expect(starts.some((glob) => picomatch(glob, { dot: true })(file))).toBe(
        true
      )
      const dir = workspaceOf(`${test}x`, workspaces) ?? ""
      expect(readersToRun([file], workspaces).get(dir)).toContain(
        test.slice(dir.length + 1)
      )
    }
  )

  it("leaves out one whose own workspace changed, which turbo runs", () => {
    expect(
      readersToRun(
        ["scripts/bucket-prune.sh", "packages/eslint/src/index.ts"],
        workspaces
      ).has("packages/eslint")
    ).toBe(false)
  })

  it("runs nothing for a file no test reads", () => {
    expect(readersToRun(["docs/README.md"], workspaces).size).toBe(0)
  })
})
