/**
 * What the week's readings reach outside the run for (RR39, RR40;
 * paulgsc/some-ui#4153, #4156): each source page as it answers now, and
 * `paulgsc/testing`, where they are published.
 */
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { setTimeout } from "node:timers/promises"
import type { ReadingsFile } from "@rust-rounds/lib/formats/chapter"
import {
  ReadingsFileSchema,
  readingsPath,
  withChapters,
} from "@rust-rounds/lib/formats/chapter"
import { READING_SOURCES } from "@rust-rounds/lib/formats/reading"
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

/** Whose the published passages are, and the notice each licence asks for. */
const LICENCES = "rust-readings/LICENSES.md"

/** Each source `made` quotes that the licences at `path` don't link to. */
async function unnamedIn(
  path: string,
  made: ReadingsFile
): Promise<ReadonlyArray<string>> {
  const licences = existsSync(path) ? await readFile(path, "utf8") : ""
  return Object.values(READING_SOURCES)
    .filter(
      ({ root }) =>
        made.chapters.some(({ url }) => new URL(url).href.startsWith(root)) &&
        !licences.includes(`(${root})`)
    )
    .map(({ name }) => name)
}

/** One try at it, in `tree`: a checkout of this run's own, made here. */
async function publishIn(
  tree: string,
  clone: string,
  made: ReadingsFile
): Promise<Published | { readonly ok: "again"; readonly why: string }> {
  const run = (
    cwd: string,
    cmd: string,
    ...args: ReadonlyArray<string>
  ): string | null => {
    const ran = spawnSync(cmd, args, { cwd, encoding: "utf8" })
    return ran.status === 0
      ? null
      : (ran.error?.message ?? `${ran.stderr}${ran.stdout}`).trim()
  }
  const stale =
    run(clone, "git", "fetch", "-q", "origin", "main") ??
    run(clone, "git", "worktree", "add", "-q", "--detach", tree, "FETCH_HEAD")
  if (stale !== null) return { ok: false, why: stale }
  const path = readingsPath(made.week)
  const file = join(tree, path)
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
  const unnamed = await unnamedIn(join(tree, LICENCES), made)
  if (unnamed.length > 0)
    return {
      ok: false,
      why: `${LICENCES} there doesn't name ${unnamed.join(", ")}: its licence asks for its notice with every copy, so a person adds it there first`,
    }
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, jsonText(withChapters(held?.data ?? null, made)))
  const refused =
    run(tree, "git", "add", "--", path) ??
    run(tree, "python3", "scripts/guard.py", "--staged")
  if (refused !== null) return { ok: false, why: refused }
  if (run(tree, "git", "diff", "--cached", "--quiet") === null)
    return { ok: true, said: `${path}: published already` }
  const message = `data(rust-readings): ${made.week}`
  const uncommitted = run(tree, "git", "commit", "-q", "-m", message)
  if (uncommitted !== null) return { ok: false, why: uncommitted }
  const unpushed = run(tree, "git", "push", "-q", "origin", "HEAD:main")
  return unpushed === null
    ? { ok: true, said: `${path}: published` }
    : { ok: "again", why: unpushed }
}

/**
 * Puts `made`'s chapters in its week's file on `main` of `paulgsc/testing`,
 * through `clone`, a clone of it that can push: read there and not from the
 * web, whose copy may be five minutes old, and read again when another push
 * got in first, so no chapter another run published is dropped. Each try
 * works in a checkout of its own, gone when it ends, so whatever stopped one
 * is not in the next one's way, and the clone's own files are never touched.
 */
export async function publish(
  made: ReadingsFile,
  clone: string
): Promise<Published> {
  // It pushes: never to another repository.
  if (
    !TESTING.test(gitOut(clone, ["remote", "get-url", "origin"]) ?? "") ||
    !TESTING.test(
      gitOut(clone, ["remote", "get-url", "--push", "origin"]) ?? ""
    )
  )
    return { ok: false, why: `${clone} isn't a clone of paulgsc/testing` }
  let why = ""
  for (let tries = 0; tries < PUSH_TRIES; tries += 1) {
    const own = await mkdtemp(join(tmpdir(), "rust-readings-"))
    try {
      const done = await publishIn(join(own, "testing"), clone, made)
      if (done.ok !== "again") return done
      ;({ why } = done)
    } catch (error) {
      return {
        ok: false,
        why: error instanceof Error ? error.message : String(error),
      }
    } finally {
      await rm(own, { recursive: true, force: true })
      gitOut(clone, ["worktree", "prune"])
    }
  }
  return { ok: false, why }
}
