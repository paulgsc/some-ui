/**
 * CDL1's count (docs/ui-fit/README.md, "2k"), as pure functions.
 * `scripts/check-card-links.ts` feeds them the tree and
 * `scripts/card-links.allowlist`; these cases pin what a site is. Which files
 * are phone sources is `phone-sources.ts`, pinned through gestures.test.ts;
 * the allowlist machinery is R1's (`site-count.ts`), pinned in
 * react-coordination.test.ts.
 */
import { cardLinkSites, findCardLinkViolations } from "@eslint/card-links.js"
import { describe, expect, it } from "vitest"

const PATH = "packages/ui/aph/src/components/a/index.tsx"
const sites = (source: string): number | null => cardLinkSites(PATH, source)

describe("cardLinkSites", () => {
  it("counts a link, an anchor or a button styled with a card's outline and corners", () => {
    expect(
      sites(`
        export const A = ({ a }) => (
          <div>
            <Link to="/x" className="flex rounded-2xl border p-3">x</Link>
            <a href="/y" className={cn("rounded-xl", a && "border")}>y</a>
            <button type="button" onClick={go} className={\`rounded-lg border-2 \${a}\`}>z</button>
            <div onClick={go} className={a ? "rounded-3xl border" : "rounded-3xl border"}>w</div>
          </div>
        )
      `)
    ).toBe(4)
  })

  it("does not count CardLink, an element that acts in place, or one with no card look", () => {
    expect(
      sites(`
        export const A = ({ a }) => (
          <div>
            <CardLink asChild className="rounded-2xl border"><Link to="/x">x</Link></CardLink>
            <button aria-pressed={a} className="rounded-xl border">pick</button>
            <button role="radio" aria-checked={a} className="rounded-xl border">pick</button>
            <button role="tab" className="rounded-xl border">tab</button>
            <button role={"option"} className="rounded-xl border">option</button>
            <button role={\`switch\`} className="rounded-xl border">switch</button>
            <button aria-expanded={a} className="rounded-xl border">more</button>
            <button className="rounded-full border">chip</button>
            <button className="rounded-xl border-primary/40">tinted</button>
            <div className="rounded-2xl border">a card that opens nothing</div>
          </div>
        )
      `)
    ).toBe(0)
  })

  it("counts JSX sources only", () => {
    expect(cardLinkSites("apps/www/src/a.ts", "export const a = 1")).toBeNull()
  })
})

describe("findCardLinkViolations", () => {
  it("accepts a Not a card link or Grandfathered reason, and nothing else", () => {
    const actual = new Map([["apps/www/src/a.tsx", 1]])
    expect(
      findCardLinkViolations(
        actual,
        "# Not a card link: picks an answer in place\n1 apps/www/src/a.tsx\n"
      )
    ).toEqual([])
    expect(
      findCardLinkViolations(
        actual,
        "# Content: a figure\n1 apps/www/src/a.tsx\n"
      )
    ).toEqual([{ kind: "unreasoned", path: "apps/www/src/a.tsx", line: 2 }])
  })
})
