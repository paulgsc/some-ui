import type { Preset } from "@eslint/define-config.js"

const catchGuardConfig: Preset = [
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx,mts,cts,jsx}"],
    excludeFiles: [
      "**/*.test.*",
      "**/*.spec.*",
      "**/__tests__/**",
      "**/tests/**",
      "**/e2e/**",
    ],
    rules: {
      "catch-guard/require-ignored-reason": "error",
    },
  },
]

export default catchGuardConfig
