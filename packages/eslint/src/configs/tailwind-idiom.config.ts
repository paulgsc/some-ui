import type { Preset } from "@eslint/define-config.js"

const tailwindIdiomConfig: Preset = [
  {
    files: ["**/*.{ts,tsx,jsx}"],
    rules: {
      "tailwind-idiom/no-interpolated-classname": "error",
    },
  },
]

export default tailwindIdiomConfig
