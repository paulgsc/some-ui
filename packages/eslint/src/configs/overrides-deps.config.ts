import type { Preset } from "@eslint/define-config.js"

const overridesDepsConfig: Preset = [
  {
    files: [
      "**/*.config.*",
      "**/oxlint.config.*",
      "**/vitest.setup.*",

      "**/*.test.*",
      "**/*.spec.*",

      "**/__tests__/**",
      "**/tests/**",
    ],

    rules: {
      "deps/no-extraneous-dependencies": "off",
    },
  },
]

export default overridesDepsConfig
