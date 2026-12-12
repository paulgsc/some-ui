// F1 (docs/monorepo-boundaries.md, "A port translates: the foreign
// boundary"): every wait on an API this codebase does not own goes through
// `callForeign` (`@some-ui/intent-kit`), or is listed in
// `scripts/foreign-boundary.allowlist` at its file's exact count. A count,
// like R1, for the reason the doc gives.
//
// What is foreign: whatever is imported from a native plugin
// (`@capacitor/*`, `@capacitor-community/*`), statically or by `import()`,
// and the browser's `navigator` and `Notification`. A variable initialized
// from a foreign value is foreign too (`const db = await sqlite.open()`,
// `const listening = Plugin.start()`), followed within the file. `fetch` is
// not: `file_host` has its own boundary (`apps/www/src/lib/intent/errors.ts`
// and the client's deadline), and the intent lint covers handlers.
//
// What is a site: an `await`, a `for await`, or a `.then`/`.catch`/
// `.finally` call, on a value that comes from a foreign API: a foreign name,
// a member of one, or what calling or constructing one returns
// (`await navigator.clipboard.writeText(t)`, `await listening`,
// `Plugin.stop().catch(...)`), through `Promise.all([...])`, `?:`, `??`,
// `||` and `&&`. Only where the value comes from counts: `await
// post(subscription)` waits on `post`, ours, even when it is handed a
// foreign value. Awaiting `import("@capacitor/…")` itself loads
// our own bundle, so it is not a site, though what it yields is foreign.
// The body of the `start` function written inline in a `callForeign({...})`
// imported from `@some-ui/intent-kit` (under any local name) is bounded, so
// not a site. Its other arguments run before the boundary does, so they count.
//
// Known blind spots, each the reviewer's rather than this count's:
// - a callback API wrapped in a hand-made `new Promise` (Web Speech,
//   IndexedDB, `MediaRecorder` events): no foreign promise is awaited;
// - a fire-and-forget call (`void Plugin.speak()`), as in R1;
// - a foreign value reached only through a function of ours (`const f =
//   () => navigator.x(); await f()`, counted inside `f` only if `f` itself
//   waits), or an assignment rather than a declaration;
// - a local variable that shadows a foreign name is still counted (an
//   over-count shows up in the diff, which is the safe direction).
//
// Exact match, both ways, as in R1: a count that falls must be lowered in
// the same change, so the pin always says what is there.
import type {
  BindingPattern,
  CallExpression,
  Expression,
  Node,
  ObjectPropertyKind,
  Program,
  VariableDeclarator,
} from "oxc-parser"

import type { CountedCheck, CountViolation } from "./site-count.ts"
import {
  assertNever,
  describeCountViolation,
  findCountViolations,
  PROMISE_CHAIN,
} from "./site-count.ts"
import { forEachChild, parseSource, stringText, unwrap } from "./syntax.ts"

const ALLOWLIST_FILE = "scripts/foreign-boundary.allowlist"

const FOREIGN_MODULE = /^@capacitor(?:-community)?\//
const FOREIGN_GLOBALS: ReadonlySet<string> = new Set([
  "navigator",
  "Notification",
])
const BOUNDARY_MODULE = "@some-ui/intent-kit"
const BOUNDARY_EXPORT = "callForeign"
const REASON = /^#\s*(?:Unbounded|Grandfathered):\s*\S/

function isForeignImport(node: Node): boolean {
  if (node.type !== "ImportExpression") return false
  const specifier = stringText(node.source)
  return specifier !== null && FOREIGN_MODULE.test(specifier)
}

const COMBINATORS = new Set(["all", "allSettled", "any", "race"])

/** `name.property`, not computed: the property's name, else null. */
function memberName(node: Node): string | null {
  return node.type === "MemberExpression" &&
    !node.computed &&
    node.property.type === "Identifier"
    ? node.property.name
    : null
}

/** `Promise.all(...)` and its siblings: waits on what they are handed. */
function isCombinator(callee: Node): boolean {
  const name = memberName(callee)
  return (
    name !== null &&
    callee.type === "MemberExpression" &&
    callee.object.type === "Identifier" &&
    callee.object.name === "Promise" &&
    COMBINATORS.has(name)
  )
}

