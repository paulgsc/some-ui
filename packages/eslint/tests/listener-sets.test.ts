/**
 * SN1's count (docs/monorepo-boundaries.md), as pure functions.
 * `scripts/check-listener-sets.ts` feeds them the tree and
 * `scripts/listener-sets.allowlist`; these cases pin what a site is. The
 * allowlist machinery is R1's (`site-count.ts`), pinned in
 * react-coordination.test.ts.
 */
import { LISTENER_SETS_CHECK, listenerSetSites } from "@eslint/listener-sets.js"
import type { CountViolation } from "@eslint/site-count.js"
import { findCountViolations } from "@eslint/site-count.js"
import { describe, expect, it } from "vitest"

const PATH = "packages/ui/aph/src/lib/runtime.ts"
const sites = (source: string): number => listenerSetSites(PATH, source)

describe("listenerSetSites", () => {
  it("counts each hand-written listener set, in a field or a closure", () => {
    expect(
      sites(`
        class A { private readonly listeners = new Set<() => void>() }
        export function b() {
          const listeners = new Set<() => void>(initial)
          return listeners
        }
      `)
    ).toBe(2)
  })

  it("does not count createListeners, a set of values, or a listener that takes an argument", () => {
    expect(
      sites(`
        const a = createListeners()
        const b = new Set<string>()
        const c = new Set<(value: number) => void>()
        const d = new Set<() => number>()
        const e = new Set()
      `)
    ).toBe(0)
  })
})

describe("SN1's allowlist", () => {
  const actual = new Map([["packages/ui/aph/src/lib/runtime.ts", 1]])
  const check = (allowlist: string): Array<CountViolation> =>
    findCountViolations(actual, allowlist, LISTENER_SETS_CHECK.reason)

  it("accepts an Owner, Apart or Grandfathered reason, and nothing else", () => {
    for (const label of ["Owner", "Apart", "Grandfathered"])
      expect(
        check(`# ${label}: why\n1 packages/ui/aph/src/lib/runtime.ts\n`)
      ).toEqual([])
    expect(
      check("# Because: it does\n1 packages/ui/aph/src/lib/runtime.ts\n")
    ).toEqual([
      expect.objectContaining({
        kind: "unreasoned",
        path: "packages/ui/aph/src/lib/runtime.ts",
      }),
    ])
  })

  it("fails a file that writes a set and is not listed", () => {
    expect(check("")).toEqual([
      expect.objectContaining({ kind: "unlisted", sites: 1 }),
    ])
  })
})
