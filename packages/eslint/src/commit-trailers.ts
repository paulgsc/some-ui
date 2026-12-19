// The change-kind record (CLAUDE.md, "Two kinds of pull request"): every
// commit but a merge, a revert or a fixup carries `Change-Kind: story` or
// `Change-Kind: defect` in its final paragraph, and the `Promise:` and
// `Relates:` lines beside it follow their shapes:
//
//   Promise: <ID> <path>… | <dimension>, …
//   Relates: <ID> breaks | widens | shares <dimension>
//   Call: <CID>, …
//   Siblings: <path or pnpm check:name>, … | none, <reason>
//
// A `Call:` line names the gray-area calls the commit makes or moves, by
// their ids in the calls record, docs/calls/<ID>.json (ST37,
// packages/eslint/src/calls.ts).
//
// A `Relates:` line belongs to a defect (it relates a failing state to an
// earlier promise), so it needs `Change-Kind: defect` beside it.
//
// A `Siblings:` line is the family a defect checked (C2455, #3973): the other
// places that share the failing mechanism, each a repo path, or the counted
// check whose allowlist already lists them (`pnpm check:stays-put`), or `none,`
// and why. The defect commit that declares or amends a promise carries
// exactly one. The script checks that each path and check it names exists at
// that commit; whether it names every sibling is review's (REVIEW.md,
// "Change kind", item 6).
//
// Whether the kind is the right one, and whether a promise's Family and Proof
// hold, is still review's (REVIEW.md, "Change kind"). This module checks only
// what a message shows. `scripts/check-commit-trailers.ts` runs it from the
// commit-msg hook over the message being written, and from pr.yml over every
// commit a pull request adds. Commits a bot writes are exempt (`isBotIdentity`,
// on the author or the committer: create-pull-request authors its commit as
// whoever started the workflow and commits it as `github-actions[bot]`).

const KIND_VALUES = new Set(["story", "defect"])
// An area prefix of up to eight letters, as SFEED4 has, and a number (TR1).
const PROMISE_ID = "[A-Z]{1,8}\\d+"
const PROMISE_SHAPE = new RegExp(`^${PROMISE_ID}\\s+\\S.*?\\s+\\|\\s+\\S.*$`)
const RELATES_SHAPE = new RegExp(
  `^${PROMISE_ID}\\s+(?:breaks|widens|shares\\s+\\S.*)$`
)
const CALL_SHAPE = /^C[1-9]\d*(?:,\s*C[1-9]\d*)*$/
// A path is any one token, a root file with no extension (LICENSE) included;
// the bare word `none` is the other form's start, never a path. Whether it
// names something is the script's to check.
const SIBLING = String.raw`(?:pnpm check:[a-z][a-z0-9-]*|(?!none(?:[\s,]|$))[^\s,]+)`
const SIBLINGS_SHAPE = new RegExp(
  `^(?:none,\\s+\\S.*|${SIBLING}(?:,\\s*${SIBLING})*)$`
)
const TRAILER_LINE = /^([A-Za-z][A-Za-z0-9-]*):[ \t]*(.*?)\s*$/
const RECORD_KEYS = [
  "Change-Kind",
  "Promise",
  "Relates",
  "Call",
  "Siblings",
] as const
type RecordKey = (typeof RECORD_KEYS)[number]

// commitlint's default ignores (`@commitlint/is-ignored`'s `wildcards`),
// kept in step by hand because this runs with no install: merges, reverts and
// reapplies, the autosquash prefixes and a bare version bump.
const EXEMPT_SUBJECT = [
  /^Merge (?:pull request|branch|tag) /,
  /^Merge .*? into /,
  /^[Rr]evert /,
  /^[Rr]eapply /,
  /^(?:amend|fixup|squash)!/,
  /^(?:Merged .*?(?:in|into) .*|Merged PR .*: .*)/,
  /^Merge remote-tracking branch/,
  /^Automatic merge/,
  /^Auto-merged .*? into /,
]
const VERSION_BUMP =
  /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

export type TrailerFinding =
  | { readonly kind: "missingKind" }
  | { readonly kind: "kindNotFinal" }
  | { readonly kind: "duplicateKind" }
  | { readonly kind: "badKind"; readonly value: string }
  | {
      readonly kind: "notFinal"
      readonly key: "Promise" | "Relates" | "Call" | "Siblings"
    }
  | { readonly kind: "badPromise"; readonly value: string }
  | { readonly kind: "badRelates"; readonly value: string }
  | { readonly kind: "badCall"; readonly value: string }
  | { readonly kind: "relatesOnStory" }
  | { readonly kind: "badSiblings"; readonly value: string }
  | { readonly kind: "missingSiblings" }
  | { readonly kind: "duplicateSiblings" }
  | { readonly kind: "siblingsOnStory" }

