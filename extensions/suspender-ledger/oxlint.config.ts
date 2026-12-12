import { defineConfig, extensionsRecommended } from "@some-ui/eslint-kit"

export default defineConfig([
  ...extensionsRecommended,
  {
    files: ["scripts/**/*.{js,mjs}"],
    rules: {
      "no-console": "off",
      "unicorn/no-process-exit": "off",
    },
  },
])
