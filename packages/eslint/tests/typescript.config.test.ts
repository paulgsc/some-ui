/**
 * Config wiring tests for typescript.config.ts, via calculateConfig: every
 * rule resolves to the right severity for a file, as Oxlint folds its
 * overrides. Paths are absolute stubs under tests/lint-fixtures/.
 */

import { spawnSync } from "node:child_process"
import path from "node:path"
import typescriptConfig from "@eslint/configs/typescript.config.js"
import { describe, expect, it } from "vitest"

import {
  calculateConfig,
  expectError,
  expectOff,
  LINT_FIXTURES,
  PACKAGE_ROOT,
} from "./helpers/oxlint.js"

const TS = path.join(LINT_FIXTURES, "src/service.ts")
const JS = path.join(LINT_FIXTURES, "src/util.js")
const ROLL = path.join(LINT_FIXTURES, "src/rollup.config.ts")

// ── TS file: all declared error rules ─────────────────────────────────────

describe("typescript.config — error rules wired for .ts files", () => {
  const rulesPromise = calculateConfig(typescriptConfig, TS)

  const EXPECTED_ERRORS = [
    "no-unused-vars",
    "no-unused-expressions",
    "typescript/consistent-type-imports",
    "typescript/consistent-type-definitions",
    "typescript/consistent-type-assertions",
    "typescript/explicit-function-return-type",
    "typescript/no-explicit-any",
    "typescript/prefer-literal-enum-member",
    "restricted/syntax",
    "typescript/array-type",
    "typescript/no-unnecessary-type-constraint",
    "no-useless-constructor",
  ] as const

  it.each(EXPECTED_ERRORS)('"%s" resolves to error', async (rule) => {
    expectError(await rulesPromise, rule, ".ts file")
  })
})

// ── TS file: intentionally-off rules ──────────────────────────────────────
//
// The core rules tsc owns on TypeScript. (ESLint's list held core
// `no-unused-vars`, off beside typescript-eslint's; Oxlint has one rule that
// reads TypeScript, so it is on, above.)

describe("typescript.config — intentionally-off rules for .ts files", () => {
  const rulesPromise = calculateConfig(typescriptConfig, TS)

  const INTENTIONALLY_OFF = ["no-undef", "no-redeclare"] as const

  it.each(INTENTIONALLY_OFF)('"%s" is intentionally off', async (rule) => {
    expectOff(await rulesPromise, rule, ".ts file (intentionally disabled)")
  })
})

// ── No type information ───────────────────────────────────────────────────
//
// The rules that need types are typed.config.ts's alone (C2160): this config
// turns on none of the rules Oxlint lists as type-aware, for any file.

describe("typescript.config — needs no type information", () => {
  const VITE = path.join(LINT_FIXTURES, "src/vite.config.ts")
  const listed: ReadonlyArray<{
    scope: string
    value: string
    type_aware: boolean
  }> = JSON.parse(
    spawnSync(
      path.resolve(PACKAGE_ROOT, "../../node_modules/.bin/oxlint"),
      ["--rules", "-f", "json"],
      { encoding: "utf8" }
    ).stdout
  )
  const typeAware = new Set(
    listed
      .filter((rule) => rule.type_aware)
      .map((rule) => `${rule.scope}/${rule.value}`)
  )

  it.each([TS, JS, ROLL, VITE])("%s", async (file) => {
    expect(typeAware.size).toBeGreaterThan(0)
    const rules = await calculateConfig(typescriptConfig, file)
    const on = Object.keys(rules).filter(
      (rule) => typeAware.has(rule) && rules[rule] !== "off"
    )
    expect(on).toEqual([])
  })
})

// ── Rollup override ────────────────────────────────────────────────────────

describe("typescript.config — rollup override", () => {
  const rulesPromise = calculateConfig(typescriptConfig, ROLL)

  it("explicit-function-return-type is off for rollup configs", async () => {
    expectOff(
      await rulesPromise,
      "typescript/explicit-function-return-type",
      "rollup.config.ts"
    )
  })

  it("other rules still apply to rollup configs", async () => {
    expectError(
      await rulesPromise,
      "typescript/no-explicit-any",
      "rollup.config.ts"
    )
  })
})

// ── Replacement integrity ──────────────────────────────────────────────────

describe("typescript.config — no-unused-vars replacement integrity", () => {
  it("one rule, on, with the TypeScript block's options", async () => {
    const rules = await calculateConfig(typescriptConfig, TS)
    expectError(rules, "no-unused-vars", ".ts file")
    const entry = rules["no-unused-vars"]
    expect(Array.isArray(entry) ? entry[1] : undefined).toMatchObject({
      caughtErrors: "all",
    })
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
    const id = rule === "no-unused-vars" ? rule : `typescript/${rule}`
    const entry = (await rulesPromise)[id]
    const opts = Array.isArray(entry) ? entry[1] : undefined
    expect(opts).toMatchObject(options)
  })
})
