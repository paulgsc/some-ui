/** VP1: a test that names no limit has a minute, on either preset and in www. */
import { readFileSync } from "node:fs"
import { expect, it } from "vitest"

import {
  defineDomTest,
  defineNodeTest,
  TEST_TIMEOUT_MS,
} from "@/vitest/index.js"

it.each([
  ["defineNodeTest", defineNodeTest()],
  ["defineDomTest", defineDomTest()],
  ["defineDomTest with a setup", defineDomTest({ setupFiles: ["./x.ts"] })],
])("%s gives every test a minute", (_name, config) => {
  expect(TEST_TIMEOUT_MS).toBe(60_000)
  expect(config.test?.testTimeout).toBe(TEST_TIMEOUT_MS)
})

it("apps/www's own config gives its tests the same", () => {
  // Read as text: loading it here would run www's build plugins.
  const www = new URL(
    "../../../../../apps/www/vitest.config.ts",
    import.meta.url
  )
  expect(readFileSync(www, "utf8")).toContain("testTimeout: TEST_TIMEOUT_MS")
})
