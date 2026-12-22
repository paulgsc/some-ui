import type { SessionFileFinding } from "@leetype/lib/leetype/session-file"
import type { KeptState } from "@leetype/lib/leetype/session-file-pick"
import type { Refusal } from "@some-ui/shared"

import type { HomeSessionFile } from "."
import { HOME_FILES_WORDS } from "./words"

/**
 * The keeps of home's files, tapped one by one or picked together: one entry
 * a file, whose last keep is the one that counts, from the first asked for
 * until none is on its way, when `reportOf` says once what all of them came
 * to. Pure; `lib/leetype/session-file-pick` runs them in turn.
 */

export type Keep = {
  readonly file: HomeSessionFile
  /** Picked together, so the list says how many of them were kept. */
  readonly many: boolean
  /** What it came to; `skipped` was never asked for, null is on its way. */
  readonly end: KeptState | { readonly kind: "skipped" } | null
}
export type Keeps = ReadonlyArray<Keep>

const onItsWay = (keep: Keep): boolean => keep.end === null

/**
 * `keeps` with one more for each of `files`, and those added. One tapped
 * twice is on its way already; files picked together take over any of them
 * that is, so the list's count holds every one. What was asked before the
 * last report is over with.
 */
export function asking(
  keeps: Keeps,
  files: ReadonlyArray<HomeSessionFile>,
  many: boolean
): { readonly keeps: Keeps; readonly added: Keeps } {
  const open = keeps.some(onItsWay) ? keeps : []
  const waiting = new Set(open.filter(onItsWay).map((keep) => keep.file.name))
  const added = files
    .filter((file) => many || !waiting.has(file.name))
    .map((file) => ({ file, many, end: null }))
  const again = new Set(added.map((keep) => keep.file.name))
  return {
    keeps: [...open.filter((keep) => !again.has(keep.file.name)), ...added],
    added,
  }
}

/**
 * `keeps` once the ones `asked` for together were stopped, and those `added`:
 * one still to come goes, unless it was `tapped` on its own as well, when it
 * comes as a tapped one.
 */
export function stoppedAt(
  keeps: Keeps,
  asked: Keeps,
  tapped: ReadonlySet<string>
): { readonly keeps: Keeps; readonly added: Keeps } {
  const added = keeps
    .filter((keep) => asked.includes(keep) && tapped.has(keep.file.name))
    .map(({ file }) => ({ file, many: false, end: null }))
  return {
    keeps: [...keeps.filter((keep) => !asked.includes(keep)), ...added],
    added,
  }
}

/** `keeps` once `keep` came to `end`. */
export const ended = (
  keeps: Keeps,
  keep: Keep,
  end: NonNullable<Keep["end"]>
): Keeps => keeps.map((one) => (one === keep ? { ...keep, end } : one))

/** `keeps` without the tapped ones still on their way. */
export const letGo = (keeps: Keeps): Keeps =>
  keeps.filter((keep) => keep.many || !onItsWay(keep))

/** The tapped files still on their way, which the card says it is getting. */
export const gettingOf = (keeps: Keeps): ReadonlyArray<HomeSessionFile> =>
  keeps.filter((keep) => !keep.many && onItsWay(keep)).map((keep) => keep.file)

/** What keeps came to, in the list's words. */
export type KeepsReport = {
  readonly kept: ReadonlyArray<string>
  /** Why each left one isn't here, the first few; then how many more. */
  readonly left: ReadonlyArray<string>
  /** The phone had no room: what makes some. */
  readonly full: Refusal | null
  /** The content lint's, by session: none kept one from being kept. */
  readonly noted: ReadonlyArray<{
    readonly name: string
    readonly title: string
    readonly findings: ReadonlyArray<SessionFileFinding>
  }>
}

/** How many of those left say why. */
const LEFT_SAID = 3

/** What `keeps` came to; null while one is on its way, or with nothing to say. */
export function reportOf(keeps: Keeps): KeepsReport | null {
  if (keeps.some(onItsWay)) return null
  const here = keeps.flatMap(({ many, end }) =>
    end?.kind === "kept" ? [{ many, ...end }] : []
  )
  const tapped = here.filter((one) => !one.many)
  const fresh = tapped.filter((one) => !one.already)
  const [only] = fresh
  const why = keeps.flatMap(({ file, end }) =>
    end?.kind === "refused"
      ? [end.reason]
      : end?.kind === "full"
        ? [HOME_FILES_WORDS.noRoom(file.title)]
        : []
  )
  const more = keeps.length - here.length - Math.min(why.length, LEFT_SAID)
  const report: KeepsReport = {
    kept: [
      ...(only === undefined
        ? []
        : [
            fresh.length === 1
              ? HOME_FILES_WORDS.keptOne(only.title)
              : HOME_FILES_WORDS.kept(fresh.length),
          ]),
      ...tapped
        .filter((one) => one.already)
        .map((one) => HOME_FILES_WORDS.alreadyHere(one.title)),
    ],
    left: [
      ...why.slice(0, LEFT_SAID),
      ...(more === 0 ? [] : [HOME_FILES_WORDS.moreLeft(more)]),
    ],
    full:
      keeps.flatMap(({ end }) =>
        end?.kind === "full" ? [end.refusal] : []
      )[0] ?? null,
    noted: here
      .filter((one) => one.findings.length > 0)
      .map(({ name, title, findings }) => ({ name, title, findings })),
  }
  return report.kept.length + report.left.length + report.noted.length === 0
    ? null
    : report
}
