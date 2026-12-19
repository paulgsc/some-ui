/**
 * WT1's count (docs/monorepo-boundaries.md), as pure functions.
 * `scripts/check-waits.ts` feeds them the tree and `scripts/waits.allowlist`;
 * these cases pin what a site is. Which files are phone sources is
 * `phone-sources.ts`, pinned through gestures.test.ts; the allowlist
 * machinery is `site-count.ts`, pinned in react-coordination.test.ts.
 */
import { findWaitViolations, waitSites } from "@eslint/waits.js"
import { describe, expect, it } from "vitest"

const PATH = "apps/www/src/components/a.tsx"
const sites = (source: string): number | null => waitSites(PATH, source)

describe("waitSites", () => {
  it("counts every disabled attribute, on any element, set or bare", () => {
    expect(
      sites(`
        export const A = ({ busy, empty }) => (
          <form>
            <Button disabled={busy}>Share</Button>
            <input disabled />
            <button disabled={empty}>Save</button>
          </form>
        )
      `)
    ).toBe(3)
  })

  it("counts none in a file that says its wait with WaitingNotice", () => {
    expect(
      sites(`
        export const A = ({ busy, wait }) => (
          <>
            <Button disabled={busy}>Share</Button>
            <WaitingNotice waiting={wait} />
          </>
        )
      `)
    ).toBe(0)
  })

  it("counts none in a file whose IntentButton says its wait, and does count one without wait (C2456)", () => {
    expect(
      sites(`
        export const A = ({ pair, busy }) => (
          <>
            <IntentButton state={pair.state} disabled={busy} wait={{ letGo: pair.letGo }} />
            <Button disabled={busy}>Cancel</Button>
          </>
        )
      `)
    ).toBe(0)
    expect(
      sites(`
        export const A = ({ pair, busy }) => (
          <>
            <IntentButton state={pair.state} disabled={busy} />
            <Notice waiting={pair.letGo} />
          </>
        )
      `)
    ).toBe(1)
  })

  it("does not count a Notice, or a disabled that is not a JSX attribute", () => {
    expect(
      sites(`
        export const A = ({ busy }) => (
          <Notice action={{ label: "Retry", onClick, disabled: busy }}>
            Not sent
          </Notice>
        )
      `)
    ).toBe(0)
  })

  it("counts JSX sources only", () => {
    expect(waitSites("apps/www/src/a.ts", "export const a = 1")).toBeNull()
  })
})

describe("findWaitViolations", () => {
  it("accepts an Input or Grandfathered reason, and nothing else", () => {
    const actual = new Map([["apps/www/src/a.tsx", 1]])
    expect(
      findWaitViolations(
        actual,
        "# Input: Save stays gray until a name is typed\n1 apps/www/src/a.tsx\n"
      )
    ).toEqual([])
    expect(
      findWaitViolations(
        actual,
        "# Grandfathered: debt\n1 apps/www/src/a.tsx\n"
      )
    ).toEqual([])
    expect(
      findWaitViolations(actual, "# Content: a figure\n1 apps/www/src/a.tsx\n")
    ).toEqual([{ kind: "unreasoned", path: "apps/www/src/a.tsx", line: 2 }])
  })
})
