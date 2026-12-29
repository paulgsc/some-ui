/**
 * The renderer from a shell, in a session or on home:
 *
 *   pnpm --filter @some-ui/video-render render <video folder> --series <series folder>
 *       [--out outputs/video.mp4] [--without-burn-ins]
 *
 * reads `<video folder>/cut-list.json` and writes the video and
 * `shot-times.json` beside it.
 *
 *   pnpm --filter @some-ui/video-render render from-timeline <short folder> --series <series folder>
 *
 * reads a v1 short (`timeline.json`, the recorder's `marks.json` beside each
 * capture, and `voice/takes.json` when the timeline names it) and writes
 * `<short folder>/cut-list.json`.
 *
 *   pnpm --filter @some-ui/video-render render call-facts --from <YYYY-MM-DD> --to <YYYY-MM-DD>
 *
 * prints the weekly call's facts for those days (`call-facts.ts`) as JSON,
 * read from GitHub's search API through the `gh` command.
 *
 *   pnpm --filter @some-ui/video-render render call-check <call folder>
 *
 * checks a `call/` folder before it is published (`callFolderProblems`):
 * its index, every week it lists against the call's schema, and no week
 * file it forgets; it prints every reason it can't be published.
 *
 *   pnpm --filter @some-ui/video-render render call-parts <week file>
 *
 * prints, as JSON, the videos a week of the call is (`callParts`, #2918):
 * how many, and each part's scenes and length by its words, so home renders
 * one job a part (`record:call --part <k>`). It refuses a week that can't
 * make a call, as call-check does.
 *
 *   pnpm --filter @some-ui/video-render render cards-check <cards folder> [--repo <owner/repo>=<clone> …]
 *
 * checks paulgsc/testing's `cards/` folder before it is published
 * (`cardsFolderProblems`, CARDS7): its index, every essay it lists as a
 * cards essay in a version of its series this checkout holds, and no essay
 * file it forgets; and the newest day's essays' bookends and SHOW1, from
 * `PUBLISH_SINCE` (`cardsPublishProblems`, #3476). What only drawing finds is
 * `record:cards`' to refuse.
 * With a clone of each repository the essays cite, it also holds every
 * line's sources to its stamp's commit (#3036, `claims.ts`), and notes a
 * scene whose narration names none; the newest essay's sources must all be
 * read, so a clone it needs and isn't given refuses it.
 *
 *   pnpm --filter @some-ui/video-render render cards-stale <essay file> --repo <owner/repo>=<clone> … [--at <owner/repo>=<commit> …]
 *
 * lists the essay's lines whose source has moved since its stamp, at each
 * clone's `HEAD` or the commit `--at` names for it (`staleClaims`, #3036),
 * and exits 1 when one has, or couldn't be followed.
 *
 *   pnpm --filter @some-ui/video-render render clip-check <clips folder>
 *
 * checks paulgsc/testing's `clips/` folder before it is pushed
 * (`clipFolderProblems`, SFEED7).
 *
 *   pnpm --filter @some-ui/video-render render session-check <sessions folder>
 *
 * checks a `sessions/` folder of `paulgsc/testing` before it is pushed
 * (`sessionFolderProblems`, SFEED9).
 *
 *   pnpm --filter @some-ui/video-render render compare-hearings <home transcript> <session words>
 *
 * lines up two hearings of one take (ST25, `hearings.ts`) and prints the
 * comparison as JSON: home's transcript as the Jobs mailbox holds it
 * (`transcript-<note>-<n>.json`), and the session's words (`WordsSchema`).
 *
 *   pnpm --filter @some-ui/video-render render align <script> <session words> [<take ms>]
 *
 * times a script's words from a hearing of its take (PDIP6, `aligned.ts`),
 * for a voice that gives none: the script is a text file, the hearing the
 * session's words (`WordsSchema`), and the take's length in ms, so words
 * the hearing missed at the end still get their time. It prints the timed words and where the
 * two differ as JSON, and exits 1 when they differ: the short-line guard,
 * so a misread line is re-worded or re-seeded before it is used.
 *
 *   pnpm --filter @some-ui/video-render render music-bed --out <file>
 *
 * writes the music bed (`music-bed.ts`), refusing bytes its pin doesn't name.
 *
 *   pnpm --filter @some-ui/video-render render sounds --out <folder>
 *
 * writes the sound kit's six cues (`cues.ts`, HYPER4) into the folder, home's
 * `${STORAGE}/brand/sounds`, refusing all of them if one's pin doesn't name it.
 *
 *   pnpm --filter @some-ui/video-render render pending <transcripts.json> <filed.json> [feedback.json] [pickups.json picked.json]
 *
 * prints the Studio takes and the notes on episodes left to file as pending
 * issues (`pending.ts`): from the mailbox's transcripts (a list of their
 * bodies), the issues already filed (a list of their bodies, or of issues
 * each with its `body` and its `repo` and `number`, or its `html_url`) and, when given, the mailbox's
 * `feedback` folder (a list of its bodies), its `pickup` folder (a list of
 * its bodies) and the names in its `picked` folder (a list of names).
 *
 * A render and `call-facts` say where they are on stderr as they go
 * (`command-progress.ts`, #2793); `--quiet` leaves that out.
 *
 * `pnpm --filter` runs this from the package; INIT_CWD is where it was typed.
 */

