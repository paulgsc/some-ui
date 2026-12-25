import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    environment: "jsdom",
    // VP1 (`@some-ui/vite-config/vitest`): a loaded CI runner fits in it.
    testTimeout: 60_000,
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    // Unit tests live next to the source they cover. The Playwright e2e specs
    // under tests/e2e/ import @playwright/test and are driven by Playwright, not
    // vitest — keep the two runners from colliding. There are no vitest unit
    // tests yet, so don't fail the run when none are found.
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", "dist", "tests/e2e/**"],
    passWithNoTests: true,
  },
  resolve: { tsconfigPaths: true },
})
