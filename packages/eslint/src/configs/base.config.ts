import type { Preset } from "@eslint/define-config.js"

/**
 * Exported so a config spread after this one - and that also sets
 * `no-restricted-imports` for the same files (theme-protocol.config.ts does,
 * for its app-theme-provider ban) - can restate this pattern instead of
 * silently dropping it. A later block replaces this rule's value wholesale;
 * there is no way to keep both without merging the pattern lists by hand.
 */
export const parentRelativeImportPattern = {
  // Every depth. ESLint matched `group` as gitignore does, where `../*`
  // also caught `../../x`; Oxlint matches globs, so the depth is spelled.
  group: ["../**"],
  message:
    "Parent-relative imports ('../') are not allowed - use this workspace's path alias (e.g. \"@your-alias/...\") instead. Same-directory relative imports ('./...') are still fine.",
}

const baseConfig: Preset = [
  {
    rules: {
      "no-implicit-coercion": ["error", { boolean: false }],
      "no-lonely-if": "error",
      "logical-assignment-operators": "error",
      "no-else-return": "error",
      "no-console": "error",
      // Unicorn's reading, which spares a `#!` script, an exit handler and a
      // worker_threads file (C2198).
      "unicorn/no-process-exit": "error",
      "no-fallthrough": [
        "error",
        { commentPattern: ".*intentional fallthrough.*" },
      ],
      "no-unreachable-loop": "error",
      "no-useless-call": "error",
      "no-useless-computed-key": "error",
      "no-useless-concat": "error",
      "no-var": "error",
      "one-var": ["error", "never"],
      // Enforce explicit radix in parseInt — aligns with ESLint v10's deprecation
      // of the "always"/"as-needed" options; "always" is now the only behavior
      radix: "error",
      // Prefer template literals over string concatenation
      "prefer-template": "error",
      // Disallow loose equality
      eqeqeq: ["error", "always", { null: "ignore" }],
      // Enforce arrow callbacks where possible
      "prefer-arrow-callback": "error",

      // ── Import locality ──────────────────────────────────────────────────
      // `../` encodes filesystem traversal from the importer, not the
      // identity of the imported module - it breaks the moment the importer
      // moves, and multi-level paths require the reader to do path
      // arithmetic to know what's being imported. `./sibling` (same
      // directory) stays fine: it's genuinely local and doesn't traverse
      // anything. Crossing a directory boundary should go through the
      // workspace's own path alias instead.
      //
      // "../**" is a glob, not a regex: it catches "../x" and "../../x"
      // alike without needing one entry per depth.
      "no-restricted-imports": [
        "error",
        {
          patterns: [parentRelativeImportPattern],
        },
      ],
    },
  },
]

export default baseConfig
