import { defineConfig } from "vitest/config"

// Unit tests for the commons primitives that need a DOM but not a browser
// (lifetimes, the testing probes). The Playwright specs under tests/ are the
// browser-invariant suite and keep their own runner; the two never overlap.
export default defineConfig({
  test: {
    environment: "jsdom",
    // VP1 (`@some-ui/vite-config/vitest`): a loaded CI runner fits in it.
    testTimeout: 60_000,
    include: ["src/**/__tests__/**/*.test.ts"],
  },
  resolve: { tsconfigPaths: true },
})
