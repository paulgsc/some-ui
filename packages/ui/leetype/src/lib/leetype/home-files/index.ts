import type { HeldSessionFile } from "@leetype/lib/leetype/session-file-pick"
import type { HomeRead } from "@some-ui/core-utils"
import type { CollectionKind } from "@some-ui/shared"
import { declareKind } from "@some-ui/shared"

import { HOME_FILES_WORDS } from "./words"

/**
 * The session files the paired home holds for LeetType (#1916; paulgsc/server
 * `handlers/leetype_files.rs`, whose contract is
 * `packages/contract-harness/contracts/leetype-files.contract.ts`): what the
 * routine left there, and which of them this phone doesn't hold yet. They
 * are exercise content, a copy home keeps for good (C2415), never the
 * learner's record. Pure; the picker's runtime
 * (`lib/leetype/session-file-pick`) asks and keeps.
 */

/** One file home holds, as its list names it. */
export type HomeSessionFile = {
  /** As the mailbox names it: `t<thread>-<NN>-<slug>.json`. */
  readonly name: string
  readonly title: string
  readonly oneLine: string
  /** When home took it in, in RFC 3339. */
  readonly keptAt: string
}

/** How a read of one file went: its text, or `gone` once home holds none by that name. */
export type HomeFileRead =
  | Exclude<HomeRead<string>, { readonly kind: "older" }>
  | { readonly kind: "gone" }

/**
 * The paired home's session files, as a host hands them (`apps/www`, only
 * while the phone is paired). Each call is one tap's ask, never rejects, and
 * asks home nothing more once `wanted` says its answer isn't.
 */
export type HomeSessionFiles = {
  /** Which pairing the answers are for: the card starts again under another. */
  readonly key: string
  readonly list: (
    wanted: () => boolean
  ) => Promise<HomeRead<ReadonlyArray<HomeSessionFile>>>
  /** One file, by the name home lists it under. */
  readonly read: (name: string, wanted: () => boolean) => Promise<HomeFileRead>
}

/** A file's name as the phone holds it and the session log names it: no `.json`. */
export function sessionFileName(fileName: string): string {
  return fileName.trim().replace(/\.json$/i, "")
}

/**
 * Which of `files` this phone holds nothing by the name of. A name is a
 * file's identity and never takes other bytes, so one held is never asked
 * for again, whatever home's copy says.
 */
export function notOnPhone(
  files: ReadonlyArray<HomeSessionFile>,
  held: ReadonlyArray<HeldSessionFile>
): ReadonlyArray<HomeSessionFile> {
  const names = new Set(held.map((file) => file.name))
  return files.filter((file) => !names.has(sessionFileName(file.name)))
}

/** The thread and the place in it a file's name says, or null for neither. */
export function placeOf(
  file: HomeSessionFile
): { readonly thread: number; readonly nth: number } | null {
  const match = /^t(\d+)-(\d+)/.exec(file.name)
  return match === null
    ? null
    : { thread: Number(match[1]), nth: Number(match[2]) }
}

/** `name` with its numbers padded, so thread 2 comes before thread 10. */
const inOrder = (name: string): string =>
  name.replaceAll(/\d+/g, (digits) => digits.padStart(6, "0"))

/** Home's files, as the picker's list of them (C2716): one kept, or many. */
export const HOME_FILE_KIND: CollectionKind<
  HomeSessionFile,
  never,
  "inOrder" | "newest",
  never,
  "keep"
> = declareKind<HomeSessionFile>()({
  id: (file) => file.name,
  name: (file) => file.title,
  orders: {
    inOrder: {
      label: HOME_FILES_WORDS.inOrder,
      by: (file) => inOrder(file.name),
      desc: false,
    },
    newest: {
      label: HOME_FILES_WORDS.newest,
      by: (file) => Date.parse(file.keptAt),
      desc: true,
    },
  },
  order: "inOrder",
  filters: {},
  edges: {},
  acts: {
    keep: {
      does: "keepHere",
      label: HOME_FILES_WORDS.keep,
      applies: () => true,
      doing: HOME_FILES_WORDS.keeping,
      done: HOME_FILES_WORDS.kept,
    },
  },
})
