/**
 * The Quickfire routine's readings (paulgsc/some-ui#4697): `pull`, `prepare`,
 * `finish` and `put`, as `./quickfire.ts` has for its cards, and apart from
 * them, so neither holds the other back. `QUICKFIRE-ROUTINE.md`, "Readings",
 * says when each runs; the model only writes the values file between
 * `prepare` and `finish`.
 */
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { SET_FILE } from "@interview-week/lib/quickfire/routine"
import { finishReadings } from "@interview-week/lib/reading/finish"
import { answeredIn, prepareReadings } from "@interview-week/lib/reading/owed"
import type { ReadingBundle } from "@interview-week/lib/reading/owed"
import {
  fail,
  get,
  jsonFilesIn,
  jsonText,
  list,
  mailboxFromEnv,
  readJson,
  transcriptName,
} from "@some-ui/video-render/node"
import { z } from "zod"

import { PROVING } from "./proving"
import { remadeBundle, routineCommand, writeOut } from "./routine"

const ANSWERED = "answered.json"
const QuickfireSchema = z.object({ of: z.literal("quickfire") })

/** Which notes have an answer, each transcript of the rest said in Quickfire, and the sets they speak of. */
async function pull(dir: string): Promise<void> {
  const mailbox = mailboxFromEnv()
  const [live, archived] = await Promise.all([
    list(mailbox, "brief"),
    list(mailbox, "brief", "archived"),
  ])
  const answered = answeredIn([...live, ...archived].map(({ name }) => name))
  await writeFile(join(dir, ANSWERED), jsonText([...answered]))
  for (const folder of ["transcript", "brief"])
    await mkdir(join(dir, folder), { recursive: true })
  const sets = live.filter(({ name }) => SET_FILE.test(name))
  for (const set of sets)
    await writeFile(
      join(dir, "brief", set.name),
      jsonText(await get(mailbox, "brief", set))
    )
  const items = (await list(mailbox, "transcript")).filter(
    ({ name }) => !answered.has(transcriptName(name)?.note ?? "")
  )
  let pulled = 0
  for (const item of items) {
    const body = await get(mailbox, "transcript", item)
    if (!QuickfireSchema.safeParse(body).success) continue
    await writeFile(join(dir, "transcript", item.name), jsonText(body))
    pulled += 1
  }
  console.log(
    `pulled ${pulled} transcripts of what was said in Quickfire, ${sets.length} sets, and the names of ${answered.size} answers`
  )
}

const preparedIn = async (dir: string, now: Date): Promise<ReadingBundle> =>
  prepareReadings({
    now,
    transcripts: await jsonFilesIn(join(dir, "transcript")),
    sets: await jsonFilesIn(join(dir, "brief")),
    answered: new Set(
      z.array(z.string()).parse(await readJson(join(dir, ANSWERED)))
    ),
  })

async function prepare(dir: string, now: Date): Promise<void> {
  const bundle = await preparedIn(dir, now)
  await writeFile(join(dir, "bundle.json"), jsonText(bundle))
  const named = (said: ReadonlyArray<{ note: string }>): string =>
    said.map(({ note }) => note).join(", ") || "none"
  console.log(
    [
      `reflections owed an answer: ${named(bundle.reflections)}`,
      `reasons that may ask for a reading: ${named(bundle.reasons)}`,
      `reflections home still can't make out, which finish answers: ${named(bundle.unheard)}`,
    ].join("\n")
  )
}

async function finish(dir: string): Promise<void> {
  const bundle = await remadeBundle(dir, (now) => preparedIn(dir, now))
  const { files, problems, waiting } = await finishReadings({
    bundle,
    values: await readJson(join(dir, "values.json")),
    proving: PROVING,
  })
  await writeOut(dir, { ok: true, files })
  if (waiting.length > 0)
    console.log(`waiting for the next run: ${waiting.join(", ")}`)
  if (problems.length > 0)
    fail([
      "not ready, so left out of what put sends:",
      ...problems.map((problem) => `- ${problem}`),
    ])
}

await routineCommand("reading", { pull, prepare, finish })
