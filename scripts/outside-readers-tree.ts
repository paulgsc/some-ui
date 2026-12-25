// The working tree as `packages/eslint/src/outside-readers.ts` reads it, for
// its two scripts: the check and the run.
import { existsSync, readFileSync } from "node:fs"
import { join, posix } from "node:path"

// oxlint-disable-next-line no-restricted-imports
import { repoRoot, worktreeFiles } from "../packages/eslint/src/git-tree.ts"
// oxlint-disable-next-line no-restricted-imports
import type { Workspaces } from "../packages/eslint/src/outside-readers.ts"
// oxlint-disable-next-line no-restricted-imports
import { workspacesOf } from "../packages/eslint/src/outside-readers.ts"

export const ROOT = repoRoot()
export const FILES = worktreeFiles(ROOT)

export const read = (path: string): string =>
  readFileSync(join(ROOT, path), "utf8")

export const exists = (path: string): boolean => existsSync(join(ROOT, path))

/** Every workspace's manifest, and what each depends on. */
export function workspaces(): Workspaces {
  return workspacesOf(
    new Map(
      FILES.filter(
        (file) => file.endsWith("/package.json") && !file.includes("fixtures")
      ).map((file) => [posix.dirname(file), read(file)])
    )
  )
}
