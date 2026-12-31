/**
 * Reads the config the web image's nginx runs, for the tests that check it: no
 * nginx binary, no Docker. A tiny block parser (comments, quotes, braces; not
 * general nginx), because a substring match cannot tell a directive in a
 * comment or the wrong block from the real thing. No app code imports it.
 */

import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/** apps/www/src/lib/nginx-conf -> the repository root. */
const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../.."
)

export type Block = {
  /** The text before `{`, whitespace collapsed; "" for the top level. */
  readonly head: string
  /** Each `...;` directly inside, whitespace collapsed, `;` dropped. */
  readonly directives: Array<string>
  readonly children: Array<Block>
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

/**
 * Parses nginx config text into nested blocks. Understands `#` comments
 * (only where a token starts, as nginx does), single and double quotes, and
 * `${name}` references; throws on an unterminated quote or unbalanced braces.
 */
export function parseNginx(source: string, label: string): Block {
  const root: Block = { head: "", directives: [], children: [] }
  const parents: Array<Block> = []
  let current = root
  let token = ""
  let i = 0

  while (i < source.length) {
    const ch = source.charAt(i)
    if (ch === '"' || ch === "'") {
      let end = i + 1
      while (end < source.length && source.charAt(end) !== ch) {
        end += source.charAt(end) === "\\" ? 2 : 1
      }
      if (end >= source.length) {
        throw new Error(`${label}: unterminated ${ch} quote near "${token}"`)
      }
      token += source.slice(i, end + 1)
      i = end + 1
    } else if (ch === "$" && source.charAt(i + 1) === "{") {
      const end = source.indexOf("}", i)
      if (end === -1) throw new Error(`${label}: unterminated "\${" reference`)
      token += source.slice(i, end + 1)
      i = end + 1
    } else if (ch === "#" && (token === "" || /\s$/.test(token))) {
      const end = source.indexOf("\n", i)
      i = end === -1 ? source.length : end
    } else if (ch === ";") {
      current.directives.push(collapse(token))
      token = ""
      i += 1
    } else if (ch === "{") {
      const child: Block = {
        head: collapse(token),
        directives: [],
        children: [],
      }
      current.children.push(child)
      parents.push(current)
      current = child
      token = ""
      i += 1
    } else if (ch === "}") {
      const parent = parents.pop()
      if (parent === undefined) {
        throw new Error(`${label}: "}" with no open block`)
      }
      current = parent
      token = ""
      i += 1
    } else {
      token += ch
      i += 1
    }
  }

  if (parents.length > 0) {
    throw new Error(`${label}: ${parents.length} block(s) never closed`)
  }
  if (collapse(token) !== "") {
    throw new Error(`${label}: trailing text with no ";": "${collapse(token)}"`)
  }
  return root
}

export function walk(block: Block): Array<Block> {
  return [block, ...block.children.flatMap(walk)]
}

export function describeBlock(block: Block): string {
  const listen = block.directives.find((d) => d.startsWith("listen "))
  return `\`${block.head === "" ? "(top level)" : block.head}\`${
    listen === undefined ? "" : ` (${listen})`
  }`
}

export function readRepoFile(path: string): string {
  const text = readFileSync(resolve(REPO_ROOT, path), "utf8")
  // A wrong REPO_ROOT or an emptied file would otherwise leave every check
  // of it with nothing to look at.
  if (text.trim() === "") throw new Error(`${path} was read but is empty`)
  return text
}

export function serversOf(root: Block): Array<Block> {
  return walk(root).filter((block) => block.head === "server")
}