import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { basename, join } from "node:path"
import { parseArgs } from "node:util"
import { assertNever } from "@some-ui/core-utils"
import { z } from "zod"

import { aligned } from "./aligned"
import { callFolderProblems, callParts, parseCallWeek } from "./call"
import {
  CARDS_SERIES,
  cardsFolderProblems,
  cardsFolderSources,
  cardsPublishProblems,
  parseCardsEssay,
} from "./cards-essay"
import { citedRepos, sourceName, staleClaims } from "./claims"
import { callFacts } from "./cli-call-facts"
import { clonesOf, gitOut, pairsOf, readAt, unknownRepos } from "./cli-clones"
import {
  FiledListSchema,
  HeardSchema,
  readAs,
  readJsonFolder,
} from "./cli-files"
import { convert } from "./cli-timeline"
import { clipFolderProblems, parseClipIndex } from "./clip"
import { QUIET_OPTION, sayingWhere } from "./command-progress"
import { CUES, cueWav } from "./cues"
import { compareHearings } from "./hearings"
import { MUSIC_BED, musicBedWav } from "./music-bed"
import {
  fail,
  here,
  readJson,
  readSeries,
  renderFolder,
  runCommand,
} from "./node"
import { toFile } from "./pending"
import type { Series } from "./series"
import { versionOfFile } from "./series"
import { sessionFolderProblems } from "./session-note"
import { estimatedMs } from "./stills"
import { SOUNDS } from "./vocabulary"

/** The series this checkout holds, as home's image does. */
const SAMPLE_SERIES = join(import.meta.dirname, "sample/series")

/**
 * The subcommands, each listed above; a first word that is none of them is
 * the video folder to render.
 */
const COMMANDS = [
  "music-bed",
  "sounds",
  "compare-hearings",
  "align",
  "pending",
  "call-facts",
  "call-check",
  "call-parts",
  "cards-check",
  "cards-stale",
  "clip-check",
  "session-check",
  "from-timeline",
] as const
type Command = (typeof COMMANDS)[number]

const isCommand = (word: string | undefined): word is Command =>
  COMMANDS.some((command) => command === word)

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    ...QUIET_OPTION,
    series: { type: "string" },
    out: { type: "string", default: "outputs/video.mp4" },
    "without-burn-ins": { type: "boolean", default: false },
    from: { type: "string" },
    to: { type: "string" },
    repo: { type: "string", multiple: true, default: [] },
    at: { type: "string", multiple: true, default: [] },
  },
})

