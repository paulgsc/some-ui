import type { Preset } from "@eslint/define-config.js"

const keptRecordConfig: Preset = [
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx,cts,mts}"],
    excludeFiles: [
      "**/*.test.*",
      "**/__tests__/**",
      "**/tests/**",
      "**/*.stories.*",
    ],
    rules: {
      "kept-record/no-raw-storage": [
        "error",
        {
          remedy:
            "Use localStorageOrNull or sessionStorageOrNull from @some-ui/core-utils, and openKept/writeKept to read and write a kept record.",
        },
      ],
      "kept-record/no-raw-write": "error",
    },
  },
]

export default keptRecordConfig
