import type { Preset } from "@eslint/define-config.js"

const logGuardConfig: Preset = [
  {
    files: ["**/*.{js,mjs,ts,tsx}"],
    excludeFiles: ["**/*.test.*", "**/__tests__/**"],
    rules: {
      "log-guard/console-reports-message-only": [
        "error",
        { reporter: "report" },
      ],
    },
  },
]

export default logGuardConfig

export const failureLogConfig: Preset = [
  {
    files: ["src/**/*.{js,mjs,ts,tsx,jsx}"],
    excludeFiles: ["**/*.test.*", "**/*.spec.*", "**/__tests__/**"],
    rules: {
      "log-guard/console-reports-message-only": [
        "error",
        {
          reporter: "reportFailure",
          why: "a release build strips `console`, and the phone's console reaches nothing (docs/monorepo-boundaries.md, FT1)",
        },
      ],
    },
  },
]
