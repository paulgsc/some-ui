// SAB1 (docs/monorepo-boundaries.md, "What is open says so"): on the phone,
// a screen that opens something its address doesn't name (a sheet, a dialog,
// one card of several) says what it is with `useSpeakAbout` (@some-ui/shared,
// paulgsc/some-ui#4724), so a note said there is about that thing and not
// only its page. Every phone source that opens one and doesn't say is listed
// in `scripts/speak-about.allowlist` at its exact count, under `Its page is
// enough:` (what it opens is about the page itself) or `Grandfathered:` (it
// predates the rule, and only shrinks). A count, as CDL1 is (site-count.ts).
//
// A site, in a phone source (`./phone-sources.ts`), is a `<SheetContent>`,
// `<DialogContent>` or `<PagedDeck>` element, or a call of `usePager`. Each
// `useSpeakAbout` call in the file answers for one.
//
// Known blind spots, each the reviewer's: a call that names the wrong thing,
// or answers for another site of the same file; something open in none of
// these parts (a row unfolded in place, a view kept in state); a sheet drawn
// by a shared part whose caller should have said (`useConfirmSheet`).
import type { Node } from "oxc-parser"

import { phoneSources } from "./phone-sources.ts"
import type { CountedCheck } from "./site-count.ts"
import { forEachChild, parseSource } from "./syntax.ts"

const ALLOWLIST_FILE = "scripts/speak-about.allowlist"

const REASON = /^#\s*(?:Its page is enough|Grandfathered):\s*\S/

const OPENS: ReadonlySet<string> = new Set([
  "SheetContent",
  "DialogContent",
  "PagedDeck",
])

/** What `source` opens without saying, by count. */
export function unsaidSites(path: string, source: string): number {
  let opens = 0
  let says = 0
  const visit = (node: Node): void => {
    if (
      node.type === "JSXOpeningElement" &&
      node.name.type === "JSXIdentifier" &&
      OPENS.has(node.name.name)
    )
      opens += 1
    if (node.type === "CallExpression" && node.callee.type === "Identifier") {
      if (node.callee.name === "usePager") opens += 1
      if (node.callee.name === "useSpeakAbout") says += 1
    }
    forEachChild(node, visit)
  }
  visit(parseSource(path, source))
  return Math.max(0, opens - says)
}

/** SAB1 as `runCountedCheck` runs it (`scripts/check-speak-about.ts`). */
export const SPEAK_ABOUT_CHECK: CountedCheck = {
  tag: "speak-about",
  id: "SAB1",
  doc: "docs/monorepo-boundaries.md",
  allowlistFile: ALLOWLIST_FILE,
  reason: REASON,
  reasonLine: '"# Its page is enough: <why a note there is about the page>"',
  reasonHint:
    "Say why what it opens is about the page itself, or call useSpeakAbout.",
  count: unsaidSites,
  scope: phoneSources,
  sites: "things opened without a word of what they are",
  unlisted: (sites) =>
    `a phone surface that opens ${sites} thing(s) its address doesn't name, not in ${ALLOWLIST_FILE}. Say what is open with useSpeakAbout (@some-ui/shared, #4724), so a note said there is about it`,
  raised: "More things opened unsaid: if each is about its page,",
  staleAlso: "(or is gone, or is no longer a phone surface)",
  counted: "phone surfaces open something they don't name",
}
