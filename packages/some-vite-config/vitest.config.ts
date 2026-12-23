import { resolve } from "path"
import { defineConfig } from "vitest/config"

import { TEST_TIMEOUT_MS } from "./src/vitest/index.ts"

export default defineConfig({
  resolve: {
    alias: { "@": resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    // VP1, as the presets it holds.
    testTimeout: TEST_TIMEOUT_MS,
    // Sources only: `tsc --outDir dist/esm` compiles these tests too, and the
    // compiled copies must not run a second time.
    include: ["src/**/*.test.ts"],
  },
})
