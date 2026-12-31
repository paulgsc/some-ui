// Three guards over this repo's GitHub Actions files, each a pure function
// over a file's text. `scripts/check-workflows.ts` runs them over every
// tracked `.github/workflows/*.y(a)ml` and `.github/actions/**/action.y(a)ml`.
//
// Retention (CLAUDE.md, "Workflow storage"): an `actions/upload-artifact` or
// `actions/upload-pages-artifact` step sets `retention-days: 1`, or sets it
// explicitly to something else and says why in a `Retention:` line of the
// unbroken `#` comment block directly above the step. A step with no
// `retention-days` at all fails either way: the repo default (90 days unless
// changed in Settings) is not a period anybody chose, and a stated reason
// should sit next to the number it justifies. So does a value that is not a
// literal number of days (`0`, empty, a `${{ }}` expression): each can
// resolve to that default.
//
// RS1 (CLAUDE.md, "Cross-repo coupling"): `server-route-snapshot.yml`, byte
// for byte, hashes to RS1_FINGERPRINT. Every edit fails until the pin moves in
// the same change, comment lines included, and so does a deletion or rename.
// The pin bump is where a reviewer applies RS1's falsifier to the diff: a
// comment-only change needs no re-check, anything else does. The raw bytes, not
// a normal form with the free lines taken out, because telling a comment from
// a `#` line inside a multi-line scalar is YAML parsing, and each lexical
// attempt at it left an edit that changed the workflow without moving the pin
// (#1604: trailing blanks under `|+`, trailing whitespace, `- |` items).
//
// Installs (#1618): a workflow installs the workspace through
// `.github/actions/node-ci-setup`; an inline `pnpm … install` carries a
// `Why not node-ci-setup:` line in the comment block directly above its step.
//
// RS2 (same section): no workflow or composite action other than
// `server-route-snapshot.yml` names `bot/server-route-snapshot`.
//
// Families (same section, "Retention"): every upload step's artifact name and
// every `actions/cache` key belongs to a family in retention.ts, the upload's
// `retention-days` equals its family's TTL and its workflow is the family's,
// retention.yml runs after every workflow that uploads a family kept across
// runs, and a `docker/build-push-action` step turns off its build-record
// upload, which no family declares.
//
// AMO1 (extensions/docs/amo-compliance.md, "Who approves a submission"): a
// submission to addons.mozilla.org waits on the owner. The AMO credentials,
// `web-ext sign` and any whole-`secrets` dump are named only in
// AMO_SIGN_FILE, and there every job that names a secret or `web-ext` needs
// the job that calls `_environment-approval.yml` with `environment:
// amo-release`, and has no `if:` of its own, since `always()` or `failure()`
// would run it after the approval is refused. A missing approval job fails
// every such job, and so does a job written in a shape this can't read.
//
// Paths filters (CD1, `_detect-changes.yml`): a `dorny/paths-filter` step
// whose `predicate-quantifier` is `some` (its default) writes no leading-`!`
// pattern. Under `some` a file counts when any pattern matches it, and a
// negated pattern matches every file it does not name, so `!**/*.md` turns a
// filter on for every non-Markdown change. The positive extglob
// (`crates/**/!(*.md)`) says what such a line meant.
//
// Turbo filters (EXB1): no line builds what depends on a folder's packages.
//
// Cache requests (CRL1): a step that caches uses `actions/cache`.
//
// pnpm settings (PNV1): no `npm_config_*` variable; pnpm ignores nearly all.
//
// Deliberately lexical, like test-layout.ts: a YAML parser would need an
// install for a check that otherwise runs on bare Node. So each rule accepts a
// closed shape and fails the rest, rather than listing shapes it rejects.

import { createHash } from "node:crypto"

import { ARTIFACT_FAMILIES, CACHE_FAMILIES, cacheFamily } from "./retention.ts"

export const RS1_FILE = ".github/workflows/server-route-snapshot.yml"
// Updating this pin is the RS1 re-check: whoever changes it confirms, in the
// same change, that the workflow still only reads and dispatches.
const RS1_FINGERPRINT =
  "2c118ae52a4c18f0057f8f05e25d3d1b9faa88e77e05103e0c4dd5650bf7e6a2"
const SNAPSHOT_BRANCH = "bot/server-route-snapshot"
export const RETENTION_FILE = ".github/workflows/retention.yml"
export const AMO_SIGN_FILE = ".github/workflows/_extension-sign.yml"
export const AMO_ENVIRONMENT = "amo-release"
const APPROVAL_WORKFLOW = "./.github/workflows/_environment-approval.yml"

/**
 * UF1 (#3944): every ui-fit spec runs on a PR, at every phone and panel
 * viewport it measures (its Family: each spec under `UI_FIT_DIR`, each size
 * in apps/www/tests/ui-fit/harness.ts). The ui-fit step in `UI_FIT_RUNNER`
 * names its specs one by one, so a spec it leaves out is run by nothing,
 * and a surface it measures can break with every check green (Now's start
 * sheet at 780×390 did, on #3940).
 */
export const UI_FIT_DIR = "apps/www/tests/ui-fit/"
export const UI_FIT_RUNNER = ".github/workflows/pr.yml"

export type WorkflowViolation =
  | {
      readonly kind: "retentionMissing"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "retentionUnreadable"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "retentionNotDays"
      readonly file: string
      readonly line: number
      readonly value: string
    }
  | {
      readonly kind: "retentionUnstated"
      readonly file: string
      readonly line: number
      readonly value: string
    }
  | {
      readonly kind: "rs1Changed"
      readonly file: string
      readonly actual: string | null
    }
  | { readonly kind: "rs2Named"; readonly file: string; readonly line: number }
  | { readonly kind: "uiFitUnrun"; readonly file: string }
  | {
      readonly kind: "amoOutsideSign"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "amoUnapproved"
      readonly file: string
      readonly line: number
      readonly job: string
    }
  | {
      readonly kind: "amoHoisted"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "amoUnreadable"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "artifactUndeclared"
      readonly file: string
      readonly line: number
      readonly name: string
    }
  | {
      readonly kind: "artifactTtl"
      readonly file: string
      readonly line: number
      readonly name: string
      readonly value: string
      readonly ttlDays: number
    }
  | {
      readonly kind: "artifactProducer"
      readonly file: string
      readonly line: number
      readonly name: string
      readonly workflow: string
    }
  | {
      readonly kind: "cacheUndeclared"
      readonly file: string
      readonly line: number
      readonly key: string
    }
  | {
      readonly kind: "cacheAction"
      readonly file: string
      readonly line: number
      readonly action: string
    }
  | {
      readonly kind: "ignoredPnpmSetting"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "retentionTrigger"
      readonly file: string
      readonly workflow: string
    }
  | {
      readonly kind: "familyWorkflowUnknown"
      readonly file: string
      readonly workflow: string
    }
  | {
      readonly kind: "pathsFilterNegation"
      readonly file: string
      readonly line: number
      readonly pattern: string
    }
  | {
      readonly kind: "pathsFilterUnreadable"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "dependentsFilter"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "inlineInstall"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "buildRecord"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "prCommitHooks"
      readonly file: string
      readonly line: number
    }
  | {
      readonly kind: "changesetsPairing"
      readonly file: string
      readonly line: number
      readonly ref: string
      readonly cliMajor: number | null
      // The action major paired with `cliMajor`, or null if none is known.
      readonly expected: number | null
    }

