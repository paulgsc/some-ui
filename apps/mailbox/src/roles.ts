/**
 * What each token may do: the folders each role may get, put, ask back and
 * move, and whether it may listen on the bell. One entry per `Role`, so a role
 * with no grant does not compile.
 *
 * - MB2: `ROLES` is the one place a token is mapped to what it may do (full
 *   text: README.md, "Gray-area invariants"); `authenticate.ts` reads it and
 *   `core.ts`' `serve` and `listen` check it.
 */

import { FOLDER_NAMES, leaving } from "./stays"
import type { Folder, Role } from "./store"

/** The Worker secrets. An unset or empty one never authenticates anyone. */
export type Tokens = {
  readonly routine: string | undefined
  readonly home: string | undefined
  readonly archive: string | undefined
}

export type Grant = {
  readonly role: Role
  readonly token: (tokens: Tokens) => string | undefined
  /** List and read live items. */
  readonly get: ReadonlyArray<Folder>
  /** Put new items. */
  readonly put: ReadonlyArray<Folder>
  /** List archived items and ask for one back. */
  readonly ask: ReadonlyArray<Folder>
  /** Say that a run has read a file (`receipts.ts`). */
  readonly sign: ReadonlyArray<Folder>
  /** Archive items, put archived ones back, and list the asks. */
  readonly move: ReadonlyArray<Folder>
  /** Listen on the bell (`GET /v1/bell`) for its rings. */
  readonly listen: boolean
}

/**
 * Every folder that holds records, which home archives: all but the views and
 * those nothing archives (`stays.ts`).
 */
const RECORDS = leaving("by-age", "once-read")

/** The folders whose files leave once the runs they are for have read them. */
const SIGNED = leaving("once-read")

/**
 * Every record but `reflection`, `prompt`, `feedback`, `pickup` and
 * `outcome`, which the routine never asks back (README, "Who may do what";
 * MI6): an outcome archived is one home holds, which is all the routine asks
 * of it (#3789).
 */
export const ASKED: ReadonlyArray<Folder> = RECORDS.filter(
  (folder) =>
    folder !== "reflection" &&
    folder !== "prompt" &&
    folder !== "feedback" &&
    folder !== "pickup" &&
    folder !== "outcome"
)

/**
 * What home's mailbox pass reads: the folders paulgsc/server's `mailbox::pass::READS` lists,
 * `picked`, which home's half of CONVEYOR3 adds there once this is
 * deployed (paulgsc/some-ui#2875), and `outcome`, which home's half of
 * JOBMAIL adds the same way (#3789).
 * A file added to one rings the bell (`RINGS`).
 * Never `quickfire-key`: it holds the answers of the week's Quickfire cards,
 * which the phone is not told (paulgsc/some-ui#4469). The archive role takes
 * one like any record, once its week is over (`core.ts`, `serve`; C3031).
 */
export const HOME_READS: ReadonlyArray<Folder> = [
  "brief",
  "scene",
  "drama",
  "run",
  "leetype",
  "picked",
  "outcome",
]

/** MB2. Another role (the phone's, say) is the owner's call, not a code change. */
export const ROLES: { readonly [R in Role]: Grant & { readonly role: R } } = {
  routine: {
    role: "routine",
    token: (tokens) => tokens.routine,
    get: FOLDER_NAMES,
    put: [
      "brief",
      "scene",
      "drama",
      "run",
      "leetype",
      "picked",
      "deploy",
      "outcome",
      "quickfire-key",
    ],
    ask: ASKED,
    sign: SIGNED,
    move: [],
    listen: false,
  },
  home: {
    role: "home",
    token: (tokens) => tokens.home,
    // The deploy asks too, which home's own timer reads, so a put there rings
    // nothing (`RINGS` is `HOME_READS`; README, "The deploy relay").
    get: [...HOME_READS, "deploy"],
    put: [
      "decisions",
      "scout",
      "opened",
      "leetype-log",
      "transcript",
      "spoken",
      "index",
      "reflection",
      "prompt",
      "feedback",
      "pickup",
      "snips",
      "deployed",
    ],
    ask: [],
    sign: [],
    move: [],
    listen: true,
  },
  archive: {
    role: "archive",
    token: (tokens) => tokens.archive,
    get: FOLDER_NAMES,
    put: [],
    ask: [],
    sign: [],
    move: RECORDS,
    listen: false,
  },
}
