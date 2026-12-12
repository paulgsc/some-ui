import type { Preset } from "@eslint/define-config.js"

const overridesToolsConfig: Preset = [
  {
    files: [
      "**/tools/**/*.{ts,tsx,cts,mts}",
      "**/scripts/**/*.{ts,tsx,cts,mts}",
      "repo-tools/**/*.{ts,tsx,cts,mts}",
    ],
    rules: {
      "no-console": "off",
      // Tools & scripts may use any
      "typescript/no-explicit-any": "warn",
    },
  },
]

export default overridesToolsConfig
