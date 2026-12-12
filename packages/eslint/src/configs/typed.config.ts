import type { Preset } from "@eslint/define-config.js"

/**
 * The rules that need type information, which Oxlint's type-aware mode
 * (tsgolint) runs (C2160). Phase 2 kept them in a root `.oxlintrc.json` run
 * beside ESLint; with ESLint gone (C2190) they are one more block of the kit, and
 * every workspace's one `oxlint --type-aware` runs them with the rest.
 *
 * Vite and Vitest configs sit outside most packages' tsconfig and pull in
 * peer versions their package doesn't type-check against, so they are left
 * out of these rules, as they were.
 */
const TOOL_CONFIGS = [
  "**/vitest.config.{ts,js}",
  "**/vitest.config.*.{ts,js}",
  "**/vite.config.{ts,js}",
  "**/vite.config.*.{ts,js}",
]

const typedConfig: Preset = [
  {
    files: ["**/*.{ts,tsx,cts,mts}"],
    excludeFiles: TOOL_CONFIGS,
    rules: {
      "typescript/no-unsafe-return": "error",
      "typescript/no-unsafe-argument": "error",
      "typescript/no-unnecessary-condition": [
        "error",
        { allowConstantLoopConditions: true },
      ],
      "typescript/no-floating-promises": ["error", { ignoreVoid: true }],
      "typescript/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
      "typescript/await-thenable": "error",
      "typescript/require-await": "error",
      "typescript/no-deprecated": "error",
      "typescript/no-mixed-enums": "error",
      "typescript/prefer-string-starts-ends-with": [
        "error",
        { allowSingleElementEquality: "always" },
      ],
      "typescript/restrict-template-expressions": [
        "error",
        {
          allowNumber: true,
          allowBoolean: false,
          allowAny: false,
          allowNullish: false,
          allowRegExp: true,
        },
      ],
      "typescript/prefer-nullish-coalescing": [
        "error",
        { ignoreConditionalTests: true, ignorePrimitives: true },
      ],
      // Off while Oxlint's port is nursery (C2162): it also reports
      // `typeof window !== "undefined" && window.x`, whose suggested
      // `window?.x` throws where `window` is undeclared, and
      // `x !== null && x.k === v`, whose `x?.k === v` means the same only
      // while `v` can't be undefined. typescript-eslint's reports neither.
      "typescript/prefer-optional-chain": "off",
      "typescript/no-unnecessary-type-arguments": "error",
      "typescript/no-unnecessary-type-assertion": "error",
      "typescript/no-unnecessary-type-parameters": "error",
      "typescript/no-confusing-void-expression": [
        "error",
        { ignoreArrowShorthand: true },
      ],
    },
  },
  // Rollup configs, tools and scripts may call deprecated APIs.
  {
    files: [
      "**/*rollup*.ts",
      "**/tools/**/*.{ts,tsx,cts,mts}",
      "**/scripts/**/*.{ts,tsx,cts,mts}",
    ],
    excludeFiles: TOOL_CONFIGS,
    rules: {
      "typescript/no-deprecated": "off",
    },
  },
  // Tests exercise deprecated paths and fire-and-forget `expect`s.
  {
    files: [
      "**/tests/**/*.{ts,tsx,cts,mts}",
      "**/*.test.{ts,tsx}",
      "**/*.spec.{ts,tsx}",
    ],
    excludeFiles: TOOL_CONFIGS,
    rules: {
      "typescript/no-deprecated": "off",
      "typescript/no-floating-promises": "off",
    },
  },
]

/**
 * www's intent boundary: a `switch` over a union missing a case fails even
 * with a `default`, which `switch-lint/require-fail-fast-default` makes fail
 * fast rather than absorb. apps/www's own config spreads it.
 */
export const exhaustiveSwitchConfig: Preset = [
  {
    files: ["**/*.{ts,tsx}"],
    excludeFiles: TOOL_CONFIGS,
    rules: {
      "typescript/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: false },
      ],
    },
  },
]

export default typedConfig