/**
 * The message as git stores it: comment lines and everything below a
 * scissors line removed, trailing blank lines trimmed. Only a message from a
 * file the commit-msg hook receives needs this; git has already cleaned one
 * read back from a commit.
 */
export function cleanCommitMessage(raw: string): string {
  const lines: Array<string> = []
  for (const line of raw.replace(/\r\n/g, "\n").split("\n")) {
    if (/^# -+ >8 -+$/.test(line)) break
    if (line.startsWith("#")) continue
    lines.push(line)
  }
  return lines.join("\n").trim()
}

function isExemptSubject(message: string): boolean {
  const subject = message.trimStart().split("\n", 1)[0] ?? ""
  if (EXEMPT_SUBJECT.some((pattern) => pattern.test(subject))) return true
  const version = subject
    .replace(/^chore(?:\([^)]+\))?:/, "")
    .replace(/[[(](?:skip|ci)[-\s](?:ci|skip)[\])]/i, "")
    .trim()
  return VERSION_BUMP.test(version)
}

/** True for an identity GitHub marks as an app (`name[bot]`). */
export function isBotIdentity(name: string, email: string): boolean {
  return (
    name.trim().endsWith("[bot]") ||
    /\[bot\]@users\.noreply\.github\.com$/i.test(email.trim())
  )
}

function recordLines(paragraph: string): Array<[RecordKey, string]> {
  const found: Array<[RecordKey, string]> = []
  for (const line of paragraph.split("\n")) {
    const match = TRAILER_LINE.exec(line)
    if (!match) continue
    const key = RECORD_KEYS.find((k) => k === match[1])
    if (key) found.push([key, match[2] ?? ""])
  }
  return found
}

/**
 * Findings for one commit message (already cleaned), in a stable order; empty
 * when the record is well formed or the subject is exempt.
 */
export function checkCommitTrailers(message: string): Array<TrailerFinding> {
  const text = message.trim()
  if (text === "" || isExemptSubject(text)) return []

  const paragraphs = text.split(/\n[ \t]*\n/)
  const final = paragraphs.length > 1 ? paragraphs[paragraphs.length - 1] : ""
  const earlier = paragraphs.slice(1, -1).join("\n\n")
  const inFinal = recordLines(final ?? "")
  const inEarlier = recordLines(earlier)
  const findings: Array<TrailerFinding> = []

  const kinds = inFinal.filter(([key]) => key === "Change-Kind")
  if (kinds.length === 0) {
    findings.push(
      inEarlier.some(([key]) => key === "Change-Kind")
        ? { kind: "kindNotFinal" }
        : { kind: "missingKind" }
    )
  } else if (kinds.length > 1) {
    findings.push({ kind: "duplicateKind" })
  }
  for (const [, value] of kinds) {
    if (!KIND_VALUES.has(value)) findings.push({ kind: "badKind", value })
  }

  for (const key of ["Promise", "Relates", "Call", "Siblings"] as const) {
    if (inEarlier.some(([k]) => k === key)) {
      findings.push({ kind: "notFinal", key })
    }
  }
  for (const [key, value] of inFinal) {
    if (key === "Promise" && !PROMISE_SHAPE.test(value)) {
      findings.push({ kind: "badPromise", value })
    }
    if (key === "Relates" && !RELATES_SHAPE.test(value)) {
      findings.push({ kind: "badRelates", value })
    }
    if (key === "Call" && !CALL_SHAPE.test(value)) {
      findings.push({ kind: "badCall", value })
    }
    if (key === "Siblings" && !isSiblingsLine(value)) {
      findings.push({ kind: "badSiblings", value })
    }
  }
  const kind = kinds.length === 1 ? kinds[0]?.[1] : undefined
  if (inFinal.some(([key]) => key === "Relates") && kind === "story") {
    findings.push({ kind: "relatesOnStory" })
  }
  const siblings = inFinal.filter(([key]) => key === "Siblings").length
  if (siblings > 0 && kind === "story") {
    findings.push({ kind: "siblingsOnStory" })
  }
  if (siblings > 1) {
    findings.push({ kind: "duplicateSiblings" })
  }
  if (
    siblings === 0 &&
    kind === "defect" &&
    inFinal.some(([key]) => key === "Promise")
  ) {
    findings.push({ kind: "missingSiblings" })
  }
  return findings
}

/**
 * The call ids a well-formed message's final paragraph names on `Call:`
 * lines, in order. Whether each is in the calls record at that commit is the
 * script's to check: it reads the record there (`calls-record.ts`).
 */
