/**
 * calculateConfig folds a config's overrides in JS, as Oxlint does; the
 * config-wiring tests rely on that fold. These cases hold it to the real
 * oxlint over the shapes the kit's configs use: a later block replacing an
 * earlier one, `excludeFiles`, nested globs and a block with no `files`.
 */

import type { Preset } from "@eslint/define-config.js"
import { severityOf } from "@eslint/define-config.js"
import { describe, expect, it } from "vitest"

import { calculateConfig, lintSnippet } from "./helpers/oxlint.js"

const PRESET: Preset = [
  { rules: { "no-debugger": "error" } },
  { files: ["**/*.ts"], rules: { "no-console": "error" } },
  {
    files: ["src/**"],
    excludeFiles: ["src/keep/**", "**/*.test.ts"],
    rules: { "no-console": "off" },
  },
  { files: ["src/late.ts"], rules: { "no-console": "warn" } },
  { files: ["**/*.test.ts"], rules: { "no-debugger": "off" } },
]

const CODE = "console.log(1)\ndebugger\n"
const RULES = ["no-console", "no-debugger"] as const

describe("calculateConfig agrees with oxlint", () => {
  it.each([
    "src/a.ts",
    "src/keep/b.ts",
    "src/late.ts",
    "lib/c.ts",
    "src/d.test.ts",
    "lib/e.js",
  ])("%s", async (file) => {
    const folded = await calculateConfig(PRESET, file)
    const messages = await lintSnippet(PRESET, CODE, file)
    for (const rule of RULES) {
      const reported = messages.find((m) => m.ruleId === rule)?.severity ?? 0
      expect(reported, rule).toBe(severityOf(folded[rule]))
    }
  })
})
