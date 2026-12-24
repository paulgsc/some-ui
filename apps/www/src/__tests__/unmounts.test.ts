/**
 * @vitest-environment jsdom
 *
 * **TCU1: what a test renders is unmounted once the test ends.** A hook left
 * mounted hears a store change after its file's tests are done, and React's
 * render of it, finding no `window` once vitest takes the page down, fails a
 * run whose every test passed (#4401).
 * - _Family:_ the workspace (www's own config, each on the shared presets);
 *   what renders (a hook, a component); runner load, which sets how long the
 *   page outlives its tests, and so when a store can still change.
 * - _Proof:_ this file for www, and `presets.test.ts` in
 *   `@some-ui/vite-config` for the presets: with vitest's globals on, Testing
 *   Library unmounts after each test. What is unmounted renders nothing, and
 *   a callback React had already queued runs before vitest can be told to
 *   take the page down.
 * - _Tolerance:_ a root made without Testing Library, and a workspace with a
 *   config of its own that starts to use it.
 */

import { createElement, useSyncExternalStore } from "react"
import { render, renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

const readers = new Set<() => void>()

function useStore(): number {
  return useSyncExternalStore(
    (reader) => {
      readers.add(reader)
      return () => readers.delete(reader)
    },
    () => 0
  )
}

const Reader = (): number => useStore()

describe.each([
  ["a hook", (): unknown => renderHook(useStore)],
  ["a component", (): unknown => render(createElement(Reader))],
])("%s that reads a store", (_name, mount) => {
  it("is mounted by one test", () => {
    mount()
    expect(readers.size).toBe(1)
  })

  it("is gone by the next", () => {
    expect(readers.size).toBe(0)
  })
})
