/**
 * Config wiring tests for typescript.config.ts, via calculateConfigForFile:
 * every rule resolves to the right severity in the merged flat config. Paths
 * are absolute stubs under tests/lint-fixtures/.
 */

import path from "node:path"
import typescriptConfig from "@eslint/configs/typescript.config.js"
import { describe, expect, it } from "vitest"

import {
  calculateConfig,
  calculateParserOptions,
  expectError,
  expectOff,
  LINT_FIXTURES,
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

// ── No TypeScript program ─────────────────────────────────────────────────

describe("typescript.config — ESLint builds no TypeScript program", () => {
  const VITE = path.join(LINT_FIXTURES, "src/vite.config.ts")

  it.each([TS, JS, ROLL, VITE])("%s", async (file) => {
    const parserOptions = await calculateParserOptions(typescriptConfig, file)
    expect(parserOptions.projectService).toBeUndefined()
    expect(parserOptions.project).toBeUndefined()
  })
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
