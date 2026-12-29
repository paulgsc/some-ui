import { defineNodeTest } from "@some-ui/vite-config/vitest"

export default defineNodeTest({
  // tsconfig.json's `@program-proof/*` path, for the tests under
  // src/__tests__/ (a parent-relative `../` import is lint-banned).
  alias: { "@program-proof": new URL("./src", import.meta.url).pathname },
})
