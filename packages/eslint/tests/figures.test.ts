/**
 * FG1's count (docs/ui-fit/README.md, "2l"), as pure functions.
 * `scripts/check-figures.ts` feeds them the tree and
 * `scripts/figures.allowlist`; these cases pin what a site is. Which files
 * are phone sources is `phone-sources.ts`, pinned through gestures.test.ts;
 * the allowlist machinery is R1's (`site-count.ts`), pinned in
 * react-coordination.test.ts.
 */
import { figureSites, findFigureViolations } from "@eslint/figures.js"
import { describe, expect, it } from "vitest"

const PATH = "packages/ui/aph/src/components/a/index.tsx"
const sites = (body: string): number | null =>
  figureSites(PATH, `export const A = ({ a, b }) => (<div>${body}</div>)`)

describe("figureSites", () => {
  it("counts a number of records an element draws as text, however it is said", () => {
    expect(
      sites(`
        <p>{a.length} takes</p>
        <p>{WORDS.kept(a.length, 5)}</p>
        <p>{\`\${a.length} of 9\`}</p>
        <p>{counted(a.length, "take")}</p>
        <p>{formatSize(b.bytes)}</p>
        <p>{b ? a.length - 1 : null}</p>
        <p>{b && a?.length}</p>
        <>{String(a.length ?? 0)}</>
      `)
    ).toBe(8)
  })

  it("does not count one compared, tested, passed as a prop, or used in a handler", () => {
    expect(
      sites(`
        {a.length === 0 ? <p>None</p> : null}
        {a.length > 1 && <p>Some</p>}
        {a.length && <p>Some</p>}
        <FigureCard figure={{ value: String(a.length), label: "takes", opens }} />
        <ul style={{ width: a.length * 10 }} aria-label={counted(a.length, "take")} />
        <button onClick={() => go(a.length)}>Go</button>
        {a.map((one, i) => (i < a.length - 1 ? <hr key={i} /> : null))}
        <p>{say(a.length > 0)}</p>
        <p>{a.length ? "some" : "none"}</p>
        <p>{a.filter((one) => one.takes.length)}</p>
        <p>{a.filter(function (one) { return one.takes.length })}</p>
      `)
    ).toBe(0)
  })

  it("does not count a position in a list, or a method that says a duration", () => {
    expect(
      sites(`
        <p>{a[a.length - 1].name}</p>
        <p>{a.at(a.length - 1)}</p>
        <p>{a.slice(0, a.length - 1)}</p>
        <p>{a[length]}</p>
        <p>{b.name.substring(0, a.length - 1)}</p>
        <p>{pick(a, i % a.length)}</p>
        <p>{say(!a.length)}</p>
        <p>{WORDS.length(b.minutes)}</p>
      `)
    ).toBe(0)
    // What they pick from still counts.
    expect(
      sites(`<p>{a.filter((one) => one.takes.length > 1).length}</p>
        <p>{a.slice(1).length}</p>
        <p>{a[0].takes.length}</p>
        <p>{WORDS.length(a.length)}</p>`)
    ).toBe(4)
  })

  it("counts one drawn inside a list an element maps", () => {
    expect(
      sites(`{a.map((one) => <li key={one.id}>{one.takes.length}</li>)}`)
    ).toBe(1)
  })

  it("counts JSX sources only", () => {
    expect(figureSites("apps/www/src/a.ts", "export const a = 1")).toBeNull()
  })
})

describe("findFigureViolations", () => {
  it("accepts a Plain or Grandfathered reason, and nothing else", () => {
    const actual = new Map([["apps/www/src/a.tsx", 1]])
    for (const label of ["Plain", "Grandfathered"])
      expect(
        findFigureViolations(actual, `# ${label}: why\n1 apps/www/src/a.tsx\n`)
      ).toEqual([])
    expect(
      findFigureViolations(actual, "# Input: why\n1 apps/www/src/a.tsx\n")
    ).toEqual([{ kind: "unreasoned", path: "apps/www/src/a.tsx", line: 2 }])
  })
})
