/**
 * VP1: a test that names no limit has a minute, on either preset and in each
 * config of its own.
 * TCU1 (apps/www/src/__tests__/unmounts.test.ts): on either preset, Testing
 * Library unmounts what a test rendered.
 */
import { globSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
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
])("%s gives every test a minute, and vitest's globals", (_name, config) => {
  expect(TEST_TIMEOUT_MS).toBe(60_000)
  expect(config.test?.testTimeout).toBe(TEST_TIMEOUT_MS)
  expect(config.test?.globals).toBe(true)
})

/** Configs that name a limit of their own, under a minute. */
const OWN_LIMIT = ["packages/eslint", "packages/some-styles"]

it("every workspace's config gives its tests the same, or is listed as naming its own", () => {
  const root = resolve(import.meta.dirname, "../../../../..")
  const configs = globSync(
    ["apps/*", "extensions/*", "packages/*", "packages/ui/*"].map(
      (workspace) => `${workspace}/vitest.config.ts`
    ),
    { cwd: root }
  )
  expect(configs).toContain("apps/www/vitest.config.ts")
  // Read as text: loading www's here would run its build plugins.
  const text = (config: string): string =>
    readFileSync(join(root, config), "utf8")
  const without = configs.filter(
    (config) =>
      !/\bdefine(?:Node|Dom)Test\(|\btestTimeout: (?:TEST_TIMEOUT_MS|60_000),/.test(
        text(config)
      )
  )
  expect(without.map((config) => dirname(config)).sort()).toEqual(OWN_LIMIT)
  for (const config of without)
    expect(text(config), config).toMatch(/\btestTimeout: [\d_]+,/)
})
