/**
 * Config wiring tests for typescript.config.ts, via calculateConfigForFile:
 * every rule resolves to the right severity in the merged flat config. Paths
 * are absolute stubs under tests/lint-fixtures/.
 */

import path from "node:path"
import typescriptConfig from "@eslint/configs/typescript.config.js"
import { ESLint } from "eslint"
import tseslint from "typescript-eslint"
import { describe, expect, it } from "vitest"

import {
  calculateConfig,
  expectError,
  expectOff,
  LINT_FIXTURES,
  PACKAGE_ROOT,
} from "./helpers/eslint-resolver.js"

const TS = path.join(LINT_FIXTURES, "src/service.ts")
const JS = path.join(LINT_FIXTURES, "src/util.js")
const ROLL = path.join(LINT_FIXTURES, "src/rollup.config.ts")

// ── TS file: all declared error rules ─────────────────────────────────────

describe("typescript.config — error rules wired for .ts files", () => {
  const rulesPromise = calculateConfig(typescriptConfig, TS)

  const EXPECTED_ERRORS = [
    "@typescript-eslint/no-unused-vars",
    "@typescript-eslint/no-unused-expressions",
    "@typescript-eslint/consistent-type-imports",
    "@typescript-eslint/consistent-type-definitions",
    "@typescript-eslint/consistent-type-assertions",
    "@typescript-eslint/explicit-function-return-type",
    "@typescript-eslint/no-explicit-any",
    "@typescript-eslint/prefer-literal-enum-member",
    "no-restricted-syntax",
    "@typescript-eslint/array-type",
    "@typescript-eslint/no-unnecessary-type-constraint",
    "@typescript-eslint/no-useless-constructor",
  ] as const

  it.each(EXPECTED_ERRORS)('"%s" resolves to error', async (rule) => {
    expectError(await rulesPromise, rule, ".ts file")
  })
})

// ── TS file: intentionally-off rules ──────────────────────────────────────

describe("typescript.config — intentionally-off rules for .ts files", () => {
  const rulesPromise = calculateConfig(typescriptConfig, TS)

  const INTENTIONALLY_OFF = ["no-unused-vars"] as const

  it.each(INTENTIONALLY_OFF)('"%s" is intentionally off', async (rule) => {
    expectOff(await rulesPromise, rule, ".ts file (intentionally disabled)")
  })
})

// ── No rule needs type information ────────────────────────────────────────
// Those run under Oxlint (oxlint-typed.lint.test.ts, C2160), so ESLint builds
// no TypeScript program and nothing in lint ties us to a TypeScript version.

/** The part of a resolved config these tests read. */
type Resolved = {
  readonly rules?: Readonly<Record<string, unknown>>
  readonly languageOptions?: {
    readonly parserOptions?: Readonly<Record<string, unknown>>
  }
}

/** typescript-eslint's rules, by name, as far as their meta says. */
type RuleMeta = {
  readonly meta?: {
    readonly docs?: { readonly requiresTypeChecking?: boolean }
  }
}
const TS_RULES: Readonly<Record<string, RuleMeta>> = Object(
  Reflect.get(tseslint.plugin, "rules")
)

function needsTypes(rule: string, entry: unknown): boolean {
  const severity: unknown = Array.isArray(entry) ? entry.at(0) : entry
  if (severity === 0 || severity === "off") return false
  if (!rule.startsWith("@typescript-eslint/")) return false
  const name = rule.slice("@typescript-eslint/".length)
  return TS_RULES[name]?.meta?.docs?.requiresTypeChecking === true
}

describe("typescript.config — ESLint needs no type information", () => {
  const VITE = path.join(LINT_FIXTURES, "src/vite.config.ts")

  it.each([TS, JS, ROLL, VITE])(
    "%s: no typed rule, no program",
    async (file) => {
      const eslint = new ESLint({
        cwd: PACKAGE_ROOT,
        overrideConfigFile: true,
        overrideConfig: typescriptConfig,
      })
      const config: Resolved | undefined =
        await eslint.calculateConfigForFile(file)
      const typed = Object.entries(config?.rules ?? {})
        .filter(([rule, entry]) => needsTypes(rule, entry))
        .map(([rule]) => rule)
      expect(typed).toEqual([])
      const parserOptions = config?.languageOptions?.parserOptions ?? {}
      expect(parserOptions.projectService).toBeUndefined()
      expect(parserOptions.project).toBeUndefined()
    }
  )
})

// ── Rollup override ────────────────────────────────────────────────────────

describe("typescript.config — rollup override", () => {
  const rulesPromise = calculateConfig(typescriptConfig, ROLL)

  it("explicit-function-return-type is off for rollup configs", async () => {
    expectOff(
      await rulesPromise,
      "@typescript-eslint/explicit-function-return-type",
      "rollup.config.ts"
    )
  })

  it("other rules still apply to rollup configs", async () => {
    expectError(
      await rulesPromise,
      "@typescript-eslint/no-explicit-any",
      "rollup.config.ts"
    )
  })
})

// ── Replacement integrity ──────────────────────────────────────────────────

describe("typescript.config — no-unused-vars replacement integrity", () => {
  it("core off, TS version error", async () => {
    const rules = await calculateConfig(typescriptConfig, TS)
    expectOff(rules, "no-unused-vars", ".ts file")
    expectError(rules, "@typescript-eslint/no-unused-vars", ".ts file")
  })
})

// ── Critical options survive the merge ────────────────────────────────────

describe("typescript.config — critical rule options preserved", () => {
  const rulesPromise = calculateConfig(typescriptConfig, TS)

  it.each<readonly [string, Record<string, unknown>]>([
    ["no-unused-vars", { varsIgnorePattern: "^_", argsIgnorePattern: "^_" }],
    [
      "consistent-type-imports",
      { prefer: "type-imports", disallowTypeAnnotations: true },
    ],
    // Every type assertion is forbidden.
    ["consistent-type-assertions", { assertionStyle: "never" }],
  ])("%s keeps its options", async (rule, options) => {
    const entry = (await rulesPromise)[`@typescript-eslint/${rule}`]
    const opts = Array.isArray(entry) ? entry[1] : undefined
    expect(opts).toMatchObject(options)
  })
})
