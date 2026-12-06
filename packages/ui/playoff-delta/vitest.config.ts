import { defineNodeTest } from "@some-ui/vite-config/vitest"

export default defineNodeTest({
  alias: { "@playoff-delta": new URL("./src", import.meta.url).pathname },
})
