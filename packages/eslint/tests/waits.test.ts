/**
 * WT1's count (docs/monorepo-boundaries.md), as pure functions.
 * `scripts/check-waits.ts` feeds them the tree and `scripts/waits.allowlist`;
 * these cases pin what a site is. Which files are phone sources is
 * `phone-sources.ts`, pinned through gestures.test.ts; the allowlist
 * machinery is `site-count.ts`, pinned in react-coordination.test.ts.
 */
import { findGrandfatherGrowth } from "@eslint/site-count.js"
import { findWaitViolations, WAITS_CHECK, waitSites } from "@eslint/waits.js"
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

  it("counts none in a file whose IntentButton says its wait, and one site more for each without wait (C2456, C2458)", () => {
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
            <IntentButton state={pair.state} />
          </>
        )
      `)
      // One control, one site: an IntentButton's own disabled is not a second.
    ).toBe(2)
  })

  it("counts a file's plain disabled controls beside an IntentButton with wait, only where no WaitingNotice is rendered (C2458)", () => {
    expect(
      sites(`
        export const A = ({ out, busy }) => (
          <>
            <IntentButton state={out.state} wait={{ letGo: out.letGo }} disabled={busy} />
            <Button disabled={busy}>Pair again</Button>
          </>
        )
      `)
    ).toBe(0)
  })

  it("counts an IntentButton with no wait even where a WaitingNotice says another wait (C2458)", () => {
    expect(
      sites(`
        export const A = ({ sync, busy, wait }) => (
          <>
            <IntentButton state={sync.state} />
            <Button disabled={busy}>Sign out</Button>
            <WaitingNotice waiting={wait} />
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

describe("the Unsaid group (C2458)", () => {
  const grow = (allowlist: string, base: string): Array<string> =>
    findGrandfatherGrowth(
      allowlist,
      base,
      WAITS_CHECK.reason,
      WAITS_CHECK.ratchets
    ).map((violation) =>
      "path" in violation
        ? `${violation.kind} ${violation.path}`
        : violation.kind
    )
  const GRANDFATHERED = "# Grandfathered: before WT1\n2 apps/a.tsx\n"

  it("is reason enough for an entry", () => {
    expect(
      findWaitViolations(
        new Map([["apps/b.tsx", 3]]),
        "# Unsaid: IntentButtons with no wait\n3 apps/b.tsx"
      )
    ).toEqual([])
  })

  it("lands at any count where the base has no Unsaid group, a move out of Grandfathered included", () => {
    expect(
      grow("# Unsaid: before C2458\n5 apps/a.tsx\n", GRANDFATHERED)
    ).toEqual([])
  })

  it("stays landed once emptied, and Grandfathered never lands anew (review of C2458)", () => {
    // Every Unsaid entry paid off, its line kept: a new one joins.
    expect(
      grow(
        "# Unsaid: z\n1 apps/new.tsx",
        `${GRANDFATHERED}\n# Unsaid: all paid\n`
      )
    ).toEqual(["joinedGrandfathered apps/new.tsx"])
    // A base with no Grandfathered entries, nor its line: still a join.
    expect(
      grow("# Grandfathered: debt\n9 apps/new.tsx", "# Input: x\n1 apps/b.tsx")
    ).toEqual(["joinedGrandfathered apps/new.tsx"])
  })

  it("only shrinks once landed, and is held apart from Grandfathered", () => {
    const base = `${GRANDFATHERED}\n# Unsaid: before C2458\n3 apps/b.tsx\n`
    expect(
      grow(
        "# Grandfathered: x\n2 apps/a.tsx\n\n# Unsaid: y\n2 apps/b.tsx",
        base
      )
    ).toEqual([])
    expect(
      grow(
        "# Grandfathered: x\n2 apps/a.tsx\n\n# Unsaid: y\n4 apps/b.tsx\n1 apps/c.tsx",
        base
      )
    ).toEqual([
      "raisedGrandfathered apps/b.tsx",
      "joinedGrandfathered apps/c.tsx",
    ])
    expect(
      grow("# Grandfathered: x\n2 apps/a.tsx\n3 apps/b.tsx", base)
    ).toEqual(["joinedGrandfathered apps/b.tsx"])
    expect(grow("# Unsaid: y\n3 apps/b.tsx\n2 apps/a.tsx", base)).toEqual([
      "joinedGrandfathered apps/a.tsx",
    ])
  })
})
