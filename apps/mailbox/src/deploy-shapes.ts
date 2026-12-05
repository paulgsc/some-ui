/**
 * The deploy relay's two kinds (README, "What a put must satisfy"): an ask
 * that home deploy a release (`deploy`, `some-ui.deploy-wanted/1`), which an
 * agent with the routine's token puts, and home's word on a deploy it ran
 * (`deployed`, `some-ui.deploy-applied/1`). Each is a member of a folder's
 * rules in `folders.ts`.
 *
 * - MB2: loosening either refusal is a change to what a folder takes (full
 *   text: README.md, "Gray-area invariants"). An ask names a release by its
 *   serial and commit and nothing else, never an image or a command: home
 *   acts on it only when the serial is main's current release and newer than
 *   the one it runs, so the token's reach stays what a client's `/compat` ask
 *   already has (README, "The deploy relay").
 */

import {
  COMMIT,
  CONTROL,
  EDGE_SPACE,
  isCount,
  isInstant,
  LINE_BREAK,
  NOTE_ID,
  shapeRefusal,
} from "./shape-checks"

/** A deploy file's name: `<prefix>-<serial>.json`, then `-<n>` from 2 to 99 for a later one of the same serial. */
export function deployName(prefix: "deploy" | "deployed"): RegExp {
  return new RegExp(
    `^${prefix}-([1-9]\\d{0,8})(?:-(?:[2-9]|[1-9]\\d))?\\.json$`
  )
}

const WANTED_NAME = deployName("deploy")
const APPLIED_NAME = deployName("deployed")

/** The keys of a `some-ui.deploy-wanted/1` body; any other is refused. */
const WANTED_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "serial",
  "commit",
  "askedAt",
  "by",
])

/** The keys of a `some-ui.deploy-applied/1` body; any other is refused. */
const APPLIED_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "serial",
  "commit",
  "at",
  "outcome",
  "reason",
])

/**
 * What home says of a deploy: it serves the release; it went back to the one
 * before; it came up neither way and needs the owner (envctl's exit 3); or it
 * replaced nothing (an ask it did not act on, a pull or set that failed).
 */
const OUTCOMES: ReadonlySet<unknown> = new Set([
  "ready",
  "rolled-back",
  "stuck",
  "refused",
])

/** The longest reason home gives, in characters. */
const REASON_CHARS_MAX = 500

const NO_IMAGE_ASK =
  "a deploy ask names a release by its serial and commit, nothing else"
const NO_IMAGE_APPLIED =
  "a deploy record names a release by its serial and commit, nothing else"

/** Why the serial and commit, and the name's serial, are refused, or `null`. */
function releaseRefusal(
  body: Readonly<Record<string, unknown>>,
  name: string,
  pattern: RegExp
): string | null {
  const { serial, commit } = body
  if (!isCount(serial)) {
    return "serial must be the release's serial, a whole number from 1"
  }
  if (typeof commit !== "string" || !COMMIT.test(commit)) {
    return "commit must be the release's commit, its 40 hex digits"
  }
  if (pattern.exec(name)?.[1] !== String(serial)) {
    return "the name must carry the serial"
  }
  return null
}

/**
 * README, "What a put must satisfy": an ask that home deploy a release is
 * its serial and commit, when it was asked and by whom, and nothing else.
 */
export function deployWantedRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    WANTED_KEYS,
    NO_IMAGE_ASK,
    NO_IMAGE_ASK,
    "deploy ask"
  )
  if (shape !== null) return shape
  const release = releaseRefusal(body, name, WANTED_NAME)
  if (release !== null) return release
  if (!isInstant(body.askedAt)) return "askedAt must be when it was asked"
  if (typeof body.by !== "string" || !NOTE_ID.test(body.by)) {
    return "by must name who asked, 1 to 64 letters, digits or _.:-"
  }
  return null
}

/**
 * README, "What a put must satisfy": home's word on a deploy is the release,
 * when, how it ended and, unless it is ready, why; nothing else.
 */
export function deployAppliedRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    APPLIED_KEYS,
    NO_IMAGE_APPLIED,
    NO_IMAGE_APPLIED,
    "deploy record"
  )
  if (shape !== null) return shape
  const release = releaseRefusal(body, name, APPLIED_NAME)
  if (release !== null) return release
  if (!isInstant(body.at)) return "at must be when the deploy ended"
  if (!OUTCOMES.has(body.outcome)) {
    return "outcome must be ready, rolled-back, stuck or refused"
  }
  const { reason } = body
  if (body.outcome === "ready") {
    return reason === undefined ? null : "a ready deploy carries no reason"
  }
  if (
    typeof reason !== "string" ||
    reason === "" ||
    EDGE_SPACE.test(reason) ||
    [...reason].length > REASON_CHARS_MAX ||
    CONTROL.test(reason) ||
    LINE_BREAK.test(reason)
  ) {
    return `reason must say why, in 1 to ${String(REASON_CHARS_MAX)} characters on one line with no space at either end`
  }
  return null
}
