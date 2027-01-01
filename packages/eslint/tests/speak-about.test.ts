/**
 * SAB1's count (docs/monorepo-boundaries.md, "What is open says so"), as a
 * pure function: these cases pin what a site is. The allowlist machinery is
 * R1's (`site-count.ts`), pinned in react-coordination.test.ts.
 */
import { unsaidSites } from "@eslint/speak-about.js"
import { describe, expect, it } from "vitest"

const sites = (source: string): number =>
  unsaidSites("packages/ui/aph/src/components/a/index.tsx", source)

describe("unsaidSites", () => {
  it("counts a sheet, a dialog, a deck and a pager", () => {
    expect(
      sites(`
        export const A = () => {
          const pager = usePager({ count: 3 })
          return (
            <>
              <Sheet><SheetContent side="bottom">x</SheetContent></Sheet>
              <Dialog><DialogContent>y</DialogContent></Dialog>
              <PagedDeck pages={pages} />
            </>
          )
        }
      `)
    ).toBe(4)
  })

  it("lets each useSpeakAbout answer for one, and never owes less than none", () => {
    const sheet = `<Sheet><SheetContent>x</SheetContent></Sheet>`
    expect(
      sites(`const A = () => { useSpeakAbout("a"); return ${sheet} }`)
    ).toBe(0)
    expect(
      sites(
        `const A = () => { useSpeakAbout("a"); return <>${sheet}${sheet}</> }`
      )
    ).toBe(1)
    expect(sites(`const A = () => { useSpeakAbout("a"); return <p /> }`)).toBe(
      0
    )
  })

  it("does not count what opens nothing", () => {
    expect(
      sites(
        `const A = () => <Sheet><SheetTrigger>x</SheetTrigger></Sheet>; useOther()`
      )
    ).toBe(0)
  })
})
