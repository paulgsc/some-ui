#!/usr/bin/env node
// Guardrail: the change-kind record (CLAUDE.md, "Two kinds of pull request").
// The rule lives in packages/eslint/src/commit-trailers.ts.
//
//   node scripts/check-commit-trailers.ts --message-file <path>
//     The commit-msg hook (.husky/commit-msg): the message being written.
//   node scripts/check-commit-trailers.ts <base>..<head>
//     pr.yml: every non-merge commit a pull request adds. Commits a bot
//     wrote (a `name[bot]` author or committer) are exempt.
//   node scripts/check-commit-trailers.ts
//     The same over origin/main..HEAD, for a branch before it is pushed.
//
// Runs on Node's built-in type stripping, with no install (see
// scripts/check-test-layout.ts).
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"

// Relative imports on purpose: Node's type stripping resolves no path aliases.
// oxlint-disable-next-line no-restricted-imports
import {
  callsAtCommit,
  callsInTree,
} from "../packages/eslint/src/calls-record.ts"
// oxlint-disable-next-line no-restricted-imports
import { callPath } from "../packages/eslint/src/calls.ts"
// oxlint-disable-next-line no-restricted-imports
import {
  callIdsOf,
  checkCommitTrailers,
  cleanCommitMessage,
  describeTrailerFinding,
  isBotIdentity,
  siblingsOf,
} from "../packages/eslint/src/commit-trailers.ts"
// oxlint-disable-next-line no-restricted-imports
import { repoRoot } from "../packages/eslint/src/git-tree.ts"

// `hash` is null for the message being written, whose record is the tree's.
type Commit = { label: string; message: string; hash: string | null }

function commitsIn(range: string): Array<Commit> {
  // NUL between fields and RS between commits: neither occurs in a message.
  const out = execFileSync(
    "git",
    [
      "log",
      "--no-merges",
      "--format=%H%x00%an%x00%ae%x00%cn%x00%ce%x00%B%x1e",
      range,
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  )
  const commits: Array<Commit> = []
  for (const record of out.split("\x1e")) {
    const [hash = "", an = "", ae = "", cn = "", ce = "", body = ""] = record
      .replace(/^\n/, "")
      .split("\0")
    if (hash === "") continue
    if (isBotIdentity(an, ae) || isBotIdentity(cn, ce)) continue
    const subject = body.trim().split("\n", 1)[0] ?? ""
    commits.push({
      label: `${hash.slice(0, 10)} ${subject}`,
      message: body,
      hash,
    })
  }
  return commits
}

const args = process.argv.slice(2)
let commits: Array<Commit>
if (args[0] === "--message-file" && args[1]) {
  const message = cleanCommitMessage(readFileSync(args[1], "utf8"))
  commits = [{ label: "this commit", message, hash: null }]
} else {
  commits = commitsIn(args[0] ?? "origin/main..HEAD")
}

const root = repoRoot()

/**
 * The call ids the record holds at `hash`, or in the tree for null; null
 * when it can't be read there.
 */
function recordedCalls(hash: string | null): Set<string> | null {
  let record
  try {
    record = hash === null ? callsInTree(root) : callsAtCommit(root, hash)
  } catch {
    return null
  }
  if (record.layout === "none" || record.calls === null) return null
  return new Set(record.calls.map((call) => call.id))
}

/**
 * The trees a commit's siblings are looked up in: the commit and its parent
 * (a twin the fix deletes is named from the tree it left), or, for the
 * message being written, the index and HEAD.
 */
function treesOf(hash: string | null): Array<string> {
  return hash === null ? [":", "HEAD:"] : [`${hash}:`, `${hash}^:`]
}

function git(args: Array<string>): string | null {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
  } catch {
    // Ignored: git exits non-zero exactly when the object is absent there.
    return null
  }
}

/**
 * Whether `path` (a file or directory) is in any of the commit's trees. The
 * index holds files only, so a directory there is one with a file under it;
 * pathspecs are literal, so a glob or `:` magic names nothing.
 */
function existsAt(hash: string | null, path: string): boolean {
  return treesOf(hash).some((tree) =>
    tree === ":"
      ? (git(["--literal-pathspecs", "ls-files", "--cached", "--", path]) ??
          "") !== ""
      : git(["cat-file", "-e", `${tree}${path}`]) !== null
  )
}

/**
 * The root package.json's scripts in the commit's own tree (the index, for
 * the message being written), never its parent's: a check the commit removes
 * no longer holds the family. Null when it doesn't parse.
 */
function scriptsAt(hash: string | null): Set<string> | null {
  const text = git(["show", `${treesOf(hash)[0] ?? ":"}package.json`])
  if (text === null) return null
  try {
    const manifest: unknown = JSON.parse(text)
    const scripts: unknown =
      typeof manifest === "object" && manifest !== null
        ? Reflect.get(manifest, "scripts")
        : null
    return new Set(
      typeof scripts === "object" && scripts !== null
        ? Object.keys(scripts)
        : []
    )
  } catch {
    // Ignored: the caller says the manifest doesn't parse.
    return null
  }
}

let failed = 0
for (const commit of commits) {
  const lines = checkCommitTrailers(commit.message).map(describeTrailerFinding)
  const ids = callIdsOf(commit.message)
  if (ids.length > 0) {
    const known = recordedCalls(commit.hash)
    if (known === null)
      lines.push(
        `names calls, but the calls record can't be read at this commit (pnpm check:calls says why).`
      )
    for (const id of ids.filter((i) => known !== null && !known.has(i)))
      lines.push(
        `Call: ${id} is not in the record at this commit. Add ${callPath(id)} in the same commit.`
      )
  }
  const siblings = siblingsOf(commit.message)
  const scripts = siblings.some((s) => s.kind === "check")
    ? scriptsAt(commit.hash)
    : new Set<string>()
  for (const sibling of siblings) {
    if (sibling.kind === "path" && !existsAt(commit.hash, sibling.path))
      lines.push(
        `Siblings: ${sibling.path} is not in the repository at this commit or its parent. Name each sibling by its path from the repository root.`
      )
    if (sibling.kind === "check" && scripts === null)
      lines.push(
        `Siblings: pnpm ${sibling.script} can't be looked up: the root package.json is missing or doesn't parse at this commit.`
      )
    if (
      sibling.kind === "check" &&
      scripts !== null &&
      !scripts.has(sibling.script)
    )
      lines.push(
        `Siblings: pnpm ${sibling.script} is not a script in the root package.json at this commit.`
      )
  }
  if (lines.length === 0) continue
  failed += 1
  for (const line of lines) {
    // oxlint-disable-next-line no-console
    console.error(`[commit-trailers] ${commit.label}: ${line}`)
  }
}

if (failed > 0) {
  // oxlint-disable-next-line no-console
  console.error(
    `[commit-trailers] ${failed} commit(s) to fix. See CLAUDE.md "Two kinds of pull request".`
  )
  process.exitCode = 1
} else {
  // oxlint-disable-next-line no-console
  console.log(`[commit-trailers] ok (${commits.length} checked)`)
}
