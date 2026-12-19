// WT1 (docs/monorepo-boundaries.md, "A tap that waits says so"): a phone
// control disabled while a tap waits on something we don't own sits in a
// file that says the wait with `<WaitingNotice>` (@some-ui/shared). Every
// other phone source that disables a control is listed in
// `scripts/waits.allowlist` at its exact count, under `Input:` (disabled for
// what the person has or hasn't entered, never for a wait) or
// `Grandfathered:` (it predates the rule, and only shrinks). A count, as HS3
// is (`stays-put.ts`, site-count.ts).
//
// A site, in a `.tsx`/`.jsx` phone source (`./phone-sources.ts`), is a JSX
// `disabled` attribute, on any element, in a file that renders no
// `<WaitingNotice>`. A file that renders one has no sites, and so has one
// whose `<IntentButton>` passes `wait` (C2456): the button renders the
// notice itself while it works. An `<IntentButton>` with no `wait` is one
// site where it is rendered, its own `disabled` included (one control,
// one site), whatever `<WaitingNotice>` its file renders (C2458): it goes
// gray while its intent works and says nothing. With `wait`, it is no site.
//
// Known blind spots, each the reviewer's (WT1's falsifier): whether a
// disabled control in a file that renders `<WaitingNotice>` is disabled for
// that wait; whether that notice ever says one (`waiting={null}`), or is
// shared's at all (matched by JSX name, so a local or aliased one counts);
// a `disabled` set by a spread or by a `NoticeAction`; a wait shown in
// another file than its control; and whether a handler's tap reaches a
// `callForeign` at all, which is a call graph across packages.
import type { JSXOpeningElement, Node } from "oxc-parser"

import { phoneSources } from "./phone-sources.ts"
import type { CountedCheck, CountViolation } from "./site-count.ts"
import { findCountViolations } from "./site-count.ts"
import { forEachChild, parseSource } from "./syntax.ts"

const ALLOWLIST_FILE = "scripts/waits.allowlist"

const REASON = /^#\s*(?:Input|Grandfathered|Unsaid):\s*\S/

/**
 * The groups that only shrink: `Grandfathered`, and `Unsaid` (C2458), the
 * files whose count rose above main's Grandfathered one when each
 * `<IntentButton>` with no `wait` began to count, each held apart, so
 * neither takes the other's entries.
 */
const RATCHETS: ReadonlyArray<string> = ["Grandfathered", "Unsaid"]

const JSX_SOURCE = /\.[jt]sx$/

const SAYS_THE_WAIT = "WaitingNotice"

/** The intent's button, which says its wait when given `wait`. */
const SAYS_WITH_WAIT = "IntentButton"

function has(opening: JSXOpeningElement, name: string): boolean {
  return opening.attributes.some(
    (property) =>
      property.type === "JSXAttribute" &&
      property.name.type === "JSXIdentifier" &&
      property.name.name === name
  )
}

/** Whether `opening` renders a wait said: a notice, or a button told to. */
function saysTheWait(opening: JSXOpeningElement): boolean {
  if (opening.name.type !== "JSXIdentifier") return false
  const { name } = opening.name
  return (
    name === SAYS_THE_WAIT || (name === SAYS_WITH_WAIT && has(opening, "wait"))
  )
}

/**
 * An `<IntentButton>` with no `wait`: it goes gray while its intent works
 * and says nothing over the screen, so it is a site where it is rendered
 * (C2458); its own `disabled` inside its file is not counted, since that
 * file says the wait for the call sites that pass `wait`.
 */
function graysUnsaid(opening: JSXOpeningElement): boolean {
  return isIntentButton(opening) && !has(opening, "wait")
}

function isIntentButton(opening: JSXOpeningElement): boolean {
  return (
    opening.name.type === "JSXIdentifier" &&
    opening.name.name === SAYS_WITH_WAIT
  )
}

function disables(opening: JSXOpeningElement): number {
  let found = 0
  for (const property of opening.attributes)
    if (
      property.type === "JSXAttribute" &&
      property.name.type === "JSXIdentifier" &&
      property.name.name === "disabled"
    )
      found += 1
  return found
}

/** How many controls `source` disables with no wait said; null if not JSX. */
export function waitSites(path: string, source: string): number | null {
  if (!JSX_SOURCE.test(path)) return null
  const found = { sites: 0, unsaid: 0, says: false }
  const visit = (node: Node): void => {
    if (node.type === "JSXOpeningElement") {
      if (saysTheWait(node)) found.says = true
      // An <IntentButton> is one control, one site: its own `disabled` is
      // not counted beside it (C2458).
      if (graysUnsaid(node)) found.unsaid += 1
      else if (!isIntentButton(node)) found.sites += disables(node)
    }
    forEachChild(node, visit)
  }
  visit(parseSource(path, source))
  return (found.says ? 0 : found.sites) + found.unsaid
}

/** Compares the sites found against the allowlist. */
export function findWaitViolations(
  actual: ReadonlyMap<string, number>,
  allowlist: string
): Array<CountViolation> {
  return findCountViolations(actual, allowlist, REASON, RATCHETS)
}

/** WT1 as `runCountedCheck` runs it (`scripts/check-waits.ts`). */
export const WAITS_CHECK: CountedCheck = {
  tag: "waits",
  id: "WT1",
  doc: "docs/monorepo-boundaries.md",
  allowlistFile: ALLOWLIST_FILE,
  reason: REASON,
  ratchets: RATCHETS,
  reasonLine: '"# Input: <what the person must enter first>"',
  reasonHint:
    "Say what the person must enter or choose before the control works, and why it never waits on a call.",
  count: waitSites,
  scope: phoneSources,
  sites: "disabled controls with no wait said",
  unlisted: (sites) =>
    `a phone surface that disables ${sites} control(s) and says no wait, not in ${ALLOWLIST_FILE}. A control that goes gray while a tap waits says so: render <WaitingNotice waiting={…}> (@some-ui/shared) with a Waiting from @some-ui/intent-kit (WT1)`,
  raised: "More disabled controls: if each waits on the person's input,",
  staleAlso:
    "(or is gone, or now says its wait, or is no longer a phone surface)",
  counted: "phone surfaces disable controls with no wait said",
}