const UPLOAD_STEP =
  /^(\s*)(-\s+)?uses:\s*["']?actions\/upload-(?:pages-)?artifact@/
// The same reference anywhere else on a line (`- {uses: actions/upload-…}`)
// is a step this check cannot read, so it fails rather than being skipped.
const UPLOAD_ANYWHERE = /uses:\s*["']?actions\/upload-(?:pages-)?artifact@/
const SEQUENCE_ITEM = /^(\s*)-(\s+)\S/
const CACHE_STEP =
  /^(\s*)(-\s+)?uses:\s*["']?actions\/cache(?:\/restore|\/save)?@/
const BUILD_PUSH_STEP = /^(\s*)(-\s+)?uses:\s*["']?docker\/build-push-action@/
const CREATE_PR_STEP =
  /^(\s*)(-\s+)?uses:\s*["']?peter-evans\/create-pull-request@/
const CREATE_PR_ANYWHERE = /uses:\s*["']?peter-evans\/create-pull-request@/
// changesets/action and its sub-actions (`changesets/action/publish@…`).
const CHANGESETS_ANYWHERE =
  /uses:\s*["']?changesets\/action(?:\/[\w-]+)?@([^\s"'},]*)/
const CHANGESETS_STEP = new RegExp(
  `^\\s*(?:-\\s+)?${CHANGESETS_ANYWHERE.source}`
)
const PATHS_FILTER_STEP = /^(\s*)(-\s+)?uses:\s*["']?dorny\/paths-filter@/
const PATHS_FILTER_ANYWHERE = /uses:\s*["']?dorny\/paths-filter@/
// A pattern item in a filter's list (`- '!x'`) or a change-status item
// (`added|modified: '!x'`) whose pattern starts with `!`.
const NEGATED_PATTERN =
  /^\s*(?:-\s+)?(?:[a-z|]+:\s+)?(["']?)(!.*?)\1\s*(?:#.*)?$/
// A flow list in a filter (`rust: ['a', '!b']`) holding a negated pattern.
const FLOW_NEGATED =
  /^\s*(?:-\s+)?[\w|-]+:\s*\[(?:[^\]]*?[\s,])?["']?(![^"',\]]*)/
const QUANTIFIERS: ReadonlySet<string> = new Set([
  "some",
  "every",
  "some-with-excludes",
])
const WITH_KEY = /^\s*with:(.*)$/
const ENV_KEY = /^\s*env:(.*)$/
const RETENTION_TAG = /^#+\s*Retention:\s*\S/
const DAYS = /^[1-9][0-9]*$/

export function indentOf(line: string): number {
  return line.length - line.trimStart().length
}

export function isBlankOrComment(line: string): boolean {
  const trimmed = line.trim()
  return trimmed === "" || trimmed.startsWith("#")
}

// `"1"`, `'1'` and `1 # note` all read as `1`.
export function scalarValue(raw: string): string {
  const withoutComment = raw.replace(/\s+#.*$/, "").trim()
  const quoted = /^(["'])(.*)\1$/.exec(withoutComment)
  return quoted?.[2] ?? withoutComment
}

// The line a step starts on: its own `- ` item line, found by walking up
// from the `uses:` key to the item whose key column is the same.
function stepStart(lines: ReadonlyArray<string>, usesLine: number): number {
  const keyColumn = indentOf(lines[usesLine] ?? "")
  for (let i = usesLine - 1; i >= 0; i--) {
    const line = lines[i] ?? ""
    if (isBlankOrComment(line)) continue
    const item = SEQUENCE_ITEM.exec(line)
    if (item && `${item[1] ?? ""}-${item[2] ?? ""}`.length === keyColumn)
      return i
    if (indentOf(line) < keyColumn) break
  }
  return usesLine
}

// The step's lines, its `- ` marker blanked so every key sits at `keyColumn`.
function stepBody(
  lines: ReadonlyArray<string>,
  start: number,
  keyColumn: number
): Array<string> {
  const first = lines[start] ?? ""
  const body = [
    SEQUENCE_ITEM.test(first)
      ? " ".repeat(keyColumn) + first.slice(keyColumn)
      : first,
  ]
  for (const next of lines.slice(start + 1)) {
    if (!isBlankOrComment(next) && indentOf(next) < keyColumn) break
    body.push(next)
  }
  return body
}

// One closed shape, not a list of rejected ones: a value counts only as a
// direct child of the step's block-style `with:` map (or `env:`, for an
// environment variable), the one place the action receives it. Anywhere else
// (under the other map, nested deeper) it is missing, and a flow-style
// `with: {...}`, like a whole `- {uses: ...}` step, is reported as unreadable
// rather than guessed at.
type WithValue =
  | { readonly shape: "value"; readonly value: string }
  | { readonly shape: "missing" | "flow" }

function withValue(
  body: ReadonlyArray<string>,
  keyColumn: number,
  key: string,
  map: "with" | "env" = "with"
): WithValue {
  const pattern = new RegExp(`^\\s*${key}:\\s*(.*)$`)
  const mapKey = map === "with" ? WITH_KEY : ENV_KEY
  for (const [index, line] of body.entries()) {
    const withKey = mapKey.exec(line)
    if (!withKey || indentOf(line) !== keyColumn) continue
    if ((withKey[1] ?? "").replace(/(^|\s+)#.*$/, "").trim() !== "") {
      return { shape: "flow" }
    }
    let childColumn: number | null = null
    for (const child of body.slice(index + 1)) {
      if (isBlankOrComment(child)) continue
      if (indentOf(child) <= keyColumn) break
      childColumn ??= indentOf(child)
      const found = pattern.exec(child)
      if (found && indentOf(child) === childColumn) {
        return { shape: "value", value: scalarValue(found[1] ?? "") }
      }
    }
    return { shape: "missing" }
  }
  return { shape: "missing" }
}

type Step = {
  readonly start: number
  readonly keyColumn: number
  readonly body: ReadonlyArray<string>
}

function stepsUsing(lines: ReadonlyArray<string>, uses: RegExp): Array<Step> {
  const found: Array<Step> = []
  lines.forEach((line, index) => {
    const match = uses.exec(line)
    if (!match) return
    const keyColumn = `${match[1] ?? ""}${match[2] ?? ""}`.length
    const start = match[2] ? index : stepStart(lines, index)
    found.push({ start, keyColumn, body: stepBody(lines, start, keyColumn) })
  })
  return found
}

export function findRetentionViolations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  const lines = text.split(/\r?\n/)
  const violations: Array<WorkflowViolation> = []
  lines.forEach((line, index) => {
    const upload = UPLOAD_STEP.exec(line)
    if (!upload) {
      if (!line.trim().startsWith("#") && UPLOAD_ANYWHERE.test(line)) {
        violations.push({ kind: "retentionUnreadable", file, line: index + 1 })
      }
      return
    }
    const keyColumn = `${upload[1] ?? ""}${upload[2] ?? ""}`.length
    const start = upload[2] ? index : stepStart(lines, index)

    const found = withValue(
      stepBody(lines, start, keyColumn),
      keyColumn,
      "retention-days"
    )
    if (found.shape === "flow") {
      violations.push({ kind: "retentionUnreadable", file, line: start + 1 })
      return
    }
    if (found.shape !== "value") {
      violations.push({ kind: "retentionMissing", file, line: start + 1 })
      return
    }
    const { value } = found
    if (value === "1") return
    if (!DAYS.test(value)) {
      violations.push({
        kind: "retentionNotDays",
        file,
        line: start + 1,
        value,
      })
      return
    }

    let tagged = false
    for (const above of lines.slice(0, start).reverse()) {
      if (!above.trim().startsWith("#")) break
      if (RETENTION_TAG.test(above.trim())) tagged = true
    }
    if (!tagged) {
      violations.push({
        kind: "retentionUnstated",
        file,
        line: start + 1,
        value,
      })
    }
  })
  return violations
}

// The step's artifact name as written, or the action's default.
function artifactName(body: ReadonlyArray<string>, keyColumn: number): string {
  const found = withValue(body, keyColumn, "name")
  if (found.shape === "value") return found.value
  return body.some((line) => /upload-pages-artifact@/.test(line))
    ? "github-pages"
    : "artifact"
}

// Every upload's name is a declared family's, kept for that family's TTL. A
// step whose retention-days is missing or unreadable is the retention rule's
// to report, not this one's.
export function findArtifactFamilyViolations(
  file: string,
  text: string,
  producers: ReadonlyArray<string>
): Array<WorkflowViolation> {
  const violations: Array<WorkflowViolation> = []
  for (const { start, keyColumn, body } of stepsUsing(
    text.split(/\r?\n/),
    UPLOAD_STEP
  )) {
    const name = artifactName(body, keyColumn)
    const family = ARTIFACT_FAMILIES.find((f) => f.name === name)
    if (!family) {
      violations.push({
        kind: "artifactUndeclared",
        file,
        line: start + 1,
        name,
      })
      continue
    }
    for (const workflow of producers) {
      if (!family.workflows.includes(workflow)) {
        violations.push({
          kind: "artifactProducer",
          file,
          line: start + 1,
          name,
          workflow,
        })
      }
    }
    const retention = withValue(body, keyColumn, "retention-days")
    if (
      retention.shape === "value" &&
      retention.value !== String(family.ttlDays)
    ) {
      violations.push({
        kind: "artifactTtl",
        file,
        line: start + 1,
        name,
        value: retention.value,
        ttlDays: family.ttlDays,
      })
    }
  }
  return violations
}

// A workflow's triggers: the direct children of its `on:` key (keys or list
// items), or the value on the same line (`on: push`, `on: [push, …]`).
function triggers(text: string): Set<string> {
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex((line) => /^["']?on["']?:/.test(line))
  if (start < 0) return new Set()
  const inline = (lines[start] ?? "")
    .replace(/^["']?on["']?:/, "")
    .replace(/\s+#.*$/, "")
  const found = new Set(inline.match(/[a-z_]+/g) ?? [])
  let column: number | null = null
  for (const line of lines.slice(start + 1)) {
    if (isBlankOrComment(line)) continue
    if (indentOf(line) === 0) break
    column ??= indentOf(line)
    const key = /^\s*(?:-\s+)?([a-z_]+)(?::|\s*$)/.exec(line)?.[1]
    if (key !== undefined && indentOf(line) === column) found.add(key)
  }
  return found
}

// The `name:` of each top-level workflow whose runs execute a file: its own
// for a workflow it triggers, its callers' for a reusable workflow or a
// composite action, since a run carries the caller's name.
export function producerNames(
  texts: ReadonlyMap<string, string>
): Map<string, Array<string>> {
  const callers = new Map<string, Set<string>>()
  const own = new Map<string, string>()
  for (const [file, text] of texts) {
    if (file.startsWith(".github/workflows/")) {
      const on = triggers(text)
      on.delete("workflow_call")
      // A run with no `name:` is named after its file's path.
      const name = /^name:\s*(.+)$/m.exec(text)?.[1]
      if (on.size > 0)
        own.set(file, name === undefined ? file : scalarValue(name))
    }
    for (const match of text.matchAll(
      /^\s*(?:-\s+)?uses:\s*["']?\.\/(\.github\/[^"'\s@]+)/gm
    )) {
      const target = (match[1] ?? "").replace(/\/+$/, "")
      const callees =
        target.endsWith(".yml") || target.endsWith(".yaml")
          ? [target]
          : [`${target}/action.yml`, `${target}/action.yaml`]
      for (const callee of callees) {
        callers.set(callee, (callers.get(callee) ?? new Set()).add(file))
      }
    }
  }
  // A file's runs carry its own name when something else triggers it, and
  // its callers' names when it is called: both, for a workflow that is both.
  const resolve = (file: string, seen: Set<string>): Array<string> => {
    if (seen.has(file)) return []
    seen.add(file)
    const name = own.get(file)
    return [
      ...(name === undefined ? [] : [name]),
      ...[...(callers.get(file) ?? [])].flatMap((caller) =>
        resolve(caller, seen)
      ),
    ]
  }
  return new Map(
    [...texts.keys()].map((file) => [
      file,
      [...new Set(resolve(file, new Set()))].sort(),
    ])
  )
}

// The literal key prefix an `actions/cache` step writes under: the text before
// its first `${{ }}` expression.
export function literalKeyPrefix(key: string): string {
  return key.split("${{")[0] ?? ""
}

// Every `actions/cache` key starts with a declared family's prefix.
export function findCacheViolations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  const lines = text.split(/\r?\n/)
  const violations: Array<WorkflowViolation> = []
  for (const { start, keyColumn, body } of stepsUsing(lines, CACHE_STEP)) {
    const found = withValue(body, keyColumn, "key")
    const key = found.shape === "value" ? found.value : ""
    if (!cacheFamily(literalKeyPrefix(key), CACHE_FAMILIES)) {
      violations.push({ kind: "cacheUndeclared", file, line: start + 1, key })
    }
  }
  return violations
}

/**
 * **CRL1: no job spends the cache requests every other job needs.**
 * GitHub answers 1,500 cache downloads a minute for the whole repository and
 * refuses the rest with a 429, which `actions/cache` reports as "not found".
 * magic-nix-cache-action asked once or twice for each Nix store path, some
 * 300 a job, so on 2026-12-24 the résumé's fonts were refused with it and
 * fetched from a busy host that failed good pull requests (#4396).
 * - _Family:_ each workflow and composite action × the caching action it names
 *   × how the step is written (block, flow, quotes).
 * - _Proof:_ this check, over every tracked workflow file, and its tests: an
 *   action with "cache" in its name is `actions/cache`, whose step asks for
 *   one entry however many files it holds, or one in this repository. A
 *   `uses` whose reference is not whole on its own line fails too.
 * - _Tolerance:_ an action that caches under another name, and Docker's
 *   `type=gha`, which asks for each layer of the www image, are not read.
 *   Nor is a `uses` in a flow mapping on a line that does not open one, or
 *   written as an explicit `? uses` key.
 */
const USES_LINE =
  /^\s*(?:-\s+)*(?:(?:[\w"'-]+:\s+)?(?:&\S+\s+)?[[{]|["']?uses\b)/
const USES_KEY =
  /(?:^|[\s{,[])(?:["']uses["']\s*:|uses\s*:(?=\s|$))\s*([^\s,}]*)/g
// A whole reference: `owner/repo…@ref`, `./path` or `docker://…`, quoted or not.
const REFERENCE =
  /^(["']?)((?:\.\/|docker:\/\/)[^"']+|[\w.-]+\/[\w./-]+@[^"']+)\1$/

export function findCacheActionViolations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  return text.split(/\r?\n/).flatMap((line, index) => {
    const code = line.replace(/(?:^|\s)#.*$/, "")
    if (!USES_LINE.test(code)) return []
    return [...code.matchAll(USES_KEY)].flatMap((match) => {
      const value = match[1] ?? ""
      const action = REFERENCE.exec(value)?.[2]?.split("@")[0]
      const allowed =
        action !== undefined &&
        (action.startsWith("./") ||
          !/cache/i.test(action) ||
          /^actions\/cache(?:\/|$)/i.test(action))
      return allowed
        ? []
        : [
            {
              kind: "cacheAction" as const,
              file,
              line: index + 1,
              action: action ?? value,
            },
          ]
    })
  })
}

/**
 * **PNV1: no workflow sets an `npm_config_*` variable.**
 * pnpm 12 reads `pnpm_config_*` and ignores nearly every `npm_config_*`
 * (`userconfig` is still read), without a word.
 * The pnpm store's cache set its folder that way, so each job looked for a
 * cache no job could save.
 * - _Family:_ each workflow and composite action × where the variable is set
 *   (`env:`, `$GITHUB_ENV`, inline in a `run:`) × its case.
 * - _Proof:_ this check, over every tracked workflow file, and its tests.
 * - _Tolerance:_ a script a workflow calls is not read, nor what follows a
 *   ` #` inside quotes. A setting meant for npm itself is refused too.
 */
const NPM_CONFIG = /(?<![A-Za-z0-9_])npm_config_/i

export function findIgnoredPnpmSettingViolations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  return text
    .split(/\r?\n/)
    .flatMap((line, index) =>
      NPM_CONFIG.test(line.replace(/(?:^|\s)#.*$/, ""))
        ? [{ kind: "ignoredPnpmSetting" as const, file, line: index + 1 }]
        : []
    )
}

const INSTALL = /\bpnpm\b[^#]*\binstall\b/
const INSTALL_TAG = /^#+\s*Why not node-ci-setup:\s*\S/

// Every inline install in a workflow says why it is not node-ci-setup's.
export function findInlineInstallViolations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  if (!file.startsWith(".github/workflows/")) return []
  const lines = text.split(/\r?\n/)
  const violations: Array<WorkflowViolation> = []
  lines.forEach((line, index) => {
    if (line.trim().startsWith("#") || !INSTALL.test(line)) return
    // The step is the nearest `- ` item above that holds this line.
    let start = index
    while (start >= 0) {
      const candidate = lines[start] ?? ""
      if (
        SEQUENCE_ITEM.test(candidate) &&
        (start === index || indentOf(candidate) < indentOf(line))
      ) {
        break
      }
      start -= 1
    }
    let tagged = false
    for (const above of lines.slice(0, Math.max(start, 0)).reverse()) {
      if (!above.trim().startsWith("#")) break
      if (INSTALL_TAG.test(above.trim())) tagged = true
    }
    if (!tagged) {
      violations.push({ kind: "inlineInstall", file, line: index + 1 })
    }
  })
  return violations
}

/**
 * **EXB1: no workflow asks turbo for what depends on a folder's packages.**
 * Turbo's dots select dependents before a package and dependencies after it,
 * so `...{./extensions/*}` built www and the résumé in Extension CI, and a
 * busy font host failed an extension's check over fonts it never used.
 * - _Family:_ each workflow and composite action × a word with dots before a
 *   folder (`...{./a}`, `...^{./a}`, `..../a`) × its quotes × its flag, on the
 *   same line or the one above.
 * - _Proof:_ this check, over every tracked workflow file, and its tests.
 * - _Tolerance:_ what a change reaches (`...[<ref>]`, `...{./a}[<ref>]`) is
 *   meant that way. A filter by a package's name, or one that only leaves
 *   packages out, is not read.
 */
const DEPENDENTS_OF_FOLDER = /(?:^|[\s"'=])\.\.\.\^?(?:\{[^}]*\}(?!\[)|\.\.?\/)/

export function findDependentsFilterViolations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  return text
    .split(/\r?\n/)
    .flatMap((line, index) =>
      DEPENDENTS_OF_FOLDER.test(line.replace(/(?:^|\s)#.*$/, ""))
        ? [{ kind: "dependentsFilter" as const, file, line: index + 1 }]
        : []
    )
}

// A build-push step uploads a build record as an artifact unless told not to.
export function findBuildRecordViolations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  const lines = text.split(/\r?\n/)
  return stepsUsing(lines, BUILD_PUSH_STEP)
    .filter(({ body, keyColumn }) => {
      const found = withValue(
        body,
        keyColumn,
        "DOCKER_BUILD_RECORD_UPLOAD",
        "env"
      )
      return found.shape !== "value" || found.value !== "false"
    })
    .map(({ start }) => ({ kind: "buildRecord", file, line: start + 1 }))
}

// WR1 (#2601): create-pull-request commits with git, which runs the husky
// hooks once a pnpm call in the job has installed them, and their pnpm is
// only on PATH inside `nix develop`. So its step turns them off.
export function findPrCommitHookViolations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  const lines = text.split(/\r?\n/)
  const unreadable = lines.flatMap((line, index) =>
    !CREATE_PR_STEP.test(line) &&
    !line.trim().startsWith("#") &&
    CREATE_PR_ANYWHERE.test(line)
      ? [{ kind: "prCommitHooks" as const, file, line: index + 1 }]
      : []
  )
  return [
    ...stepsUsing(lines, CREATE_PR_STEP)
      .filter(({ body, keyColumn }) => {
        const found = withValue(body, keyColumn, "HUSKY", "env")
        return found.shape !== "value" || found.value !== "0"
      })
      .map(({ start }) => ({
        kind: "prCommitHooks" as const,
        file,
        line: start + 1,
      })),
    ...unreadable,
  ]
}

// CS1 (#2602): changesets/action reads what the Changesets CLI did, and its
// majors pair with the CLI's: v1 with CLI v2 (it finds what was published
// from "New tag:" lines, which CLI v3 no longer prints, so under v3 it pushes
// no tag and makes no GitHub release, silently), v2 with CLI v3 (it refuses
// CLI v2 at start-up). So a step pins the major this table pairs with the
// root package.json's `@changesets/cli`, and a CLI major the table doesn't
// know fails until someone checks the new pair and adds it.
const CHANGESETS_ACTION_MAJOR: Readonly<Record<number, number>> = {
  2: 1,
  3: 2,
}

export function changesetsCliMajor(rootPackageJson: string): number | null {
  try {
    const parsed: unknown = JSON.parse(rootPackageJson)
    if (typeof parsed !== "object" || parsed === null) return null
    for (const field of ["devDependencies", "dependencies"]) {
      const deps: unknown = Reflect.get(parsed, field)
      if (typeof deps !== "object" || deps === null) continue
      const range: unknown = Reflect.get(deps, "@changesets/cli")
      if (typeof range !== "string") continue
      const major = /^(?:workspace:)?[\^~]?(\d+)\.\d+\.\d+$/.exec(range.trim())
      return major ? Number(major[1]) : null
    }
    return null
  } catch {
    return null
  }
}

export function findChangesetsPairingViolations(
  file: string,
  text: string,
  cliMajor: number | null
): Array<WorkflowViolation> {
  const expected =
    cliMajor === null ? undefined : CHANGESETS_ACTION_MAJOR[cliMajor]
  return text.split(/\r?\n/).flatMap((line, index) => {
    const anywhere = CHANGESETS_ANYWHERE.exec(line)
    if (!anywhere || line.trim().startsWith("#")) return []
    const ref = anywhere[1] ?? ""
    // A commit pin (C953) names its version in the comment after it, the
    // `# v2.1.2` Dependabot keeps beside the hash; a bare hash is unreadable.
    const pinned = /^[0-9a-f]{40}$/.test(ref)
      ? /\s#\s*(v\d+(?:\.\d+){0,2})\s*$/.exec(line)?.[1]
      : ref
    const major = /^v(\d+)(?:\.\d+){0,2}$/.exec(pinned ?? "")
    const paired =
      CHANGESETS_STEP.test(line) &&
      expected !== undefined &&
      major !== null &&
      Number(major[1]) === expected
    return paired
      ? []
      : [
          {
            kind: "changesetsPairing" as const,
            file,
            line: index + 1,
            ref,
            cliMajor,
            expected: expected ?? null,
          },
        ]
  })
}

// retention.yml runs after every workflow that uploads a family it keeps
// copies of (`keep` ≥ 1), so a new generation prunes the old at once; a
// family consumed in its run waits for the hourly sweep, within its TTL.
// Every workflow a family names exists.
export function checkRetentionTriggers(
  text: string | null,
  workflowNames: ReadonlySet<string>
): Array<WorkflowViolation> {
  const listed = new Set<string>()
  const lines = (text ?? "").split(/\r?\n/)
  const start = lines.findIndex((line) => /^\s*workflows:\s*$/.test(line))
  const column = indentOf(lines[start] ?? "")
  for (const line of start < 0 ? [] : lines.slice(start + 1)) {
    if (isBlankOrComment(line)) continue
    if (indentOf(line) <= column) break
    const item = /^\s*-\s+(.+)$/.exec(line)?.[1]
    if (item !== undefined) listed.add(scalarValue(item))
  }
  const violations: Array<WorkflowViolation> = []
  for (const workflow of new Set(
    ARTIFACT_FAMILIES.filter((f) => f.keep > 0).flatMap((f) => f.workflows)
  )) {
    if (!listed.has(workflow)) {
      violations.push({
        kind: "retentionTrigger",
        file: RETENTION_FILE,
        workflow,
      })
    }
  }
  for (const workflow of new Set(
    ARTIFACT_FAMILIES.flatMap((f) => f.workflows)
  )) {
    if (!workflowNames.has(workflow)) {
      violations.push({
        kind: "familyWorkflowUnknown",
        file: RETENTION_FILE,
        workflow,
      })
    }
  }
  return violations
}

// CD1. The filters are read only as a block scalar (`filters: |`) in the
// step's block `with:` map; any other shape, or a quantifier that is not a
// known literal, is unreadable and fails, like an upload step.
export function findPathsFilterViolations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  const lines = text.split(/\r?\n/)
  const violations: Array<WorkflowViolation> = []
  lines.forEach((line, index) => {
    if (
      !PATHS_FILTER_STEP.test(line) &&
      !line.trim().startsWith("#") &&
      PATHS_FILTER_ANYWHERE.test(line)
    ) {
      violations.push({ kind: "pathsFilterUnreadable", file, line: index + 1 })
    }
  })
  for (const step of stepsUsing(lines, PATHS_FILTER_STEP)) {
    const quantifier = withValue(
      step.body,
      step.keyColumn,
      "predicate-quantifier"
    )
    const filters = withValue(step.body, step.keyColumn, "filters")
    if (
      quantifier.shape === "flow" ||
      (quantifier.shape === "value" && !QUANTIFIERS.has(quantifier.value)) ||
      filters.shape !== "value" ||
      !/^[|>][-+]?$/.test(filters.value)
    ) {
      violations.push({
        kind: "pathsFilterUnreadable",
        file,
        line: step.start + 1,
      })
      continue
    }
    if (quantifier.shape === "value" && quantifier.value !== "some") continue
    const at = step.body.findIndex((l) => /^\s*filters:/.test(l))
    const column = indentOf(step.body[at] ?? "")
    for (const [offset, item] of step.body.slice(at + 1).entries()) {
      if (isBlankOrComment(item)) continue
      if (indentOf(item) <= column) break
      const flow = FLOW_NEGATED.exec(item)
      if (flow) {
        violations.push({
          kind: "pathsFilterNegation",
          file,
          line: step.start + at + offset + 2,
          pattern: flow[1] ?? "",
        })
        continue
      }
      const negated = NEGATED_PATTERN.exec(item)
      if (negated) {
        violations.push({
          kind: "pathsFilterNegation",
          file,
          line: step.start + at + offset + 2,
          pattern: negated[2] ?? "",
        })
      }
    }
  }
  return violations
}

export function rs1Fingerprint(text: string): string {
  return createHash("sha256").update(text).digest("hex")
}

export function checkRs1(text: string | null): Array<WorkflowViolation> {
  const actual = text === null ? null : rs1Fingerprint(text)
  return actual === RS1_FINGERPRINT
    ? []
    : [{ kind: "rs1Changed", file: RS1_FILE, actual }]
}

/**
 * The steps of `lines`: the items of each `steps:` list, each from its
 * `-` to the next item at its indent or a line indented as little as the
 * list's key. Read line by line, not as YAML (this script runs with no
 * install): a step written in flow style, or a list inside a `run:` block
 * scalar indented like steps, can mislead it, as #1604 found for every
 * lexical reading. Review holds what this misses.
 */
function stepsOf(
  lines: ReadonlyArray<string>
): ReadonlyArray<ReadonlyArray<string>> {
  const out: Array<ReadonlyArray<string>> = []
  lines.forEach((line, at) => {
    const list = /^(\s*)steps:\s*$/.exec(line)
    if (list === null) return
    const keyIndent = (list[1] ?? "").length
    let itemIndent: number | null = null
    let start: number | null = null
    const close = (end: number): void => {
      if (start !== null) out.push(lines.slice(start, end))
      start = null
    }
    let i = at + 1
    for (; i < lines.length; i++) {
      const next = lines[i] ?? ""
      if (isBlankOrComment(next)) continue
      const indent = indentOf(next)
      if (indent <= keyIndent) break
      if (/^\s*-(\s|$)/.test(next) && (itemIndent ?? indent) === indent) {
        itemIndent = indent
        close(i)
        start = i
      }
    }
    close(i)
  })
  return out
}

/** `line` less a trailing `#` comment: a `#` after a space, outside quotes. */
function uncommented(line: string): string {
  let quote: string | null = null
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quote !== null) {
      if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === "#" && (i === 0 || /\s/.test(line[i - 1] ?? "")))
      return line.slice(0, i)
  }
  return line
}

/**
 * What a step's own `run:` holds: its key at the step's own level (never
 * a `run:` nested under `with:` or `env:`, or inside another key's
 * value), its inline value and every line continuing it, less comments.
 */
function runOf(step: ReadonlyArray<string>): ReadonlyArray<string> {
  const first = step[0] ?? ""
  const level = indentOf(first) + 2
  const out: Array<string> = []
  step.forEach((line, i) => {
    const key = /^(\s*)(- )?run:(.*)$/.exec(line)
    if (key === null) return
    const keyIndent = (key[1] ?? "").length + (key[2] === undefined ? 0 : 2)
    if (keyIndent !== level) return
    out.push(key[3] ?? "")
    for (let j = i + 1; j < step.length; j++) {
      const next = step[j] ?? ""
      if (next.trim() !== "" && indentOf(next) <= keyIndent) break
      out.push(next)
    }
  })
  return out.filter((line) => !isBlankOrComment(line)).map(uncommented)
}

/** The run lines of the steps whose own `run:` builds the fixture pages (`build:fit`). */
function uiFitRunLines(runner: string): ReadonlyArray<string> {
  return stepsOf(runner.split(/\r?\n/))
    .map(runOf)
    .filter((run) => run.some((line) => line.includes("build:fit")))
    .flat()
}

/**
 * The ui-fit specs the ui-fit step of `runner` does not run (UF1): each
 * spec under `UI_FIT_DIR` must be named, as `tests/ui-fit/<file>`, in the
 * `run:` of a step whose own `run:` builds the fixture pages. A name
 * anywhere else (another step, a step's name, `if:` or `env:`, a comment)
 * runs nothing.
 */
export function findUnrunUiFitSpecs(
  specs: ReadonlyArray<string>,
  runner: string | null
): Array<WorkflowViolation> {
  const run = uiFitRunLines(runner ?? "").join("\n")
  return specs
    .filter((spec) => spec.startsWith(UI_FIT_DIR) && spec.endsWith(".spec.ts"))
    .filter(
      (spec) =>
        !new RegExp(
          `(?<![\\w./-])tests/ui-fit/${spec.slice(UI_FIT_DIR.length).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w./-])`
        ).test(run)
    )
    .map((file) => ({ kind: "uiFitUnrun", file }))
}

export function findRs2Violations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  if (file === RS1_FILE) return []
  const violations: Array<WorkflowViolation> = []
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.includes(SNAPSHOT_BRANCH)) {
      violations.push({ kind: "rs2Named", file, line: index + 1 })
    }
  })
  return violations
}

// What can submit to AMO: its credentials, the CLI's submit command (or a
// `web-ext` whose subcommand a line continuation hides), or every secret at
// once. Case-insensitive because expressions are (`toJson`).
const AMO_REACH =
  /\bAMO_(?:JWT|UPLOAD)|web-ext\b(?:[\s\\]*sign\b|\s*\\\s*$)|to_?json\s*\(\s*secrets\s*\)/i
// Inside AMO_SIGN_FILE, what makes a job need the owner's approval.
const SIGN_JOB_REACH = /\bsecrets\b|web-ext/i
// Outside its jobs: a secret's value, not the `secrets:` a caller hands over.
const HOISTED_REACH = /\$\{\{[^}]*\bsecrets\b|web-ext/i
const JOB_HEADER = /^ {2}([\w-]+):\s*(?:#.*)?$/

type Job = {
  readonly name: string
  readonly line: number
  readonly body: ReadonlyArray<string>
}

// The top-level jobs of a workflow written with two-space indentation, each
// with its body (the lines up to the next job or top-level key), and the
// first line that isn't in that shape: `jobs:` missing or written in flow
// style, or a job whose name is quoted or indented by another width.
function jobsOf(lines: ReadonlyArray<string>): {
  readonly jobs: ReadonlyArray<Job>
  /** Where the jobs section begins and ends, as line indexes. */
  readonly section: readonly [number, number]
  readonly unread: number | null
} {
  const start = lines.findIndex((line) => /^jobs:\s*(?:#.*)?$/.test(line))
  if (start === -1) return { jobs: [], section: [0, 0], unread: 1 }
  const after = lines.findIndex((line, i) => i > start && /^[^\s#]/.test(line))
  const end = after === -1 ? lines.length : after
  const jobs: Array<{ name: string; line: number; body: Array<string> }> = []
  let unread: number | null = null
  for (let i = start + 1; i < end; i += 1) {
    const line = lines[i] ?? ""
    const header = JOB_HEADER.exec(line)
    if (header) {
      jobs.push({ name: header[1] ?? "", line: i + 1, body: [] })
      continue
    }
    const job = jobs.at(-1)
    // A job's own keys start at four spaces; anything nearer the margin, or
    // before the first job, is a job this can't read.
    if (!isBlankOrComment(line) && (!job || !/^ {4}/.test(line)))
      unread ??= i + 1
    job?.body.push(line)
  }
  return { jobs, section: [start, end], unread }
}

// The jobs a job's `needs:` names, inline (`needs: a`, `needs: [a, b]`) or as
// a block list.
function needsOf(body: ReadonlyArray<string>): Set<string> {
  const names = new Set<string>()
  const index = body.findIndex((line) => /^ {4}needs:/.test(line))
  if (index === -1) return names
  const inline = (body[index] ?? "")
    .replace(/^ {4}needs:/, "")
    .replace(/#.*/, "")
  for (const name of inline.replaceAll(/[[\]"']/g, "").split(",")) {
    if (name.trim() !== "") names.add(name.trim())
  }
  for (const line of body.slice(index + 1)) {
    const item = /^ {6}-\s*["']?([\w-]+)/.exec(line)
    if (!item) break
    names.add(item[1] ?? "")
  }
  return names
}

function isAmoApproval(job: Job): boolean {
  const code = job.body.filter((line) => !isBlankOrComment(line))
  return (
    code.some((line) => line.trim() === `uses: ${APPROVAL_WORKFLOW}`) &&
    code.some((line) => line.trim() === `environment: ${AMO_ENVIRONMENT}`)
  )
}

export function findAmoViolations(
  file: string,
  text: string
): Array<WorkflowViolation> {
  const lines = text.split(/\r?\n/)
  if (file !== AMO_SIGN_FILE) {
    const violations: Array<WorkflowViolation> = []
    lines.forEach((line, index) => {
      if (AMO_REACH.test(line)) {
        violations.push({ kind: "amoOutsideSign", file, line: index + 1 })
      }
    })
    return violations
  }
  const { jobs, section, unread } = jobsOf(lines)
  if (unread !== null) return [{ kind: "amoUnreadable", file, line: unread }]
  // A credential in a workflow-level `env:` reaches every job, approved or not.
  const hoisted = lines.findIndex(
    (line, i) =>
      (i < section[0] || i >= section[1]) &&
      !isBlankOrComment(line) &&
      HOISTED_REACH.test(line)
  )
  if (hoisted !== -1) return [{ kind: "amoHoisted", file, line: hoisted + 1 }]
  const approvals = new Set(jobs.filter(isAmoApproval).map((job) => job.name))
  return jobs
    .filter((job) => !approvals.has(job.name))
    .filter((job) =>
      job.body.some(
        (line) => !isBlankOrComment(line) && SIGN_JOB_REACH.test(line)
      )
    )
    .filter(
      (job) =>
        // Quoted or spaced (`"if" :`) as YAML allows.
        job.body.some((line) => /^ {4}["']?if["']?\s*:/.test(line)) ||
        ![...needsOf(job.body)].some((n) => approvals.has(n))
    )
    .map((job) => ({
      kind: "amoUnapproved" as const,
      file,
      line: job.line,
      job: job.name,
    }))
}

export function isGuardedWorkflowPath(path: string): boolean {
  return (
    /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path) ||
    /^\.github\/actions\/.+\/action\.ya?ml$/.test(path)
  )
}

// oxlint-disable-next-line one-owner/no-local-primitive -- build tooling sits below core-utils in the build graph (#2112)
function assertNever(value: never): never {
  throw new Error(`unhandled workflow violation: ${JSON.stringify(value)}`)
}

export function describeWorkflowViolation(v: WorkflowViolation): string {
  switch (v.kind) {
    case "retentionMissing": {
      return `${v.file}:${v.line}: upload step sets no retention-days in its \`with:\` map. Set \`retention-days: 1\`, or a longer period with a \`# Retention: <why>\` line directly above the step.`
    }
    case "retentionUnreadable": {
      return `${v.file}:${v.line}: upload step is written in a form this check cannot read (a flow-style \`with: {...}\` or \`- {uses: ...}\`). Write it as a block mapping, with \`uses:\`, \`with:\` and \`retention-days\` each on their own line.`
    }
    case "retentionNotDays": {
      return `${v.file}:${v.line}: upload step sets retention-days to "${v.value}", not a literal number of days. 0, empty or an expression can mean the repo default, so no \`Retention:\` line can justify it.`
    }
    case "retentionUnstated": {
      return `${v.file}:${v.line}: upload step keeps its artifact for ${v.value} (not 1 day) with no \`# Retention: <why>\` line in the comment block directly above it.`
    }
    case "rs1Changed": {
      return v.actual === null
        ? `${v.file} is missing. Deleting, renaming or moving it changes RS1 (CLAUDE.md, "Cross-repo coupling"): re-check the claim, then update RS1_FILE and RS1_FINGERPRINT in packages/eslint/src/workflow-guards.ts.`
        : `${v.file} changed (fingerprint ${v.actual}). Unless the change is comment lines only, re-check RS1 (CLAUDE.md, "Cross-repo coupling"): it still only reads and dispatches. Then set RS1_FINGERPRINT in packages/eslint/src/workflow-guards.ts to that value in the same change.`
    }
    case "rs2Named": {
      return `${v.file}:${v.line}: names ${SNAPSHOT_BRANCH}. Only ${RS1_FILE} may (RS2, CLAUDE.md, "Cross-repo coupling"); paulgsc/server's routes.yml is that PR's one writer.`
    }
    case "amoOutsideSign": {
      return `${v.file}:${v.line}: names an AMO credential, \`web-ext sign\` or every secret at once. Only ${AMO_SIGN_FILE} may, behind the owner's \`${AMO_ENVIRONMENT}\` approval (AMO1, extensions/docs/amo-compliance.md): call that workflow instead.`
    }
    case "amoUnapproved": {
      return `${v.file}:${v.line}: job "${v.job}" reaches a secret or web-ext without needing a job that calls ${APPROVAL_WORKFLOW} with \`environment: ${AMO_ENVIRONMENT}\`, or has an \`if:\` that could run it after that approval is refused. Nothing goes to AMO before the owner approves it (AMO1).`
    }
    case "amoHoisted": {
      return `${v.file}:${v.line}: names a secret outside a job, where every job can read it, approved or not (AMO1). Name it in the job that needs the owner's approval.`
    }
    case "amoUnreadable": {
      return `${v.file}:${v.line}: this check can't read the jobs here, so it can't tell that each waits for the owner (AMO1). Write \`jobs:\` on its own line and each job's name unquoted, two spaces in.`
    }
    case "uiFitUnrun": {
      return `${v.file}: no step in ${UI_FIT_RUNNER} runs it, so what it measures can break with every check green (UF1, #3944). Add it to the ui-fit step's list of specs.`
    }
    case "artifactUndeclared": {
      return `${v.file}:${v.line}: uploads "${v.name}", which no family in packages/eslint/src/retention.ts declares. Add it to ARTIFACT_FAMILIES with its keep, TTL and workflows (CLAUDE.md, "Workflow storage").`
    }
    case "artifactTtl": {
      return `${v.file}:${v.line}: uploads "${v.name}" for ${v.value} day(s), but its family in packages/eslint/src/retention.ts says ${v.ttlDays}. Change one to match the other.`
    }
    case "artifactProducer": {
      return `${v.file}:${v.line}: uploads "${v.name}" in runs of "${v.workflow}", which its family in packages/eslint/src/retention.ts does not list, so retention.yml may not run after it. Add "${v.workflow}" to that family's workflows.`
    }
    case "cacheUndeclared": {
      return `${v.file}:${v.line}: caches under key "${v.key}", whose literal prefix no family in packages/eslint/src/retention.ts declares. Add it to CACHE_FAMILIES with its scope and keep.`
    }
    case "cacheAction": {
      return `${v.file}:${v.line}: uses "${v.action}", a caching action other than \`actions/cache\` or a reference this check can't read on one line. An action that keeps an entry per item can spend the repository's 1,500 cache requests a minute, and then every job's caches are refused (CRL1). Use \`actions/cache\`, one entry for the whole folder.`
    }
    case "ignoredPnpmSetting": {
      return `${v.file}:${v.line}: sets an \`npm_config_*\` variable, and pnpm ignores nearly all of them (PNV1). For pnpm, name it \`pnpm_config_*\`; for npm, pass the flag.`
    }
    case "retentionTrigger": {
      return `${v.file}: its workflow_run list does not name "${v.workflow}", which uploads a family kept across runs, so a new copy would not prune the old at once. Add it.`
    }
    case "familyWorkflowUnknown": {
      return `packages/eslint/src/retention.ts: a family names the workflow "${v.workflow}", but no workflow has that \`name:\`. Rename it to match, or the sweep never runs after that workflow.`
    }
    case "pathsFilterNegation": {
      return `${v.file}:${v.line}: paths-filter pattern "${v.pattern}" under \`predicate-quantifier: some\` (the default) matches every file it does not name, so it turns its filter on for almost any change (CD1). Write the files to include positively, e.g. \`crates/**/!(*.md)\` for "crates/ except Markdown".`
    }
    case "pathsFilterUnreadable": {
      return `${v.file}:${v.line}: dorny/paths-filter step is written in a form this check cannot read. Write it as a block mapping with \`filters: |\` in its \`with:\` map (CD1).`
    }
    case "dependentsFilter": {
      return `${v.file}:${v.line}: this filter builds what depends on the folder's packages, not what they depend on (EXB1). Put the dots after it: \`{./folder}^...\`.`
    }
    case "inlineInstall": {
      return `${v.file}:${v.line}: installs inline. Use \`./.github/actions/node-ci-setup\` (with \`build: none\` if the job builds its own), or put a \`# Why not node-ci-setup: <reason>\` line directly above the step.`
    }
    case "buildRecord": {
      return `${v.file}:${v.line}: docker/build-push-action uploads a build-record artifact (90-day default) unless its step sets \`env: DOCKER_BUILD_RECORD_UPLOAD: false\`.`
    }
    case "prCommitHooks": {
      return `${v.file}:${v.line}: create-pull-request commits with the husky hooks on, which fail outside \`nix develop\` ("pnpm: not found") once a pnpm call has installed them. Set \`env: HUSKY: "0"\` on the step (WR1).`
    }
    case "changesetsPairing": {
      if (v.cliMajor === null) {
        return `${v.file}:${v.line}: uses changesets/action@${v.ref}, but the root package.json's \`@changesets/cli\` is not a plain version range this check can read, so the pairing can't be checked (CS1).`
      }
      if (v.expected === null) {
        return `${v.file}:${v.line}: uses changesets/action@${v.ref}, but no changesets/action major is known to pair with Changesets CLI v${v.cliMajor}. Check the action's release notes, then add the pair to CHANGESETS_ACTION_MAJOR in packages/eslint/src/workflow-guards.ts (CS1).`
      }
      return `${v.file}:${v.line}: uses changesets/action@${v.ref}, but the repo is on Changesets CLI v${v.cliMajor}, which pairs with changesets/action v${v.expected}. Pin a \`v${v.expected}.x.y\` release's commit, with that version in a trailing \`# v${v.expected}.x.y\` comment, in a block-style step, or move the CLI and the action together (CS1).`
    }
    default: {
      return assertNever(v)
    }
  }
}
