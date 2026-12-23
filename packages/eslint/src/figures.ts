// FG1 (docs/ui-fit/README.md, "2l"): a number a phone screen draws from its
// records opens them, or says why not: it is drawn from a `Figure`
// (`@some-ui/shared`'s `FigureCard`; EDGES, C2779), never written into the
// screen. Every phone source that writes one is listed in
// `scripts/figures.allowlist` at its exact count, under `Plain:` (why this
// number opens nothing) or `Grandfathered:` (it predates the rule, and only
// shrinks). A count, as CDL1 is (`card-links.ts`, site-count.ts).
//
// A site, in a `.tsx`/`.jsx` phone source (`./phone-sources.ts`), is a
// `.length`, or a call of `counted` or `formatSize` (`@some-ui/core-utils`),
// in what an element draws as text: a `{…}` between its tags, through the
// calls and templates it is passed to. One only compared or tested
// (`length === 0`, the left of `&&`) says no number, and neither does a prop,
// a position (`list[list.length - 1]`, `slice`, `at`) or a method named so
// (`W.length(minutes)`, a duration).
//
// It counts too many where a length goes to a call that says no number:
// `Array.from({ length: a.length })`, `"x".repeat(a.length)` and
// `a.toSpliced(a.length - 1, 1)` are a site each when drawn. List such a one
// under `Plain:`: it counts nothing.
//
// Known blind spots, each the reviewer's (moving a counted number into one is
// FG1's falsifier): a number worked
// out before the JSX (`const n = takes.length`), or inside a words function
// (`W.tally(week)`); a count that comes as a field (`week.planned`); one
// passed as a prop (`<Tile value={…}>`, a figure's own among them); one a
// callback returns with no element around it (`list.map((x) => x.takes.length)`);
// a set's `.size`, or `["length"]`; a number said by another function, or by
// `counted` or `formatSize` under another name; and
// whether a `FigureCard` opens what its number counts.
import type { Node } from "oxc-parser"

import { phoneSources } from "./phone-sources.ts"
import type { CountedCheck, CountViolation } from "./site-count.ts"
import { findCountViolations } from "./site-count.ts"
import { forEachChild, parseSource } from "./syntax.ts"

const ALLOWLIST_FILE = "scripts/figures.allowlist"

const REASON = /^#\s*(?:Plain|Grandfathered):\s*\S/

const JSX_SOURCE = /\.[jt]sx$/

/** What says a count or a size in words. */
const SAYS_A_NUMBER: ReadonlySet<string> = new Set(["counted", "formatSize"])

/** Operators whose result still says how many; the rest compare, or `%` gives a position. */
const ADDS: ReadonlySet<string> = new Set(["+", "-", "*", "/", "**"])

/** What says nothing until it is called: a mapped list's own JSX is seen all the same. */
const SAYS_NOTHING: ReadonlySet<string> = new Set([
  "ArrowFunctionExpression",
  "FunctionExpression",
])

/** Methods whose arguments say which part to draw, not a number. */
const PICKS: ReadonlySet<string> = new Set([
  "at",
  "charAt",
  "slice",
  "substring",
])

/** A list's `.length`, or a number said in words. */
function isNumber(node: Node): boolean {
  if (node.type === "MemberExpression")
    return (
      !node.computed &&
      node.property.type === "Identifier" &&
      node.property.name === "length"
    )
  return (
    node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    SAYS_A_NUMBER.has(node.callee.name)
  )
}

/** How many numbers of its records `source` writes as text; null if not JSX. */
export function figureSites(path: string, source: string): number | null {
  if (!JSX_SOURCE.test(path)) return null
  let sites = 0
  /** `drawn`: what `node` comes to is text on the screen. */
  const visit = (node: Node, drawn: boolean): void => {
    if (drawn && isNumber(node)) {
      sites += 1
      return
    }
    if (node.type === "JSXElement" || node.type === "JSXFragment") {
      if (node.type === "JSXElement") visit(node.openingElement, false)
      for (const child of node.children)
        visit(child, child.type === "JSXExpressionContainer")
      return
    }
    if (node.type === "ConditionalExpression") {
      visit(node.test, false)
      visit(node.consequent, drawn)
      visit(node.alternate, drawn)
      return
    }
    if (node.type === "LogicalExpression") {
      visit(node.left, drawn && node.operator !== "&&")
      visit(node.right, drawn)
      return
    }
    // A method is not a list's length (`W.length(minutes)`), and what it picks
    // by is a position.
    if (
      node.type === "CallExpression" &&
      node.callee.type === "MemberExpression" &&
      !node.callee.computed
    ) {
      const { object, property } = node.callee
      visit(object, drawn)
      const picks = property.type === "Identifier" && PICKS.has(property.name)
      for (const argument of node.arguments) visit(argument, drawn && !picks)
      return
    }
    if (node.type === "MemberExpression" && node.computed) {
      visit(node.object, drawn)
      visit(node.property, false)
      return
    }
    const says =
      node.type === "BinaryExpression"
        ? ADDS.has(node.operator)
        : node.type === "UnaryExpression"
          ? node.operator !== "!"
          : !SAYS_NOTHING.has(node.type)
    forEachChild(node, (child) => visit(child, drawn && says))
  }
  visit(parseSource(path, source), false)
  return sites
}

/** Compares the sites found against the allowlist. */
export function findFigureViolations(
  actual: ReadonlyMap<string, number>,
  allowlist: string
): Array<CountViolation> {
  return findCountViolations(actual, allowlist, REASON)
}

/** FG1 as `runCountedCheck` runs it (`scripts/check-figures.ts`). */
export const FIGURES_CHECK: CountedCheck = {
  tag: "figures",
  id: "FG1",
  doc: "docs/ui-fit/README.md",
  allowlistFile: ALLOWLIST_FILE,
  reason: REASON,
  reasonLine: '"# Plain: <why this number opens nothing>"',
  reasonHint:
    "Say why there is nothing to open: its records are listed right under it, say, or it counts none.",
  count: figureSites,
  scope: phoneSources,
  sites: "numbers written into the screen",
  unlisted: (sites) =>
    `a phone surface that writes ${sites} number(s) of its records as text, not in ${ALLOWLIST_FILE}. A number keeps the records it counts: draw it with <FigureCard> (@some-ui/shared), opening them (FG1)`,
  raised:
    "More numbers written as text: draw each that has something to open with <FigureCard>, those a Grandfathered entry already counts too. Once each one left has nothing to open,",
  staleAlso: "(or is gone, or is no longer a phone surface)",
  counted: "phone surfaces write numbers of their records",
}
