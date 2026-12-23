import { defineNodeTest } from "@some-ui/vite-config/vitest"

// VP1 (`@some-ui/vite-config/vitest`): a test here has a minute, not
// vitest's 5 s, and names a limit of its own only to have longer.
export default defineNodeTest({
  // tsconfig.json's `@video-render/*` path, for the tests under
  // src/__tests__/ (a parent-relative `../` import is lint-banned).
  alias: { "@video-render": new URL("./src", import.meta.url).pathname },
})
