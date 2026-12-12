// SN1 (docs/monorepo-boundaries.md, "Inside a React package"): a snapshot
// store tells its readers of a change through core-utils' `createListeners`
// (`packages/core-utils/src/lib/listeners.ts`), which tells every listener
// even when one throws. Every other hand-written listener set is listed in
// `scripts/listener-sets.allowlist` at its file's exact count, under
// `Apart:` (why this file cannot use the owner) or `Grandfathered:` (it
// predates SN1, and only shrinks). A count, as R1, F1 and HS3 are
// (site-count.ts): 109 sets were written by hand when it landed, too many to
// move in one change (three moved, 106 are listed), and the count stops the
// next one (#2112).
//
// A site is `new Set<() => void>(…)`: a `Set` constructed with one type
// argument, a function type that takes nothing and returns `void`.
//
// Known blind spots, each the reviewer's: a set typed through an alias
// (`new Set<Listener>()`), an untyped `new Set()` later filled with
// callbacks, an array or a `Map` of listeners, and a listener type that takes
// an argument (`Set<(value: T) => void>`), which is an event bus rather than
// a snapshot store's notify.
import type { Node, TSType } from "oxc-parser"

import type { CountedCheck } from "./site-count.ts"
import { forEachChild, parseSource } from "./site-count.ts"

const ALLOWLIST_FILE = "scripts/listener-sets.allowlist"

const REASON = /^#\s*(?:Owner|Apart|Grandfathered):\s*\S/

/** `() => void`: a function type with no parameters that returns `void`. */
function isNotifyType(node: TSType): boolean {
  return (
    node.type === "TSFunctionType" &&
    node.params.length === 0 &&
    (node.typeParameters?.params.length ?? 0) === 0 &&
    node.returnType.typeAnnotation.type === "TSVoidKeyword"
  )
}

/** How many `new Set<() => void>()` sets `source` constructs. */
export function listenerSetSites(path: string, source: string): number {
  let sites = 0
  const visit = (node: Node): void => {
    if (
      node.type === "NewExpression" &&
      node.callee.type === "Identifier" &&
      node.callee.name === "Set" &&
      node.typeArguments?.params.length === 1 &&
      isNotifyType(node.typeArguments.params[0]!)
    )
      sites += 1
    forEachChild(node, visit)
  }
  visit(parseSource(path, source))
  return sites
}

/** SN1 as `runCountedCheck` runs it (`scripts/check-listener-sets.ts`). */
export const LISTENER_SETS_CHECK: CountedCheck = {
  tag: "listener-sets",
  id: "SN1",
  allowlistFile: ALLOWLIST_FILE,
  reason: REASON,
  reasonLine: '"# Apart: <why this file cannot use createListeners>"',
  reasonHint:
    "Say why the file cannot depend on @some-ui/core-utils (it bundles on its own, or sits below core-utils in the build graph).",
  count: listenerSetSites,
  sites: "hand-written listener sets",
  unlisted: (sites) =>
    `${sites} hand-written listener set(s), not in ${ALLOWLIST_FILE}. Tell a store's readers through createListeners() (@some-ui/core-utils), which tells every listener even when one throws`,
  raised: "More hand-written listener sets: if createListeners cannot serve,",
  staleAlso: "(or is gone)",
  counted: "files hand-write listener sets",
}
