import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    name: "@some-ui/eslint-kit",
    environment: "node",
    include: ["tests/**/*.test.ts", "fixtures"],
    exclude: ["tests/lint-fixtures/**"],
    // oxlint-typed.lint.test.ts runs Oxlint's type-aware mode, which
    // spawns tsgolint. A generous timeout prevents false failures on slow
    // CI machines.
    testTimeout: 30_000,
    // Each test file gets its own worker to avoid ESLint instance pollution
    // between suites and to prevent language service state from leaking.
    pool: "forks",
    reporters: ["verbose"],
  },
})
