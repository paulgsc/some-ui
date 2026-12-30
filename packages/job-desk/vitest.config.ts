import { defineNodeTest } from "@some-ui/vite-config/vitest"

export default defineNodeTest({
  // tsconfig.json's `@job-desk/*` path, for the tests under src/__tests__/
  // (a parent-relative `../` import is lint-banned).
  // scripts/check.mjs reads the package by its name: its source here, not dist.
  alias: {
    "@job-desk": new URL("./src", import.meta.url).pathname,
    "@some-ui/job-desk": new URL("./src/index.ts", import.meta.url).pathname,
  },
})
