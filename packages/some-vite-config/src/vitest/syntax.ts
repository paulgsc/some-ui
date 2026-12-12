import type { Node, Program } from "oxc-parser"
import { parseSync, visitorKeys } from "oxc-parser"

// The parse the build's source readers share (`source-graph.ts`, and through
// it `audience/contract.ts`): oxc's, syntax only, with no types. The repo's
// lint checks keep their own beside their counts
// (packages/eslint/src/site-count.ts), since neither workspace sits above the
// other in the build graph.

/**
 * `text` parsed as the file `path` names (`.tsx` as TSX, `.js` with JSX). A
 * file oxc cannot parse throws, naming it: an empty program would read as a
 * file with no imports.
 */
export function parseSource(path: string, text: string): Program {
  const lang = /\.[cm]?js$/.test(path) ? "jsx" : undefined
  const { program, errors } = parseSync(path, text, {
    ...(lang === undefined ? {} : { lang }),
    astType: "ts",
  })
  if (errors.length > 0)
    throw new Error(
      `${path}: ${errors.map((error) => error.message).join("; ")}`
    )
  return program
}

/** Whether `value`, a field of a node, is itself a node. */
function isNode(value: unknown): value is Node {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string"
  )
}

/** Calls `visit` on each child of `node`, in source order. */
export function forEachChild(node: Node, visit: (child: Node) => void): void {
  for (const key of visitorKeys[node.type] ?? []) {
    const value: unknown = Reflect.get(node, key)
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) visit(item)
    } else if (isNode(value)) visit(value)
  }
}

/** A string literal's text, or a template's with no substitutions; else null. */
export function stringText(node: Node): string | null {
  if (node.type === "Literal" && typeof node.value === "string")
    return node.value
  if (node.type === "TemplateLiteral" && node.expressions.length === 0)
    return node.quasis[0]?.value.cooked ?? null
  return null
}

/** The 1-based line of `offset` (a UTF-16 index, as oxc gives) in `text`. */
export function lineOf(text: string, offset: number): number {
  let line = 1
  for (let index = text.indexOf("\n"); index !== -1 && index < offset;) {
    line += 1
    index = text.indexOf("\n", index + 1)
  }
  return line
}