/**
 * Whether the value `node` evaluates to comes from a foreign API: a foreign
 * name, a member of one, what calling or constructing one returns, or a
 * foreign `import()`. Follows where a value comes from, not what it is
 * handed, so `await post(subscription)` waits on `post`, ours, even when
 * `subscription` is foreign; `Promise.all([...])` waits on its elements.
 */
function fromForeign(node: Node, foreign: ReadonlySet<string>): boolean {
  // A spread argument (`Promise.all(...waits)`) is not followed.
  if (node.type === "SpreadElement") return false
  const value = unwrap(node)
  if (isForeignImport(value)) return true
  if (value.type === "Identifier") return foreign.has(value.name)
  // `a?.b()`: oxc wraps an optional chain; the compiler's tree did not.
  if (value.type === "ChainExpression")
    return fromForeign(value.expression, foreign)
  if (value.type === "MemberExpression")
    return fromForeign(value.object, foreign)
  if (value.type === "NewExpression") return fromForeign(value.callee, foreign)
  if (value.type === "AwaitExpression")
    return fromForeign(value.argument, foreign)
  if (value.type === "CallExpression")
    return isCombinator(value.callee)
      ? value.arguments.some((argument) => fromForeign(argument, foreign))
      : fromForeign(value.callee, foreign)
  if (value.type === "ArrayExpression")
    return value.elements.some(
      (element) =>
        element !== null &&
        fromForeign(
          element.type === "SpreadElement" ? element.argument : element,
          foreign
        )
    )
  if (value.type === "ConditionalExpression")
    return (
      fromForeign(value.consequent, foreign) ||
      fromForeign(value.alternate, foreign)
    )
  if (value.type === "LogicalExpression")
    return fromForeign(value.left, foreign) || fromForeign(value.right, foreign)
  return false
}

/** Every name a binding pattern declares. */
function boundNames(name: BindingPattern): Array<string> {
  switch (name.type) {
    case "Identifier": {
      return [name.name]
    }
    case "AssignmentPattern": {
      return boundNames(name.left)
    }
    case "ArrayPattern": {
      return name.elements.flatMap((element) =>
        element === null
          ? []
          : boundNames(
              element.type === "RestElement" ? element.argument : element
            )
      )
    }
    case "ObjectPattern": {
      return name.properties.flatMap((property) =>
        boundNames(
          property.type === "RestElement" ? property.argument : property.value
        )
      )
    }
    default: {
      return assertNever(name)
    }
  }
}

function foreignNames(file: Program): Set<string> {
  const foreign = new Set<string>()
  const declared = new Set<string>()
  const declarations: Array<VariableDeclarator> = []
  const visit = (node: Node): void => {
    if (node.type === "ImportDeclaration" && node.importKind !== "type") {
      const names: Array<string> = []
      for (const specifier of node.specifiers)
        if (
          specifier.type !== "ImportSpecifier" ||
          specifier.importKind !== "type"
        )
          names.push(specifier.local.name)
      for (const name of names) declared.add(name)
      if (FOREIGN_MODULE.test(node.source.value))
        for (const name of names) foreign.add(name)
    }
    if (node.type === "VariableDeclarator") {
      declarations.push(node)
      for (const name of boundNames(node.id)) declared.add(name)
    }
    // `catch (navigator)`: the compiler's tree made the binding a variable
    // declaration, so it counted as declared there too.
    if (node.type === "CatchClause" && node.param !== null)
      for (const name of boundNames(node.param)) declared.add(name)
    forEachChild(node, visit)
  }
  visit(file)
  // A file that declares `navigator` itself is not using the browser's.
  for (const global of FOREIGN_GLOBALS)
    if (!declared.has(global)) foreign.add(global)
  // Followed to a fixpoint: `const sqlite = new SQLiteConnection(Plugin)`,
  // then `const db = await sqlite.open()`.
  let grew = true
  while (grew) {
    grew = false
    for (const declaration of declarations) {
      if (declaration.init === null || !fromForeign(declaration.init, foreign))
        continue
      for (const name of boundNames(declaration.id)) {
        if (foreign.has(name)) continue
        foreign.add(name)
        grew = true
      }
    }
  }
  return foreign
}

