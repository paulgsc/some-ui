import type { Preset } from "@eslint/define-config.js"

const intentGuardConfig: Preset = [
  {
    files: ["**/*.{ts,tsx,jsx}"],
    rules: {
      "intent-guard/no-unbounded-intent": "error",
    },
  },
]

export default intentGuardConfig
