import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    environment: "node",
    // VP1 (`@some-ui/vite-config/vitest`): a loaded CI runner fits in it.
    testTimeout: 60_000,
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
  },
})