/** The local names `callForeign` is imported under, and namespace imports. */
function boundaryNames(file: Program): {
  direct: Set<string>
  namespaces: Set<string>
} {
  const direct = new Set<string>()
  const namespaces = new Set<string>()
  for (const statement of file.body) {
    if (
      statement.type !== "ImportDeclaration" ||
      statement.source.value !== BOUNDARY_MODULE
    )
      continue
    for (const specifier of statement.specifiers) {
      if (specifier.type === "ImportNamespaceSpecifier")
        namespaces.add(specifier.local.name)
      else if (
        specifier.type === "ImportSpecifier" &&
        (specifier.imported.type === "Identifier"
          ? specifier.imported.name
          : specifier.imported.value) === BOUNDARY_EXPORT
      )
        direct.add(specifier.local.name)
    }
  }
  return { direct, namespaces }
}

function isBoundaryCall(
  node: Node,
  names: ReturnType<typeof boundaryNames>
): node is CallExpression {
  if (node.type !== "CallExpression") return false
  const callee = node.callee
  if (callee.type === "Identifier") return names.direct.has(callee.name)
  return (
    memberName(callee) === BOUNDARY_EXPORT &&
    callee.type === "MemberExpression" &&
    callee.object.type === "Identifier" &&
    names.namespaces.has(callee.object.name)
  )
}

/**
 * The `start` callback written inline in a boundary call's options: the only
 * code `callForeign` runs under its deadline. Its other arguments are
 * evaluated before the boundary exists (`start: await Plugin.make()` waits
 * unbounded), so they are counted like any other code.
 */
function boundedStart(node: ObjectPropertyKind): boolean {
  if (
    node.type !== "Property" ||
    node.kind !== "init" ||
    node.computed ||
    node.shorthand ||
    node.key.type !== "Identifier" ||
    node.key.name !== "start"
  )
    return false
  if (node.method) return true
  const value = unwrap(node.value)
  return (
    value.type === "ArrowFunctionExpression" ||
    value.type === "FunctionExpression"
  )
}

/** What a site waits on, or null when `node` is not a site. */
function awaited(node: Node): Expression | null {
  if (node.type === "AwaitExpression") return node.argument
  if (node.type === "ForOfStatement" && node.await) return node.right
  if (
    node.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    PROMISE_CHAIN.has(memberName(node.callee) ?? "")
  )
    return node.callee.object
  return null
}

/** How many unbounded waits on a foreign API `source` has. */
export function foreignSites(path: string, source: string): number {
  const file = parseSource(path, source)
  const foreign = foreignNames(file)
  const boundary = boundaryNames(file)
  let sites = 0
  const visit = (node: Node): void => {
    if (isBoundaryCall(node, boundary)) {
      visit(node.callee)
      for (const argument of node.arguments) {
        if (argument.type !== "ObjectExpression") visit(argument)
        else
          for (const property of argument.properties)
            if (!boundedStart(property)) visit(property)
      }
      return
    }
    const operand = awaited(node)
    if (
      operand !== null &&
      !isForeignImport(unwrap(operand)) &&
      fromForeign(operand, foreign)
    )
      sites += 1
    forEachChild(node, visit)
  }
  visit(file)
  return sites
}

export type ForeignBoundaryViolation = CountViolation

export function findForeignBoundaryViolations(
  actual: ReadonlyMap<string, number>,
  allowlist: string
): Array<ForeignBoundaryViolation> {
  return findCountViolations(actual, allowlist, REASON)
}

/** F1 as `runCountedCheck` runs it (`scripts/check-foreign-boundary.ts`). */
export const FOREIGN_BOUNDARY_CHECK: CountedCheck = {
  tag: "foreign-boundary",
  id: "F1",
  allowlistFile: ALLOWLIST_FILE,
  reason: REASON,
  reasonLine: '"# Unbounded: <why>"',
  reasonHint:
    "Say why this wait on a foreign API needs no deadline, no classified failure and no report.",
  count: foreignSites,
  sites: "unbounded foreign waits",
  unlisted: (sites) =>
    `${sites} wait(s) on a foreign API (a native plugin, navigator, Notification) outside callForeign. Run it through callForeign from @some-ui/intent-kit (docs/monorepo-boundaries.md, F1)`,
  raised: "A new one goes through callForeign; if it truly needs no boundary,",
  staleAlso: "(or is gone)",
  counted: "files wait on a foreign API outside callForeign",
}

export function describeForeignBoundaryViolation(
  v: ForeignBoundaryViolation
): string {
  return describeCountViolation(FOREIGN_BOUNDARY_CHECK, v)
}
