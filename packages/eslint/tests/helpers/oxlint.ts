/**
 * Runs the real `oxlint` over a config the kit's `defineConfig` builds, so
 * every lint test sees rules, options, globs and JS plugins as Oxlint reads
 * them (C2190).
 *
 *   lintSnippet(preset, code, filePath)
 *     Writes the config and the snippet into a scratch directory under this
 *     package (`node_modules/.lint-snippets/`, which git ignores), so a rule
 *     that reads the nearest package.json or tsconfig finds this package's,
 *     as ESLint's `lintText` did. `filePath` is relative to the config:
 *     "src/foo.ts".
 *
 *   calculateConfig(preset, filePath)
 *     The rules Oxlint applies to `filePath`, resolved as Oxlint resolves
 *     its overrides: in order, each applying when one of its `files` globs
 *     matches and none of its `excludeFiles` does, a later one replacing an
 *     earlier rule's value. Oxlint prints no per-file config, so this is
 *     that fold, over the config `defineConfig` returns.
 */

import { spawnSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig } from "@eslint/define-config.js"
import type { Preset, Rules } from "@eslint/define-config.js"
import picomatch from "picomatch"

// packages/eslint/, three hops up.
export const PACKAGE_ROOT = path.resolve(
  fileURLToPath(import.meta.url),
  "../../.."
)

// On-disk stubs, outside any ignored path.
export const LINT_FIXTURES = path.join(PACKAGE_ROOT, "tests/lint-fixtures")

const OXLINT = path.resolve(PACKAGE_ROOT, "../../node_modules/.bin/oxlint")
const SCRATCH = path.join(PACKAGE_ROOT, "node_modules/.lint-snippets")

export type RuleEntry = Rules[string]
export type EffectiveRules = Record<string, RuleEntry>
export type LintMessage = {
  ruleId: string
  message: string
  line: number
  column: number
  severity: 1 | 2
  /** A parse error, which names no rule. */
  fatal: boolean
}
type Severity = 0 | 1 | 2

type OxlintDiagnostic = {
  message: string
  code?: string
  severity: string
  labels?: ReadonlyArray<{ span: { line: number; column: number } }>
}

/**
 * `eslint(no-console)` → `no-console`; `one-owner(x)` → `one-owner/x`. Oxlint
 * reports the hooks rules as `react-hooks(…)` while its config and rule list
 * name them `react/…`, the name the configs use.
 */
function ruleIdOf(code: string | undefined): string {
  const match = /^([^()]+)\((.+)\)$/.exec(code ?? "")
  if (!match) return code ?? ""
  const [, scope = "", rule = ""] = match
  if (scope === "eslint") return rule
  return `${scope === "react-hooks" ? "react" : scope}/${rule}`
}

function relativeSafe(filePath: string): string {
  if (path.isAbsolute(filePath) || filePath.startsWith("..")) {
    throw new Error(
      `A snippet's path is relative to its config, like "src/foo.ts".\n  Got: ${filePath}`
    )
  }
  return filePath
}

/**
 * The config a test's preset becomes, without the base ignores: a snippet
 * is linted where its test puts it (`fixtures/…` included), as ESLint's
 * `lintText` linted a config with no global ignores.
 */
function snippetConfig(preset: Preset): string {
  return JSON.stringify({ ...defineConfig(preset), ignorePatterns: [] })
}

/** Oxlint's JSON report as ESLint-shaped messages. */
function parse(stdout: string, stderr: string): Array<LintMessage> {
  if (stdout.trim() === "") {
    throw new Error(`oxlint printed nothing:\n${stderr}`)
  }
  const parsed: { diagnostics: ReadonlyArray<OxlintDiagnostic> } =
    JSON.parse(stdout)
  return parsed.diagnostics.map((d): LintMessage => {
    const span = d.labels?.[0]?.span
    return {
      ruleId: ruleIdOf(d.code),
      message: d.message,
      line: span?.line ?? 0,
      column: span?.column ?? 0,
      severity: d.severity === "error" ? 2 : 1,
      fatal: d.code === undefined,
    }
  })
}

