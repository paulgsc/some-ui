import { requireIgnoredReason } from "@eslint/rules/index.js"

/**
 * FT2 (docs/monorepo-boundaries.md); see `require-ignored-reason.ts`. In
 * every preset, off in tests, whose catches are the test's own mechanics.
 */
const catchGuardPlugin = {
  meta: { name: "catch-guard" },
  rules: {
    "require-ignored-reason": requireIgnoredReason,
  },
}

export default catchGuardPlugin
