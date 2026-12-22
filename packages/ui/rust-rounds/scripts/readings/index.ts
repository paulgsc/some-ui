/**
 * What the week's readings reach outside the run for (RR39, RR40;
 * paulgsc/some-ui#4153, #4156): each source page as it answers now, and
 * `paulgsc/testing`, where they are published.
 */
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { setTimeout } from "node:timers/promises"
import type { ReadingsFile } from "@rust-rounds/lib/formats/chapter"
import {
  ReadingsFileSchema,
  readingsPath,
  withChapters,
} from "@rust-rounds/lib/formats/chapter"
import { READINGS_FROM } from "@rust-rounds/lib/formats/week-id"
import type {
  Pages,
  SourcePage,
  TicketReadings,
} from "@rust-rounds/lib/monday/reader"
import { NO_PAGES, pagesOf } from "@rust-rounds/lib/monday/reader"
import { gitOut } from "@some-ui/video-render/clones"
import { jsonText, readJson } from "@some-ui/video-render/node"
import { JSDOM } from "jsdom"

/** How long a page may take to answer. */
const ANSWER_MS = 30_000

/** How long to leave a page before asking again. */
const RETRY_MS = 3000

/** One page of a source, asked once more when the first try got no answer or a busy one. */
async function sourcePage(url: string): Promise<SourcePage> {
  let why = ""
  for (const wait of [0, RETRY_MS]) {
    await setTimeout(wait)
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(ANSWER_MS),
      })
      const { status } = response
      if (response.ok)
        return {
          kind: "page",
          doc: new JSDOM(await response.text()).window.document,
        }
      why = `it answered ${status}`
      if (status === 404 || status === 410) return { kind: "wrong", why }
    } catch (error) {
      const cause = error instanceof Error ? (error.cause ?? error) : error
      why = cause instanceof Error ? cause.message : String(cause)
    }
  }
  return { kind: "away", why }
}

/** The pages these tickets' readings are copied from. */
export async function sourcePages(
  tickets: ReadonlyArray<TicketReadings>,
  week: string | null
): Promise<Pages> {
  // `finish` refuses every reading of an earlier week: nothing to fetch.
  if (week === null || week < READINGS_FROM) return NO_PAGES
  const answered = new Map<string, SourcePage>()
  for (const url of pagesOf(tickets)) answered.set(url, await sourcePage(url))
  return (url) => answered.get(url) ?? NO_PAGES(url)
}

/** `paulgsc/testing`, as a clone names where it is from. */
const TESTING = /(?:^|[/:])paulgsc\/testing(?:\.git)?\/?$/

/** How often another push to `paulgsc/testing` may get in first. */
const PUSH_TRIES = 3

/** Whether `made` reached `paulgsc/testing`, or why it didn't. */
export type Published =
  | { readonly ok: true; readonly said: string }
  | { readonly ok: false; readonly why: string }

/**
 * Puts `made`'s chapters in its week's file on `main` of `paulgsc/testing`,
 * through `clone`, a clone of it that can push: read there and not from the
 * web, whose copy may be five minutes old, and read again when another push
 * got in first, so no chapter another run published is dropped.
 */
export async function publish(
  made: ReadingsFile,
  clone: string
): Promise<Published> {
  const run = (cmd: string, args: ReadonlyArray<string>): string | null => {
    const ran = spawnSync(cmd, args, { cwd: clone, encoding: "utf8" })
    return ran.status === 0
      ? null
      : (ran.error?.message ?? `${ran.stderr}${ran.stdout}`).trim()
  }
  const git = (...args: ReadonlyArray<string>): string | null =>
    run("git", args)
  // It resets the clone to `main` and pushes: never another repository's.
  if (!TESTING.test(gitOut(clone, ["remote", "get-url", "origin"]) ?? ""))
    return { ok: false, why: `${clone} isn't a clone of paulgsc/testing` }
  if (gitOut(clone, ["status", "--porcelain"]) !== "")
    return { ok: false, why: `${clone} has changes of its own` }
  const path = readingsPath(made.week)
  const file = join(clone, path)
  let why = ""
  for (let tries = 0; tries < PUSH_TRIES; tries += 1) {
    const stale =
      git("fetch", "-q", "origin", "main") ??
      git("checkout", "-q", "--force", "-B", "main", "FETCH_HEAD")
    if (stale !== null) return { ok: false, why: stale }
    const held = existsSync(file)
      ? ReadingsFileSchema.safeParse(
          await readJson(file).catch((): null => {
            // Ignored: a file that isn't JSON is said below, as one that isn't readings.
            return null
          })
        )
      : null
    if (held?.success === false)
      return { ok: false, why: `${path} there isn't a week's readings` }
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, jsonText(withChapters(held?.data ?? null, made)))
    const refused =
      git("add", "--", path) ?? run("python3", ["scripts/guard.py", "--staged"])
    if (refused !== null) return { ok: false, why: refused }
    if (git("diff", "--cached", "--quiet") === null)
      return { ok: true, said: `${path}: published already` }
    const uncommitted = git(
      "commit",
      "-q",
      "-m",
      `data(rust-readings): ${made.week}`
    )
    if (uncommitted !== null) return { ok: false, why: uncommitted }
    const unpushed = git("push", "-q", "origin", "HEAD:main")
    if (unpushed === null) return { ok: true, said: `${path}: published` }
    why = unpushed
  }
  return { ok: false, why }
}
