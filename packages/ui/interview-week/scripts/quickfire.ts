/**
 * The Quickfire routine (QF5, paulgsc/some-ui#4474): `pull`, `prepare`,
 * `finish` and `put`, as `./monday.ts` does for the interview week.
 * `QUICKFIRE-ROUTINE.md` says when each runs; the model only writes the
 * values file between `prepare` and `finish`.
 */
import { execFileSync } from "node:child_process"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout } from "node:timers/promises"
import {
  RESUME_DATA,
  resumeEmployers,
} from "@interview-week/lib/monday/employers"
import { essayWeekOf } from "@interview-week/lib/quickfire/essay"
import { finishQuickfire } from "@interview-week/lib/quickfire/finish"
import type { Proving } from "@interview-week/lib/quickfire/finish"
import { indexSets } from "@interview-week/lib/quickfire/owed"
import type { Bundle, Published } from "@interview-week/lib/quickfire/routine"
import {
  KEY_FILE,
  prepareQuickfire,
  SET_FILE,
} from "@interview-week/lib/quickfire/routine"
import { pacificDay } from "@some-ui/core-utils"
import { prove, proveReact } from "@some-ui/program-proof/node"
import type { Listed, Mailbox } from "@some-ui/video-render/node"
import {
  fail,
  get,
  jsonFilesIn,
  jsonText,
  list,
  mailboxFromEnv,
  newestNamed,
  readJson,
  transcriptName,
} from "@some-ui/video-render/node"
import { z } from "zod"

import { remadeBundle, root, routineCommand, writeOut } from "./routine"

/** The newest of home's Quickfire indexes: the greatest name, as the README says. */
const QUICKFIRE_INDEX = /^index-quickfire-\d{8}T\d{9}Z\.json$/

/** Copies each of `folder`'s items `wanted` takes to `<dir>/<folder>`; how many. */
async function copy(
  mailbox: Mailbox,
  dir: string,
  folder: string,
  wanted: (item: Listed) => boolean
): Promise<number> {
  await mkdir(join(dir, folder), { recursive: true })
  const items = (await list(mailbox, folder)).filter((item) => wanted(item))
  for (const item of items)
    await writeFile(
      join(dir, folder, item.name),
      jsonText(await get(mailbox, folder, item))
    )
  return items.length
}

/** The sets, their keys and the essays put so far, home's newest record of what was picked, and the words of every take it names. */
async function pull(dir: string): Promise<void> {
  const mailbox = mailboxFromEnv()
  const brief = await copy(
    mailbox,
    dir,
    "brief",
    ({ name }) => SET_FILE.test(name) || essayWeekOf(name) !== null
  )
  const keys = await copy(mailbox, dir, "quickfire-key", ({ name }) =>
    KEY_FILE.test(name)
  )
  const newest = newestNamed(await list(mailbox, "index"), QUICKFIRE_INDEX)
  const index = newest === null ? null : await get(mailbox, "index", newest)
  await writeFile(join(dir, "index.json"), jsonText(index))
  const takes = new Set(
    indexSets(index).flatMap(({ cards }) =>
      cards.flatMap((card) => card.takes.map(({ take }) => take))
    )
  )
  const heard = await copy(mailbox, dir, "transcript", ({ name }) =>
    takes.has(transcriptName(name)?.note ?? "")
  )
  console.log(
    `pulled ${brief} sets and essays, ${keys} keys, ${newest === null ? "no Quickfire index (home has put none yet)" : newest.name}, ${heard} transcripts of ${takes.size} takes`
  )
}

/** The public sample cards. */
const PublishedSchema = z.array(
  z.object({
    cards: z.array(
      z.object({
        subject: z.string(),
        concept: z.object({ id: z.string(), name: z.string() }),
        question: z.string(),
        code: z.object({ text: z.string() }).optional(),
      })
    ),
  })
)

async function published(): Promise<ReadonlyArray<Published>> {
  const path = "packages/ui/interview-week/src/lib/quickfire/sample.json"
  return PublishedSchema.parse(await readJson(join(root(), path))).flatMap(
    ({ cards }) => cards
  )
}

async function preparedIn(dir: string, now: Date): Promise<Bundle> {
  return prepareQuickfire({
    now,
    brief: await jsonFilesIn(join(dir, "brief")),
    keys: await jsonFilesIn(join(dir, "quickfire-key")),
    index: await readJson(join(dir, "index.json")),
    transcripts: await jsonFilesIn(join(dir, "transcript")),
    published: await published(),
  })
}

async function prepareIn(dir: string, now: Date): Promise<void> {
  const bundle = await preparedIn(dir, now)
  await writeFile(join(dir, "bundle.json"), jsonText(bundle))
  console.log(
    [
      `sets owed: ${bundle.sets.map(({ id }) => id).join(", ") || "none"}`,
      ...bundle.sets.map(
        ({ id, cards }) =>
          `${id} asks again: ${cards.flatMap(({ again }) => (again === null ? [] : [`${again.id} (${again.why})`])).join(", ") || "nothing"}`
      ),
      `essays owed: ${bundle.essays.map(({ week }) => week).join(", ") || "none"}`,
      ...bundle.waiting.map(
        ({ week, why, takes }) =>
          `waiting: ${week}, ${why}${takes.length === 0 ? "" : `; takes with no words: ${takes.join(", ")}`}`
      ),
      ...bundle.unheard.map(
        (id) =>
          `home hasn't sent what was picked in ${id}: what was missed there comes back in a later week`
      ),
      ...bundle.unread.map(({ name, why }) => `unread: ${name}, ${why}`),
    ].join("\n")
  )
}

/** How long a documentation page may take to answer. */
const ANSWER_MS = 30_000

/** The page at `url`, asked for once more when the first try got none. */
const page: Proving["page"] = async (url) => {
  let why = ""
  for (const wait of [0, 3000]) {
    await setTimeout(wait)
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(ANSWER_MS),
      })
      if (response.ok)
        return { ok: true, html: await response.text(), at: response.url }
      why = `it answered ${response.status}`
    } catch (error) {
      const cause = error instanceof Error ? (error.cause ?? error) : error
      why = cause instanceof Error ? cause.message : String(cause)
    }
  }
  return { ok: false, why }
}

async function finishIn(dir: string): Promise<void> {
  const bundle = await remadeBundle(dir, (now) => preparedIn(dir, now))
  const top = root()
  const finished = await finishQuickfire({
    bundle,
    values: await readJson(join(dir, "values.json")),
    proving: {
      run: async (subject, program) =>
        subject === "react"
          ? proveReact(program)
          : { run: await prove(subject, program) },
      page,
    },
    published: await published(),
    commit: execFileSync("git", ["-C", top, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim(),
    date: pacificDay(new Date(bundle.now)),
    resumeEmployers: resumeEmployers(
      await readFile(join(top, RESUME_DATA), "utf8")
    ),
  })
  await writeOut(dir, { ok: true, files: finished.files })
  if (finished.leftOut.length > 0)
    console.log(
      `takes left out of the essay to keep its length: ${finished.leftOut.join(", ")}`
    )
  if (finished.problems.length > 0)
    fail([
      "not ready, so left out of what put sends:",
      ...finished.problems.map((problem) => `- ${problem}`),
    ])
}

await routineCommand("quickfire", {
  pull,
  prepare: prepareIn,
  finish: finishIn,
})