/** Runs `oxlint` over `code` at `filePath`, optionally with `--fix`. */
function run(
  preset: Preset,
  code: string,
  filePath: string,
  fix: boolean
): { messages: Array<LintMessage>; output: string } {
  mkdirSync(SCRATCH, { recursive: true })
  const dir = mkdtempSync(path.join(SCRATCH, "run-"))
  try {
    writeFileSync(path.join(dir, ".oxlintrc.json"), snippetConfig(preset))
    const file = path.join(dir, relativeSafe(filePath))
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, code)
    const result = spawnSync(
      OXLINT,
      [
        "-c",
        ".oxlintrc.json",
        "-f",
        "json",
        ...(fix ? ["--fix"] : []),
        filePath,
      ],
      { cwd: dir, encoding: "utf8" }
    )
    const messages = parse(result.stdout, result.stderr)
    return { messages, output: readFileSync(file, "utf8") }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Lints a real file in place (relative to PACKAGE_ROOT), for a rule that
 * reads the files beside it, such as `import/no-cycle`. The config is
 * written beside the file for the run, so its globs match from there.
 */
export function lintFile(
  preset: Preset,
  filePath: string
): Promise<Array<LintMessage>> {
  const abs = path.resolve(PACKAGE_ROOT, relativeSafe(filePath))
  const dir = path.dirname(abs)
  const config = path.join(
    dir,
    `.oxlintrc.test-${String(process.pid)}-${String(Date.now())}.json`
  )
  writeFileSync(config, snippetConfig(preset))
  try {
    const result = spawnSync(
      OXLINT,
      ["-c", path.basename(config), "-f", "json", path.basename(abs)],
      { cwd: dir, encoding: "utf8" }
    )
    return Promise.resolve(parse(result.stdout, result.stderr))
  } finally {
    rmSync(config, { force: true })
  }
}

export function lintSnippet(
  preset: Preset,
  code: string,
  filePath: string
): Promise<Array<LintMessage>> {
  return Promise.resolve(run(preset, code, filePath, false).messages)
}

/** As lintSnippet, with `--fix`: the messages left, and the fixed source. */
export function lintSnippetFixed(
  preset: Preset,
  code: string,
  filePath: string
): Promise<{ messages: Array<LintMessage>; output: string }> {
  return Promise.resolve(run(preset, code, filePath, true))
}

// ── calculateConfig ───────────────────────────────────────────────────────────

const matches = (rel: string, globs: ReadonlyArray<string>): boolean =>
  globs.some((glob) => picomatch.isMatch(rel, glob, { dot: true }))

/**
 * The rules Oxlint applies to `filePath` (absolute, under PACKAGE_ROOT, or
 * relative to it), or none when the config ignores it.
 */
export function calculateConfig(
  preset: Preset,
  filePath: string
): Promise<EffectiveRules> {
  const abs = path.resolve(PACKAGE_ROOT, filePath)
  const rel = path.relative(PACKAGE_ROOT, abs)
  if (rel.startsWith("..")) {
    throw new Error(`${filePath} is outside ${PACKAGE_ROOT}`)
  }
  const config = defineConfig(preset)
  if (matches(rel, config.ignorePatterns ?? [])) {
    throw new Error(`${rel} is ignored by the config: pick another fixture`)
  }
  const rules: EffectiveRules = {}
  for (const override of config.overrides ?? []) {
    if (!matches(rel, override.files)) continue
    if (matches(rel, override.excludeFiles ?? [])) continue
    Object.assign(rules, override.rules)
  }
  return Promise.resolve(rules)
}

// ── Severity normalisation ────────────────────────────────────────────────────

function severityOf(entry: RuleEntry | undefined): Severity {
  if (entry === undefined) return 0
  const level = Array.isArray(entry) ? entry[0] : entry
  if (level === "off" || level === "allow" || level === 0) return 0
  if (level === "warn" || level === 1) return 1
  if (level === "error" || level === "deny" || level === 2) return 2
  return 0
}

// ── Assertion helpers ─────────────────────────────────────────────────────────

export function expectError(
  rules: EffectiveRules,
  ruleName: string,
  context: string
): void {
  const sev = severityOf(rules[ruleName])
  if (sev !== 2) {
    throw new Error(
      `[expectError] "${ruleName}" expected severity 2 (error) for ${context}.\n` +
        `  Got: ${rules[ruleName] === undefined ? "not present — typo or missing config assembly" : `severity ${String(sev)} — ${JSON.stringify(rules[ruleName])}`}`
    )
  }
}

export function expectWarn(
  rules: EffectiveRules,
  ruleName: string,
  context: string
): void {
  const sev = severityOf(rules[ruleName])
  if (sev !== 1) {
    throw new Error(
      `[expectWarn] "${ruleName}" expected severity 1 (warn) for ${context}.\n` +
        `  Got: severity ${String(sev)} — ${JSON.stringify(rules[ruleName] ?? "not present")}`
    )
  }
}

export function expectOff(
  rules: EffectiveRules,
  ruleName: string,
  context: string
): void {
  const sev = severityOf(rules[ruleName])
  if (sev !== 0) {
    throw new Error(
      `[expectOff] "${ruleName}" expected severity 0 (off) for ${context}.\n` +
        `  Got: severity ${String(sev)} — ${JSON.stringify(rules[ruleName])}`
    )
  }
}

export function expectMessageForRule(
  messages: Array<LintMessage>,
  ruleId: string,
  context: string
): void {
  const found = messages.some((m) => m.ruleId === ruleId)
  if (!found) {
    const present = messages.map((m) => m.ruleId).join(", ") || "(none)"
    throw new Error(
      `[expectMessageForRule] Rule "${ruleId}" produced no message for ${context}.\n` +
        `  Rules that fired: ${present}`
    )
  }
}

export function expectNoMessageForRule(
  messages: Array<LintMessage>,
  ruleId: string,
  context: string
): void {
  const offending = messages.filter((m) => m.ruleId === ruleId)
  if (offending.length > 0) {
    throw new Error(
      `[expectNoMessageForRule] Rule "${ruleId}" should not fire for ${context}, ` +
        `but produced ${String(offending.length)} message(s):\n${offending
          .map((m) => `  line ${String(m.line)}: ${m.message}`)
          .join("\n")}`
    )
  }
}

/** `[title, code, ruleId, fires]`: one snippet and whether `ruleId` fires on it. */
export type SnippetCase = readonly [string, string, string, boolean]

/** Lints `code` and asserts `ruleId` fires on it (or does not); `context` labels a failure. */
export async function expectSnippet(
  preset: Preset,
  code: string,
  filePath: string,
  ruleId: string,
  fires: boolean,
  context: string
): Promise<void> {
  const messages = await lintSnippet(preset, code, filePath)
  if (fires) expectMessageForRule(messages, ruleId, context)
  else expectNoMessageForRule(messages, ruleId, context)
}