export function callIdsOf(message: string): Array<string> {
  const paragraphs = message.trim().split(/\n[ \t]*\n/)
  if (paragraphs.length < 2) return []
  return recordLines(paragraphs[paragraphs.length - 1] ?? "")
    .filter(([key, value]) => key === "Call" && CALL_SHAPE.test(value))
    .flatMap(([, value]) => value.split(",").map((id) => id.trim()))
}

/**
 * A Siblings value that reads as one: the shape, and every path from the
 * repository root (no empty, `.` or `..` segment, no leading `/`), so a path
 * cannot name the whole tree.
 */
function isSiblingsLine(value: string): boolean {
  if (!SIBLINGS_SHAPE.test(value)) return false
  if (value.startsWith("none,")) return true
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => !entry.startsWith("pnpm "))
    .every((path) =>
      path
        .replace(/\/$/, "")
        .split("/")
        .every(
          (segment) => segment !== "" && segment !== "." && segment !== ".."
        )
    )
}

export type Sibling =
  | { readonly kind: "path"; readonly path: string }
  | { readonly kind: "check"; readonly script: string }

/**
 * What a well-formed message's `Siblings:` line names, in order; empty for
 * `none,` or no line. Whether each exists at the commit is the script's to
 * check.
 */
export function siblingsOf(message: string): Array<Sibling> {
  const paragraphs = message.trim().split(/\n[ \t]*\n/)
  if (paragraphs.length < 2) return []
  const line = recordLines(paragraphs[paragraphs.length - 1] ?? "").find(
    ([key, value]) => key === "Siblings" && isSiblingsLine(value)
  )
  if (line === undefined || line[1].startsWith("none,")) return []
  return line[1].split(",").map((raw): Sibling => {
    const entry = raw.trim()
    return entry.startsWith("pnpm ")
      ? { kind: "check", script: entry.slice("pnpm ".length) }
      : { kind: "path", path: entry.replace(/\/$/, "") }
  })
}

/** One human-readable line per finding, naming the fix. */
export function describeTrailerFinding(finding: TrailerFinding): string {
  switch (finding.kind) {
    case "missingKind": {
      return "no Change-Kind trailer. End the message with a paragraph holding `Change-Kind: story` or `Change-Kind: defect`."
    }
    case "kindNotFinal": {
      return "Change-Kind is not in the final paragraph. Remove the blank line between it and the lines below it (Co-Authored-By and the rest)."
    }
    case "duplicateKind": {
      return "more than one Change-Kind trailer. A commit is one kind; a change that is both is two PRs."
    }
    case "badKind": {
      return `Change-Kind is \`${finding.value}\`; it must be \`story\` or \`defect\`.`
    }
    case "notFinal": {
      return `${finding.key} is not in the final paragraph. Keep it with Change-Kind, with no blank line between them.`
    }
    case "badPromise": {
      return `\`Promise: ${finding.value}\` does not read \`Promise: <ID> <path>… | <dimension>, …\` (an ID such as SS2, its scope's paths, then \` | \` and its Family's dimensions).`
    }
    case "badRelates": {
      return `\`Relates: ${finding.value}\` does not read \`Relates: <ID> breaks\`, \`Relates: <ID> widens\` or \`Relates: <ID> shares <dimension>\`.`
    }
    case "badCall": {
      return `\`Call: ${finding.value}\` does not read \`Call: <ID>, …\` (each a call's id in docs/calls/, such as C12).`
    }
    case "relatesOnStory": {
      return "Relates: relates a failing state to an earlier promise, so it goes with `Change-Kind: defect`, not story."
    }
    case "badSiblings": {
      return `\`Siblings: ${finding.value}\` does not read \`Siblings: <path>, …\` (each a path from the repository root, or \`pnpm check:<name>\` whose allowlist lists them) or \`Siblings: none, <why no other place shares the mechanism>\`.`
    }
    case "missingSiblings": {
      return "a defect that declares or amends a promise names the family it checked: add `Siblings: <path>, …` (the other places that share the failing mechanism, or the `pnpm check:<name>` that lists them) or `Siblings: none, <why>`."
    }
    case "duplicateSiblings": {
      return "more than one Siblings trailer. Name every sibling on one line, separated by commas."
    }
    case "siblingsOnStory": {
      return "Siblings: names the family a defect checked, so it goes with `Change-Kind: defect`, not story."
    }
    default: {
      const unhandled: never = finding
      throw new Error(`Unhandled trailer finding: ${String(unhandled)}`)
    }
  }
}
