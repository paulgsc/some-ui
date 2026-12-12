import type { Preset } from "@eslint/define-config.js"

const queryGuardConfig: Preset = [
  {
    files: ["**/*.{ts,tsx,jsx}"],
    rules: {
      "query-guard/no-loading-elided-default": "warn",
    },
  },
]

export default queryGuardConfig
