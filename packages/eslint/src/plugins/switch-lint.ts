import {
  requireCaseBraces,
  requireFailFastDefault,
} from "@eslint/rules/index.js"

/**
 * Plugin housing switch-statement idiom rules: mandatory per-case block
 * scoping, and exhaustive-with-fail-fast `default` arms.
 */
const switchLintPlugin = {
  meta: { name: "switch-lint" },
  rules: {
    "require-case-braces": requireCaseBraces,
    "require-fail-fast-default": requireFailFastDefault,
  },
}

export default switchLintPlugin
