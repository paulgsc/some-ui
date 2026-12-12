import { defineConfig } from "eslint/config"

export default defineConfig({
  files: [
    "**/tools/**/*.{ts,tsx,cts,mts}",
    "**/scripts/**/*.{ts,tsx,cts,mts}",
    "repo-tools/**/*.{ts,tsx,cts,mts}",
  ],
  rules: {
    "no-console": "off",
    // Tools & scripts may use any
    "@typescript-eslint/no-explicit-any": "warn",
  },
})
