// The repository's one parse walk over its own source: oxc's parse, syntax
// only, with no types. It imports only oxc-parser, and the package exports it
// as source (`@some-ui/eslint-kit/syntax`), so anything run from source, the
// root's check scripts among them, loads it with no build.
import type { JSXAttributeItem, Node, Program } from "oxc-parser"
import { parseSync, visitorKeys } from "oxc-parser"

/**
 * Parsed with oxc, without types: syntax only. A `.js` file may hold JSX, as
 * the TypeScript compiler's JS kind allowed. A file oxc cannot parse throws,
 * naming it: a count of zero over an empty program would read as clean.
 */
export function parseSource(path: string, source: string): Program {
  const lang = /\.[cm]?js$/.test(path) ? "jsx" : undefined
  const { program, errors } = parseSync(path, source, {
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

/**
 * Calls `visit` on each child of `node`, in source order, by oxc's visitor
 * keys: what `ts.forEachChild` did for the TypeScript compiler's tree.
 */
export function forEachChild(node: Node, visit: (child: Node) => void): void {
  for (const key of visitorKeys[node.type] ?? []) {
    const value: unknown = Reflect.get(node, key)
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) visit(item)
    } else if (isNode(value)) visit(value)
  }
}

/** Whether `test` holds for `node` or anything under it; stops at the first. */
export function some(node: Node, test: (node: Node) => boolean): boolean {
  if (test(node)) return true
  let found = false
  forEachChild(node, (child) => {
    if (!found && some(child, test)) found = true
  })
  return found
}

/** `node` without the parentheses and type-only wrappers around it. */
export function unwrap(node: Node): Node {
  let current = node
  while (
    current.type === "ParenthesizedExpression" ||
    current.type === "TSAsExpression" ||
    current.type === "TSNonNullExpression" ||
    current.type === "TSSatisfiesExpression"
  )
    current = current.expression
  return current
}

/** A string literal's text, or a template's with no substitutions; else null. */
export function stringText(node: Node): string | null {
  if (node.type === "Literal" && typeof node.value === "string")
    return node.value
  if (node.type === "TemplateLiteral" && node.expressions.length === 0)
    return node.quasis[0]?.value.cooked ?? null
  return null
}

/**
 * The text of the JSX attribute `name` (`role="alert"`, `role={"alert"}`,
 * `` role={`alert`} ``), or null when it is absent, bare, or not a string.
 */
export function jsxAttributeText(
  attributes: ReadonlyArray<JSXAttributeItem>,
  name: string
): string | null {
  for (const property of attributes) {
    if (
      property.type !== "JSXAttribute" ||
      property.name.type !== "JSXIdentifier" ||
      property.name.name !== name
    )
      continue
    const value = property.value
    if (value === null) return null
    if (value.type === "Literal") return value.value
    const inner =
      value.type === "JSXExpressionContainer" &&
      value.expression.type !== "JSXEmptyExpression"
        ? unwrap(value.expression)
        : null
    const text = inner === null ? null : stringText(inner)
    if (text !== null) return text
  }
  return null
}

/**
 * The 1-based line of `offset` (a UTF-16 index, as oxc gives) in `text`,
 * counting the line breaks TypeScript counted: CRLF, CR, LF, U+2028, U+2029.
 */
export function lineOf(text: string, offset: number): number {
  return text.slice(0, offset).split(/\r\n|[\r\n\u2028\u2029]/).length
}
