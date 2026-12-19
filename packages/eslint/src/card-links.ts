// CL1 (docs/ui-fit/README.md, "2k"): a card that opens something, on the
// phone, is drawn by the one shared part, `CardLink` (@some-ui/shared,
// paulgsc/some-ui#3234), never a card look copied onto a link or a button.
// Every phone source that styles an element it can tap as a card is listed in
// `scripts/card-links.allowlist` at its exact count, under `Not a card link:`
// (it opens nothing: it picks or toggles in place, say) or `Grandfathered:`
// (it predates the rule, and only shrinks). A count, as R1 and HS3 are
// (site-count.ts).
//
// A site, in a `.tsx`/`.jsx` phone source (`./phone-sources.ts`), is a JSX
// element other than `CardLink` that can be tapped (a `Link`, `<a>` or
// `<button>`, or any element with `to`, `href` or `onClick`) whose
// `className` holds a card's outline and corners: a `border` or `border-2`
// class beside `rounded-lg`, `-xl`, `-2xl` or `-3xl`, in any string under the
// attribute (a `cn(…)` call's arguments, a condition's branches). An element
// that says it acts in place (`aria-pressed`, `aria-checked`,
// `aria-selected` or `aria-expanded`, or a role of radio, checkbox, switch,
// tab or option) is not counted: it picks, toggles or unfolds where it is,
// and opens nothing.
//
// Known blind spots, each the reviewer's: a card look with no outline (a
// shadow alone, a tint alone); a card look on a child of the link (a `Link`
// around a `<Card>`); classes reached through a variable or a spread; a
// tappable element whose handler is set by a spread, or a member tag
// (`motion.button`) with no `to`, `href` or `onClick`. It over-counts where a
// string under `className` is not a class (`x === "border"`): list it.
import type { JSXAttribute, JSXOpeningElement, Node } from "oxc-parser"

import { phoneSources } from "./phone-sources.ts"
import type { CountedCheck, CountViolation } from "./site-count.ts"
import { findCountViolations } from "./site-count.ts"
import { forEachChild, parseSource, stringText, unwrap } from "./syntax.ts"

const ALLOWLIST_FILE = "scripts/card-links.allowlist"

const REASON = /^#\s*(?:Not a card link|Grandfathered):\s*\S/

const JSX_SOURCE = /\.[jt]sx$/
const TAPPABLE_TAGS: ReadonlySet<string> = new Set(["Link", "a", "button"])
const TAPPABLE_ATTRIBUTES: ReadonlySet<string> = new Set([
  "to",
  "href",
  "onClick",
])
const CHOICE_ATTRIBUTES: ReadonlySet<string> = new Set([
  "aria-pressed",
  "aria-checked",
  "aria-selected",
  "aria-expanded",
])
const CHOICE_ROLES: ReadonlySet<string> = new Set([
  "radio",
  "checkbox",
  "switch",
  "tab",
  "option",
])
const OUTLINE = /(?:^|\s)border(?:-2)?(?=\s|$)/
const CORNERS = /(?:^|\s)rounded-(?:lg|xl|2xl|3xl)(?=\s|$)/

function attributesOf(opening: JSXOpeningElement): Map<string, JSXAttribute> {
  const named = new Map<string, JSXAttribute>()
  for (const item of opening.attributes) {
    if (item.type !== "JSXAttribute") continue
    if (item.name.type === "JSXIdentifier") named.set(item.name.name, item)
  }
  return named
}

/** Every string written under `node`: literals and template text. */
function stringsUnder(node: Node, out: Array<string>): void {
  const text = stringText(node)
  if (text !== null) out.push(text)
  else if (node.type === "TemplateLiteral")
    for (const quasi of node.quasis) out.push(quasi.value.cooked ?? "")
  forEachChild(node, (child) => stringsUnder(child, out))
}

/** A `role` written as a string, bare or in braces; else null. */
function roleOf(attribute: JSXAttribute | undefined): string | null {
  const value = attribute?.value
  if (value === null || value === undefined) return null
  if (value.type === "Literal") return stringText(value)
  if (
    value.type === "JSXExpressionContainer" &&
    value.expression.type !== "JSXEmptyExpression"
  )
    return stringText(unwrap(value.expression))
  return null
}

function tagOf(opening: JSXOpeningElement): string | null {
  return opening.name.type === "JSXIdentifier" ? opening.name.name : null
}

/** An element a person can tap, styled as a card, that says it acts nowhere else. */
function isCardStyledTap(opening: JSXOpeningElement): boolean {
  const tag = tagOf(opening)
  if (tag === "CardLink") return false
  const attributes = attributesOf(opening)
  const tappable =
    (tag !== null && TAPPABLE_TAGS.has(tag)) ||
    [...TAPPABLE_ATTRIBUTES].some((name) => attributes.has(name))
  if (!tappable) return false
  if ([...CHOICE_ATTRIBUTES].some((name) => attributes.has(name))) return false
  const role = roleOf(attributes.get("role"))
  if (role !== null && CHOICE_ROLES.has(role)) return false
  const className = attributes.get("className")?.value
  if (className === null || className === undefined) return false
  const strings: Array<string> = []
  stringsUnder(className, strings)
  const classes = strings.join(" ")
  return OUTLINE.test(classes) && CORNERS.test(classes)
}

/** How many tappable elements `source` styles as cards; null if not JSX. */
export function cardLinkSites(path: string, source: string): number | null {
  if (!JSX_SOURCE.test(path)) return null
  let sites = 0
  const visit = (node: Node): void => {
    if (node.type === "JSXOpeningElement" && isCardStyledTap(node)) sites += 1
    forEachChild(node, visit)
  }
  visit(parseSource(path, source))
  return sites
}

/** Compares the sites found against the allowlist. */
export function findCardLinkViolations(
  actual: ReadonlyMap<string, number>,
  allowlist: string
): Array<CountViolation> {
  return findCountViolations(actual, allowlist, REASON)
}

/** CL1 as `runCountedCheck` runs it (`scripts/check-card-links.ts`). */
export const CARD_LINKS_CHECK: CountedCheck = {
  tag: "card-links",
  id: "CL1",
  doc: "docs/ui-fit/README.md",
  allowlistFile: ALLOWLIST_FILE,
  reason: REASON,
  reasonLine: '"# Not a card link: <what it does instead of opening>"',
  reasonHint:
    "Say what the element does in place (picks, toggles, plays) instead of opening a page, sheet or screen.",
  count: cardLinkSites,
  scope: phoneSources,
  sites: "card-styled tappable elements",
  unlisted: (sites) =>
    `a phone surface that styles ${sites} tappable element(s) as a card, not in ${ALLOWLIST_FILE}. A card that opens something is drawn by <CardLink> (@some-ui/shared, #3234), with asChild for a router link or a button`,
  raised: "More card-styled tappable elements: if each opens nothing,",
  staleAlso: "(or is gone, or is no longer a phone surface)",
  counted: "phone surfaces style tappable elements as cards",
}