async function main(): Promise<void> {
  const [first, second, third, fourth, fifth, sixth] = positionals
  const command = isCommand(first) ? first : null
  switch (command) {
    case "music-bed": {
      if (!values.out.endsWith(".wav"))
        fail(["usage: render music-bed --out <file>.wav"])
      const wav = musicBedWav()
      const sum = createHash("sha256").update(wav).digest("hex")
      if (sum !== MUSIC_BED.sha256)
        fail([
          `The bed came out as ${sum}, and its pin is ${MUSIC_BED.sha256}; nothing was written`,
        ])
      await writeFile(here(values.out), wav)
      process.stdout.write(
        `wrote ${here(values.out)}, ${sum}; lay it in brand/ as ${MUSIC_BED.file}\n`
      )
      return
    }
    case "sounds": {
      if (values.out === "outputs/video.mp4")
        fail(["usage: render sounds --out <folder>"])
      const folder = here(values.out)
      const made = SOUNDS.map((sound) => {
        const wav = cueWav(sound)
        return {
          sound,
          wav,
          sum: createHash("sha256").update(wav).digest("hex"),
        }
      })
      const off = made.filter(({ sound, sum }) => sum !== CUES[sound].sha256)
      if (off.length > 0)
        fail([
          ...off.map(
            ({ sound, sum }) =>
              `The ${sound} came out as ${sum}, and its pin is ${CUES[sound].sha256}`
          ),
          "nothing was written",
        ])
      await mkdir(folder, { recursive: true })
      for (const { sound, wav, sum } of made) {
        await writeFile(join(folder, CUES[sound].file), wav)
        process.stdout.write(`${sound}: ${CUES[sound].file}, ${sum}\n`)
      }
      process.stdout.write(`wrote the kit to ${folder}\n`)
      return
    }
    case "compare-hearings": {
      if (!second || !third) {
        fail([
          "usage: render compare-hearings <home transcript> <session words>",
        ])
      }
      const home = await readAs(HeardSchema, here(second))
      const session = await readAs(HeardSchema, here(third))
      process.stdout.write(
        `${JSON.stringify(compareHearings(home, session), null, 1)}\n`
      )
      return
    }
    case "align": {
      const takeMs = fourth === undefined ? undefined : Number(fourth)
      if (
        !second ||
        !third ||
        (takeMs !== undefined && !(Number.isFinite(takeMs) && takeMs >= 0))
      )
        fail(["usage: render align <script> <session words> [<take ms>]"])
      const timed = aligned(
        await readFile(here(second), "utf8"),
        await readAs(HeardSchema, here(third)),
        takeMs
      )
      process.stdout.write(`${JSON.stringify(timed, null, 1)}\n`)
      if (timed.differs.length > 0) process.exitCode = 1
      return
    }
    case "pending": {
      if (!second || !third || (fifth !== undefined) !== (sixth !== undefined))
        fail([
          "usage: render pending <transcripts.json> <filed.json> [feedback.json] [pickups.json picked.json]",
        ])
      const transcripts = await readAs(z.array(z.unknown()), here(second))
      const filed = await readAs(FiledListSchema, here(third))
      const feedback = fourth
        ? await readAs(z.array(z.unknown()), here(fourth))
        : []
      const pickups = fifth
        ? await readAs(z.array(z.unknown()), here(fifth))
        : []
      const picked = sixth ? await readAs(z.array(z.string()), here(sixth)) : []
      process.stdout.write(
        `${JSON.stringify(toFile(transcripts, filed, feedback, Date.now(), pickups, picked), null, 1)}\n`
      )
      return
    }
    case "call-facts": {
      if (!values.from || !values.to)
        fail(["usage: render call-facts --from <YYYY-MM-DD> --to <YYYY-MM-DD>"])
      const facts = await callFacts(values.from, values.to)
      process.stdout.write(`${JSON.stringify(facts, null, 1)}\n`)
      return
    }
    case "call-check": {
      if (!second) fail(["usage: render call-check <call folder>"])
      const files = await readJsonFolder(here(second))
      const problems = callFolderProblems(files)
      if (problems.length > 0)
        fail([`${second} can't be published:`, ...problems])
      const weeks = files.size - 1
      process.stdout.write(
        `${second}: ${weeks} ${weeks === 1 ? "week" : "weeks"}, ready
`
      )
      return
    }
    case "call-parts": {
      if (!second) fail(["usage: render call-parts <week file>"])
      const week = parseCallWeek(await readJson(here(second)))
      if (!week.ok) fail([`${second} can't make a call:`, ...week.problems])
      const parts = callParts(week.value)
      process.stdout.write(
        `${JSON.stringify(
          {
            week: week.value.week,
            parts: parts.map((part) => ({
              part: part.n,
              of: part.of,
              scenes: part.scenes.length,
              estimatedMs: estimatedMs(part.scenes),
            })),
          },
          null,
          1
        )}\n`
      )
      return
    }
    case "cards-check": {
      if (!second)
        fail([
          "usage: render cards-check <cards folder> [--repo <owner/repo>=<clone> …]",
        ])
      const files = await readJsonFolder(here(second))
      // The series home's image holds: this checkout's samples of each.
      const held = new Map<string, Series>()
      for (const id of CARDS_SERIES)
        for (const file of await readdir(join(SAMPLE_SERIES, id))) {
          const version = versionOfFile(file)
          if (version === null) continue
          const series = await readSeries(join(SAMPLE_SERIES, id), version)
          // A sample that is here but unreadable is this checkout's fault,
          // not the essay's: say so, rather than "has no version".
          if (!series.ok)
            fail([
              `the sample series ${id} v${version} in this checkout doesn't read:`,
              ...series.problems,
            ])
          held.set(`${id}@${version}`, series.value)
        }
      const clones = clonesOf(values.repo)
      const sources = cardsFolderSources(files, readAt(clones))
      const cited = new Set<string>()
      for (const name of files.keys()) {
        const essay = parseCardsEssay(
          name.replace(/\.json$/, ""),
          files.get(name)
        )
        if (essay.ok)
          for (const repo of citedRepos(essay.value)) cited.add(repo)
      }
      unknownRepos(clones, cited, "no essay here cites it")
      const problems = [
        ...cardsFolderProblems(
          files,
          (id, version) => held.get(`${id}@${version}`) ?? null
        ),
        ...cardsPublishProblems(
          files,
          (id, version) => held.get(`${id}@${version}`) ?? null
        ),
        ...sources.problems,
      ]
      for (const note of sources.notes) process.stderr.write(`note: ${note}\n`)
      if (problems.length > 0)
        fail([`${second} can't be published:`, ...problems])
      const essays = files.size - 1
      process.stdout.write(
        `${second}: ${essays} ${essays === 1 ? "essay" : "essays"}, ready\n`
      )
      return
    }
    case "cards-stale": {
      if (!second || values.repo.length === 0)
        fail([
          "usage: render cards-stale <essay file> --repo <owner/repo>=<clone> … [--at <owner/repo>=<commit> …]",
        ])
      const file = here(second)
      const essay = parseCardsEssay(
        basename(file, ".json"),
        await readJson(file)
      )
      if (!essay.ok) fail([`${second} isn't a cards essay:`, ...essay.problems])
      const clones = clonesOf(values.repo)
      const cited = citedRepos(essay.value)
      if (cited.size === 0)
        fail([`${second}: it cites no source, so there is nothing to follow`])
      unknownRepos(clones, cited, "the essay cites no file in it")
      const ats = pairsOf("--at", values.at)
      unknownRepos(ats, cited, "the essay cites no file in it")
      const { stale, unfollowed } = staleClaims(
        essay.value,
        readAt(clones),
        (repo) => {
          const dir = clones.get(repo)
          return dir === undefined
            ? undefined
            : gitOut(dir, [
                "rev-parse",
                "--verify",
                `${ats.get(repo) ?? "HEAD"}^{commit}`,
              ])
        }
      )
      for (const claim of stale)
        process.stdout.write(
          `${claim.scene}: ${sourceName(claim.source)}: ${claim.why}\n  it says: ${claim.said}\n`
        )
      for (const line of unfollowed)
        process.stderr.write(`not followed: ${line}\n`)
      process.stdout.write(
        `${second}: ${stale.length === 0 ? "no line's source has moved" : `${stale.length} ${stale.length === 1 ? "source has" : "sources have"} moved since its stamp`}${unfollowed.length === 0 ? "" : `, and ${unfollowed.length} couldn't be followed`}\n`
      )
      // Either is a finding: a stale line, or one that couldn't be checked.
      if (stale.length > 0 || unfollowed.length > 0) process.exitCode = 1
      return
    }
    case "clip-check": {
      if (!second) fail(["usage: render clip-check <clips folder>"])
      const dir = here(second)
      const read = (path: string): unknown => {
        try {
          return JSON.parse(readFileSync(join(dir, path), "utf8"))
        } catch {
          return undefined
        }
      }
      const problems = clipFolderProblems(read, (path) =>
        existsSync(join(dir, path))
      )
      if (problems.length > 0)
        fail([`${second} can't be published:`, ...problems])
      const index = parseClipIndex(read("index.json"))
      const n = index.ok ? index.value.clips.length : 0
      process.stdout.write(
        `${second}: ${n} ${n === 1 ? "clip" : "clips"}, ready\n`
      )
      return
    }
    case "session-check": {
      if (!second) fail(["usage: render session-check <sessions folder>"])
      const files = await readJsonFolder(here(second))
      const problems = sessionFolderProblems(files)
      if (problems.length > 0)
        fail([`${second} can't be published:`, ...problems])
      process.stdout.write(
        `${second}: ${files.size} ${files.size === 1 ? "note" : "notes"}, ready\n`
      )
      return
    }
    case "from-timeline":
    case null: {
      // Rendered or converted below.
      break
    }
    default: {
      return assertNever(command)
    }
  }
  const converting = first === "from-timeline"
  const folder = converting ? second : first
  if (!folder || !values.series) {
    fail(["usage: render [from-timeline] <folder> --series <series folder>"])
  }
  const root = here(folder)
  if (converting) {
    const series = await readSeries(here(values.series))
    if (!series.ok) fail(series.problems)
    await convert(root, series.value)
    return
  }
  const done = await renderFolder(root, here(values.series), {
    workDir: "outputs/cache",
    out: values.out,
    withoutBurnIns: values["without-burn-ins"],
  })
  if (!done.ok) fail(["Nothing was rendered:", ...done.problems])
  const { video, shotTimesFile, leftOut } = done.value
  process.stdout.write(
    `wrote ${join(root, video)} and ${join(root, shotTimesFile)}\n`
  )
  for (const b of leftOut) {
    process.stdout.write(`left out: the ${b.kind} burn-in (${b.design})\n`)
  }
}

/**
 * The subcommands that run long enough to say where they are, as a render
 * does. The rest are done in a second or two, the music bed's included.
 */
const LONG: ReadonlyArray<Command> = ["call-facts"]

const [asked] = positionals
await runCommand(() =>
  isCommand(asked) && !LONG.includes(asked)
    ? main()
    : sayingWhere(isCommand(asked) ? `render ${asked}` : "render", values, main)
)
