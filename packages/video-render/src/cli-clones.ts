/**
 * The clones the render command reads (`cli.ts`): the ones `--repo` and
 * `--at` name, and the files at a commit in them, for `cards-check` and
 * `cards-stale`.
 */

import { execFileSync } from "node:child_process"

import type { ReadFile } from "@some-ui/core-utils"
import { SOURCE_REPO } from "./claims"
import { fail, here } from "./node"

/** Each `<owner/repo>=<value>` given to `flag`, by its repository. */
export function pairsOf(
  flag: string,
  given: ReadonlyArray<string>
): ReadonlyMap<string, string> {
  const pairs = new Map<string, string>()
  for (const pair of given) {
    const at = pair.indexOf("=")
    const repo = pair.slice(0, at)
    const value = pair.slice(at + 1)
    if (at < 1 || !SOURCE_REPO.test(repo) || value === "")
      fail([`${flag} ${pair}: it isn't <owner/repo>=<value>`])
    if (pairs.has(repo)) fail([`${flag} names ${repo} twice`])
    pairs.set(repo, value)
  }
  return pairs
}

/** Each `--repo <owner/repo>=<clone>`, refusing a folder that isn't one. */
export function clonesOf(
  given: ReadonlyArray<string>
): ReadonlyMap<string, string> {
  const clones = new Map<string, string>()
  for (const [repo, path] of pairsOf("--repo", given)) {
    const dir = here(path)
    if (gitOut(dir, ["rev-parse", "--git-dir"]) === undefined)
      fail([`--repo ${repo}=${path}: it isn't a clone`])
    clones.set(repo, dir)
  }
  return clones
}

/**
 * Refuses a repository given that nothing cites: a misspelt name would
 * otherwise leave the repository it meant unchecked.
 */
export function unknownRepos(
  given: ReadonlyMap<string, string>,
  cited: ReadonlySet<string>,
  why: string
): void {
  const unknown = [...given.keys()].filter((repo) => !cited.has(repo))
  if (unknown.length > 0)
    fail(
      unknown.map(
        (repo) =>
          `${repo}: ${why} (it cites ${[...cited].join(", ") || "nothing"})`
      )
    )
}

/** What `git` prints in `dir`, or `undefined` when it refuses. */
export function gitOut(
  dir: string,
  args: ReadonlyArray<string>
): string | undefined {
  try {
    return execFileSync("git", ["-C", dir, ...args], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
  } catch {
    return undefined
  }
}

/**
 * A file at a commit, read from the clone given for its repository: no
 * clone, or a clone without that commit (a shallow one), reads nothing.
 */
export function readAt(clones: ReadonlyMap<string, string>): ReadFile {
  return (repo, commit, path) => {
    const dir = clones.get(repo)
    if (dir === undefined) return { kind: "no-clone" }
    if (gitOut(dir, ["cat-file", "-e", `${commit}^{commit}`]) === undefined)
      return { kind: "no-commit" }
    // A folder, or nothing, at that path is no file to cite.
    if (gitOut(dir, ["cat-file", "-t", `${commit}:${path}`]) !== "blob")
      return { kind: "absent" }
    try {
      // The blob's own bytes, untrimmed: a line count is the file's own,
      // and no attribute or filter rewrites them.
      const text = execFileSync(
        "git",
        ["-C", dir, "cat-file", "blob", `${commit}:${path}`],
        { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
      )
      return { kind: "file", text }
    } catch (e) {
      return fail([`${repo} ${path} at ${commit} couldn't be read:`, String(e)])
    }
  }
}
