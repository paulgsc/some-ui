/**
 * Lint-time tests for kept-record/no-raw-storage, KR1's guard: in apps/www
 * and packages/ui the page's storage is reached only through core-utils, so
 * a store cannot read a kept record with a parser of its own; and for
 * kept-record/no-raw-write, KR2's: nor write one without making room first.
 */

import keptRecordConfig from "@eslint/configs/kept-record.config.js"
import type { Preset } from "@eslint/define-config.js"
import { describe, it } from "vitest"

import {
  expectMessageForRule,
  expectNoMessageForRule,
  lintSnippet,
} from "./helpers/oxlint.js"

const RULE = "kept-record/no-raw-storage"

function makeConfig(): Preset {
  return [
    {
      files: ["**/*.{ts,tsx}"],
    },
    ...keptRecordConfig,
  ]
}

describe("lint: kept-record/no-raw-storage", () => {
  it.each([
    ["bare localStorage", `localStorage.getItem("k")`],
    ["window.localStorage", `window.localStorage.setItem("k", "v")`],
    ["globalThis.sessionStorage", `globalThis.sessionStorage.getItem("k")`],
    ["optional window access", `window?.localStorage?.getItem("k")`],
    ["typeof localStorage", `const has = typeof localStorage !== "undefined"`],
  ])("fires on %s", async (title, code) => {
    const msgs = await lintSnippet(makeConfig(), code, "src/store.ts")
    expectMessageForRule(msgs, RULE, title)
  })

  it.each([
    ["the owner's accessor", `localStorageOrNull()?.getItem("k")`],
    ["a port's property", `deps.localStorage.getItem("k")`],
    ["an object key", `const names = { localStorage: 1 }`],
  ])("does not fire on %s", async (title, code) => {
    const msgs = await lintSnippet(makeConfig(), code, "src/store.ts")
    expectNoMessageForRule(msgs, RULE, title)
  })

  it("leaves tests to touch storage directly", async () => {
    const msgs = await lintSnippet(
      makeConfig(),
      `window.localStorage.clear()`,
      "src/__tests__/store.test.ts"
    )
    expectNoMessageForRule(msgs, RULE, "a test file")
  })
})

describe("lint: kept-record/no-raw-write (KR2)", () => {
  const WRITE = "kept-record/no-raw-write"

  it.each([
    ["the owner's accessor", `localStorageOrNull()?.setItem("k", "v")`],
    ["a storage handed over", `storage.setItem("k", "v")`],
    ["a port's storage", `deps.storage["setItem"]("k", "v")`],
  ])("fires on a write through %s", async (title, code) => {
    const msgs = await lintSnippet(makeConfig(), code, "src/store.ts")
    expectMessageForRule(msgs, WRITE, title)
  })

  it.each([
    ["the owner's write", `writeText(storage, "k", "v")`],
    ["a read", `storage.getItem("k")`],
    ["a port's own setItem", `const port = { setItem: () => undefined }`],
  ])("does not fire on %s", async (title, code) => {
    const msgs = await lintSnippet(makeConfig(), code, "src/store.ts")
    expectNoMessageForRule(msgs, WRITE, title)
  })

  it("leaves tests to write storage directly", async () => {
    const msgs = await lintSnippet(
      makeConfig(),
      `storage.setItem("k", "v")`,
      "src/__tests__/store.test.ts"
    )
    expectNoMessageForRule(msgs, WRITE, "a test file")
  })
})
