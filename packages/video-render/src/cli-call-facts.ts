/**
 * The weekly call's facts for the render command's `call-facts` (`cli.ts`),
 * from GitHub's search through the `gh` command and the calls record on
 * this checkout's history.
 */

import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { callsAtCommit } from "@some-ui/eslint-kit/calls"
import type { Call } from "@some-ui/eslint-kit/calls"
import { z } from "zod"

import { ASK_LABEL, callOptionsOf, readAskIssue } from "./ask"
import {
  callsEntered,
  changeOf,
  trailersOf,
  whereWeAreOf,
  whyOf,
} from "./call-facts"
import type { CallFacts } from "./call-facts"
import { commandProgress } from "./command-progress"
import { fail, Refused } from "./node"
import { WORK_REPOS } from "./refs"

const run = promisify(execFile)

/** GitHub's search answers at most this many results to one query. */
const SEARCH_MOST = 1000

const ghArgs = (
  endpoint: string,
  q: string,
  more: Array<string>
): Array<string> => ["api", "-X", "GET", endpoint, "-f", `q=${q}`, ...more]

/**
 * Every result of a GitHub search, as `schema` reads each `jq` line, or a
 * refusal naming the query: GitHub's own failure, a result set it cut short
 * or capped, or a result that isn't what the query asks for.
 */
async function search<T>(
  endpoint: "search/issues" | "search/commits",
  q: string,
  jq: string,
  schema: z.ZodType<T>
): Promise<Array<T>> {
  try {
    const head = await run(
      "gh",
      ghArgs(endpoint, q, [
        "-f",
        "per_page=1",
        "--jq",
        "[.total_count, .incomplete_results]",
      ])
    )
    const [total, incomplete] = z
      .tuple([z.number(), z.boolean()])
      .parse(JSON.parse(head.stdout))
    if (incomplete || total > SEARCH_MOST)
      fail([
        `GitHub's search for "${q}" gave ${incomplete ? "an incomplete answer" : `${total} results, past its ${SEARCH_MOST}`}: narrow the days and run it again.`,
      ])
    const { stdout } = await run(
      "gh",
      ghArgs(endpoint, q, ["-f", "per_page=100", "--paginate", "--jq", jq]),
      { maxBuffer: 64 * 1024 * 1024 }
    )
    return stdout
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => schema.parse(JSON.parse(line)))
  } catch (e) {
    if (e instanceof Refused) throw e
    return fail([`GitHub's search for "${q}" failed:`, String(e)])
  }
}

const PullHit = z.object({
  number: z.number(),
  title: z.string(),
  author: z.string(),
  mergedAt: z.string(),
})
const CommitHit = z.object({ sha: z.string(), message: z.string() })
const IssueHit = z.object({
  number: z.number(),
  title: z.string(),
  createdAt: z.string(),
  body: z.string(),
})

/**
 * The calls record on this checkout's history as it stood at `day`'s start
 * (UTC), and whether it was the folder: null when there was none yet. The weekly run starts from some-ui's
 * `main` (`CALL-ROUTINE.md`, step 1), with history back to the week's start.
 */
async function recordAt(day: string): Promise<{
  readonly calls: ReadonlyArray<Call>
  readonly folder: boolean
} | null> {
  const root = (
    await run("git", ["rev-parse", "--show-toplevel"])
  ).stdout.trim()
  const commit = (
    await run("git", [
      "-C",
      root,
      "rev-list",
      "-1",
      "--first-parent",
      `--before=${day}T00:00:00Z`,
      "HEAD",
    ])
  ).stdout.trim()
  if (commit === "")
    fail([
      `no commit before ${day} on this checkout: fetch main's history back to the week's start`,
    ])
  const record = callsAtCommit(root, commit)
  if (record.layout === "none") return null
  if (record.calls === null)
    return fail([
      `the calls record at ${commit} could not be read (pnpm check:calls says why)`,
    ])
  return { calls: record.calls, folder: record.layout === "folder" }
}

/** The day after `day`. */
const dayAfter = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10)

/** The weekly call's facts for `from`..`to`, both days included. */
export async function callFacts(from: string, to: string): Promise<CallFacts> {
  const facts: CallFacts = {
    week: { from, to },
    pulls: [],
    calls: [],
    promises: [],
    asks: [],
    epics: [],
  }
  const after = await recordAt(dayAfter(to))
  if (after !== null)
    facts.calls.push(
      ...callsEntered((await recordAt(from))?.calls ?? null, after.calls, {
        byDay: after.folder,
      })
    )
  for (const [i, repo] of WORK_REPOS.entries()) {
    commandProgress().step({
      name: `asking GitHub about ${repo}, repository`,
      of: { index: i + 1, total: WORK_REPOS.length },
    })
    const changes = new Map<number, "story" | "defect">()
    const commits = await search(
      "search/commits",
      `repo:paulgsc/${repo} committer-date:${from}..${to} "Change-Kind:"`,
      ".items[] | {sha, message: .commit.message}",
      CommitHit
    )
    for (const c of commits) {
      const trailers = trailersOf(c.message)
      if (trailers.length > 0)
        facts.promises.push({ repo, sha: c.sha, trailers })
      const kind = changeOf(c.message)
      if (kind) changes.set(kind.pull, kind.change)
    }
    const pulls = await search(
      "search/issues",
      `repo:paulgsc/${repo} is:pr is:merged merged:${from}..${to}`,
      '.items[] | {number, title, author: (.user.login // "ghost"), mergedAt: .pull_request.merged_at}',
      PullHit
    )
    for (const p of pulls) {
      const change = changes.get(p.number)
      facts.pulls.push({
        repo,
        number: p.number,
        title: p.title,
        author: p.author,
        mergedAt: p.mergedAt,
        ...(change === undefined ? {} : { change }),
      })
    }
    const asks = await search(
      "search/issues",
      `repo:paulgsc/${repo} is:issue is:open label:${ASK_LABEL}`,
      '.items[] | {number, title, createdAt: .created_at, body: (.body // "")}',
      IssueHit
    )
    for (const a of asks) {
      const { id, ask, problems } = readAskIssue(repo, a)
      facts.asks.push({
        id,
        repo,
        number: a.number,
        title: a.title,
        createdAt: a.createdAt,
        ask,
        options: ask === null ? null : callOptionsOf(ask),
        problems,
      })
    }
    const epics = await search(
      "search/issues",
      `repo:paulgsc/${repo} is:issue label:epic updated:${from}..${to}`,
      '.items[] | {number, title, createdAt: .created_at, body: (.body // "")}',
      IssueHit
    )
    for (const e of epics)
      facts.epics.push({
        repo,
        number: e.number,
        title: e.title,
        why: whyOf(e.body),
        whereWeAre: whereWeAreOf(e.body),
      })
  }
  facts.pulls.sort((a, b) => a.mergedAt.localeCompare(b.mergedAt))
  return facts
}
