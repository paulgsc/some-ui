import type { Preset } from "@eslint/define-config.js"

/**
 * Opt-in config — NOT included in maishatuRecommended/extensionsRecommended.
 * Spread it into a workspace's own oxlint.config.ts once you're ready:
 *
 *   import { switchLintConfig } from "@some-ui/eslint-kit"
 *   export default defineConfig(maishatuRecommended, switchLintConfig)
 *
 * require-case-braces is a pure syntax transform and autofixable, so it's
 * safe to turn on and `--fix` immediately.
 *
 * require-fail-fast-default has no autofix — it would have to invent a
 * project-specific "assert never" helper — so expect to fix existing switch
 * defaults by hand before enabling it at "error". Configure `helperNames` to
 * match whatever helper your workspace actually exports, e.g.:
 *
 *   "switch-lint/require-fail-fast-default": [
 *     "error",
 *     { helperNames: ["assertNever"] },
 *   ]
 */
const switchLintConfig: Preset = [
  {
    files: ["**/*.{ts,tsx,cts,mts}"],
    rules: {
      "switch-lint/require-case-braces": "error",
      "switch-lint/require-fail-fast-default": "error",
    },
  },
]

export default switchLintConfig
