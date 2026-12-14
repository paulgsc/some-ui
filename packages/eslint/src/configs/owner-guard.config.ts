import type { Preset } from "@eslint/define-config.js"

const ownerGuardConfig: Preset = [
  {
    files: ["**/*.{ts,tsx,jsx}"],
    excludeFiles: ["**/*.test.*", "**/__tests__/**"],
    rules: {
      "owner-guard/no-mount-snapshot": "error",
    },
  },
]

export default ownerGuardConfig
