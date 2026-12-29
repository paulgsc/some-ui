/**
 * What home runs, as the Monday and on-call runs find it, and so whether a
 * week may hold TypeScript (RR41, #4475): the commit home's note names, that
 * commit's code in the server's clone, and whether this machine can prove a
 * program. `lib/monday/home-takes` reads each; this asks for them, and keeps
 * what was found in the run's folder.
 */
import { existsSync } from "node:fs"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { MayHold } from "@rust-rounds/lib/monday/home-takes"
import {
  essayWaits,
  homeCommit,
  homeTakes,
  PHONES_INDEX,
  renderCommit,
} from "@rust-rounds/lib/monday/home-takes"
import type { CodeRepo, ReadFile } from "@some-ui/core-utils"
import { CODE_REPO_NAMES, CODE_REPOS } from "@some-ui/core-utils"
import { NothingRun } from "@some-ui/program-proof/node"
import { gitOut, readAt } from "@some-ui/video-render/clones"
import type { Listed, Mailbox } from "@some-ui/video-render/node"
import {
  get,
  jsonText,
  newestNamed,
  readJson,
} from "@some-ui/video-render/node"
import { z } from "zod"

const HOME = "home.json"
const HomeFileSchema = z.strictObject({
  /** The commit home says it runs, as `pull` read it. */
  commit: z.string().nullable(),
  /** What `prepare` settled, which `finish` holds the week to. */
  typescript: z
    .discriminatedUnion("may", [
      z.strictObject({ may: z.literal(true) }),
      z.strictObject({ may: z.literal(false), why: z.string() }),
    ])
    .default({ may: false, why: "prepare hasn't said" }),
})
export type HomeFile = z.infer<typeof HomeFileSchema>

const kept = (
  dir: string,
  file: HomeFile | Pick<HomeFile, "commit">
): Promise<void> => writeFile(join(dir, HOME), jsonText(file))

/** The commit home says it runs, from its newest phones note among `indexes`, kept in the run's folder. */
export async function pullHome(
  dir: string,
  mailbox: Mailbox,
  indexes: ReadonlyArray<Listed>
): Promise<void> {
  const phones = newestNamed(indexes, PHONES_INDEX)
  await kept(dir, {
    commit:
      phones === null ? null : homeCommit(await get(mailbox, "index", phones)),
  })
}

/** What the run's folder holds of home, or a home nothing says anything of. */
export async function homeIn(dir: string): Promise<HomeFile> {
  return HomeFileSchema.parse(
    existsSync(join(dir, HOME))
      ? await readJson(join(dir, HOME))
      : { commit: null }
  )
}

/** Each repository's clone, and the commit it stands at. */
export type Clones = Readonly<
  Partial<Record<CodeRepo, { readonly clone: string; readonly commit: string }>>
>

/**
 * Brings `commit` into a clone that may be behind it or shallow. Never with a
 * depth: that would make it a new start of the clone's history, and a
 * checkout behind it could no longer pull.
 */
function bring(clone: string, commit: string): void {
  if (gitOut(clone, ["cat-file", "-e", `${commit}^{commit}`]) === undefined)
    gitOut(clone, ["fetch", "-q", "origin", commit])
}

/** A file at a commit, from the run's clones. */
export const readerOf = (code: Clones): ReadFile =>
  readAt(
    new Map(
      CODE_REPO_NAMES.flatMap((repo): Array<[string, string]> => {
        const held = code[repo]
        return held === undefined ? [] : [[CODE_REPOS[repo], held.clone]]
      })
    )
  )

/**
 * Whether a week written here may hold TypeScript, its date aside: home, by
 * the code it runs, takes it, and `proves` ends (it throws `NothingRun`
 * where this machine can't prove a program). Asked in that order.
 */
export async function mayHoldHere(
  dir: string,
  code: Clones,
  proves: () => Promise<void>
): Promise<MayHold> {
  const { commit } = await homeIn(dir)
  if (commit !== null && code.server !== undefined)
    bring(code.server.clone, commit)
  const home = homeTakes(commit, readerOf(code))
  if (!home.may) return home
  try {
    await proves()
    return home
  } catch (e) {
    if (!(e instanceof NothingRun)) throw e
    // Without `nothing was run`, which tells the routine to stop.
    const why = e.message
      .replace(/^nothing was run: /, "")
      .replaceAll(/\s*\n\s*/g, "; ")
    return { may: false, why: `TypeScript can't be proved here: ${why}` }
  }
}

/** Settles it for the run: kept in its folder, where `finish` reads it. */
export async function settleHome(
  dir: string,
  code: Clones,
  proves: () => Promise<void>
): Promise<MayHold> {
  const typescript = await mayHoldHere(dir, code, proves)
  const { commit } = await homeIn(dir)
  await kept(dir, { commit, typescript })
  return typescript
}

/** Why home couldn't draw a TypeScript week's essay today, or null when it could. */
export function essayWaitsHere(code: Clones): string | null {
  const read = readerOf(code)
  const commit =
    code.server === undefined ? null : renderCommit(code.server.commit, read)
  const own = code["some-ui"]
  if (commit !== null && own !== undefined) bring(own.clone, commit)
  return essayWaits(commit, read)
}
