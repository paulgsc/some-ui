/**
 * A passage copied out of a source's page (RR39, C2751), as a ticket's real
 * code is copied from its commit: the model names where it starts and ends,
 * and code takes everything between, as the blocks the phone draws. So no word of a passage is
 * ever the model's, and none is left out of the middle.
 *
 * It takes whole blocks (a paragraph, a list item, a code block), from the
 * one whose words start as named to the one whose words end as named, and
 * only from the section its link opens on. A page's own marks (a rule's
 * label, a footnote's number, a snippet's hidden lines) are not its words,
 * nor is what a browser never draws; and a picture is said to be there. The
 * page is only read.
 */
import type { PassageBlock } from "@rust-rounds/lib/formats/chapter"
import { UNDRAWN } from "@some-ui/core-utils"

/** Where a passage starts and ends, by the page's own words there. */
export type Span = { readonly from: string; readonly to: string }

export type Copied =
  | { readonly ok: true; readonly passage: ReadonlyArray<PassageBlock> }
  | { readonly ok: false; readonly why: string }

/** One block of a page: its element, its words, and what it is drawn as. */
type Block = {
  readonly el: Element
  readonly words: string
  readonly drawn: ReadonlyArray<PassageBlock>
}

/** What mdBook, rustdoc, arXiv, the TypeScript Handbook and Learn Node.js draw around a page's words. */
const ASIDES = [
  ...UNDRAWN,
  "button",
  "nav",
  ".boring",
  ".rule",
  ".test-link",
  ".tests-popup",
  ".tooltip",
  ".doc-anchor",
  ".rightside",
  ".src",
  ".since",
  ".hideme",
  ".footnote-reference",
  "sup[id^='fnref']",
  // The Reference's railroad drawing of a grammar, hidden until asked for.
  ".grammar-railroad",
  ".grammar-hidden",
  // arXiv's "Abstract:".
  ".descriptor",
  // The TypeScript Handbook's name for a snippet's language, its "Try" link,
  // an error's bare number, and the copy of an error kept behind the one shown.
  "pre .language-id",
  "pre .playground-link",
  "pre .error .code",
  "pre .error-behind",
  // What Learn Node.js puts under a snippet: its language and a copy button.
  "[class$='_footer']",
].join(",")

/** The elements that are one block whole, whatever they hold. */
const BLOCKS = "h1,h2,h3,h4,h5,h6,p,pre,li,tr,dt,dd,blockquote"

/** `Node.TEXT_NODE`. */
const TEXT = 3

/** `Node.DOCUMENT_POSITION_FOLLOWING`. */
const FOLLOWING = 4

const HEADING = /^H[1-6]$/

/** Words as they are matched: one space between, no backticks, one shape of quotation mark. */
const plain = (text: string): string =>
  text
    .replace(/`/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()

const isElement = (node: Node): node is Element => node.nodeType === 1

/** `node`'s children that are its words, or hold some: no comment, and nothing the page draws around them. */
const childrenOf = (node: Node): Array<Node> =>
  [...node.childNodes].filter((child) =>
    isElement(child) ? !child.matches(ASIDES) : child.nodeType === TEXT
  )

/** A line of the TypeScript Handbook's code, or a type or an error it shows under one: a box of its own, with no newline in it. */
const LINE = "pre div.line, pre .meta-line, pre .error"

/** The text a reader sees in `node`, as it is spaced there. */
function textOf(node: Node): string {
  if (node.nodeType === TEXT) return node.nodeValue ?? ""
  const text = childrenOf(node).map(textOf).join("")
  return isElement(node) && node.matches(LINE) ? `${text.trimEnd()}\n` : text
}

/** What is raised or lowered, in brackets when it is more than one term: `2^(n − 1)`. */
const grouped = (inner: string): string =>
  /^\w*$/.test(inner.trim()) ? inner.trim() : `(${inner.trim()})`

/** A node's words as the phone draws them: code in backticks, a power as `2^29`. */
function inline(node: Node): string {
  if (!isElement(node)) return textOf(node)
  const inner = childrenOf(node).map(inline).join("")
  if (node.tagName === "CODE")
    return inner.includes("`") ? inner : `\`${inner}\``
  if (node.tagName === "SUP") return `^${grouped(inner)}`
  if (node.tagName === "SUB") return `_${grouped(inner)}`
  if (node.tagName === "BR") return " "
  if (node.tagName === "IMG") {
    const alt = node.getAttribute("alt") ?? ""
    return alt === "" ? "(A picture)" : `(A picture: ${alt})`
  }
  return inner
}

const lineOf = (nodes: ReadonlyArray<Node>): string =>
  nodes.map(inline).join("").replace(/\s+/g, " ").trim()

/** A list item's own mark: its number in a numbered list. */
function markOf(item: Element): string {
  const list = item.parentElement
  if (list?.tagName !== "OL") return "•"
  const at = [...list.children].indexOf(item)
  return `${Number(list.getAttribute("start") ?? "1") + at}.`
}

/** What a whole block is drawn as, the blocks inside it a step further in. */
function drawnOf(el: Element, depth: number): Array<PassageBlock> {
  if (el.tagName === "PRE") {
    const code = textOf(el).replace(/^\n+|\s+$/g, "")
    return code === "" ? [] : [{ kind: "code", code, depth }]
  }
  if (el.tagName === "TR") {
    const cells = childrenOf(el)
      .filter(isElement)
      .map((cell) => lineOf([cell]))
    // A blank cell keeps its place, so none after it reads as its column's.
    const text = cells.map((cell) => (cell === "" ? "(blank)" : cell))
    return cells.every((cell) => cell === "")
      ? []
      : [{ kind: "text", text: text.join(" · "), depth }]
  }
  if (el.tagName === "BLOCKQUOTE") return insideOf(el, depth + 1)
  if (el.tagName !== "LI") return insideOf(el, depth)
  const [first, ...rest] = insideOf(el, depth + 1)
  const mark = markOf(el)
  return first?.kind === "text"
    ? [{ kind: "item", mark, text: first.text, depth }, ...rest]
    : [
        { kind: "item", mark, text: "", depth },
        ...(first === undefined ? [] : [first]),
        ...rest,
      ]
}

const insideOf = (el: Element, depth: number): Array<PassageBlock> =>
  blocksIn(el, depth).flatMap((block) => block.drawn)

/** A whole block's words: those of the blocks inside it, or a row's cells, kept apart. */
function wordsOf(el: Element): string {
  if (el.tagName === "TR") return plain(childrenOf(el).map(textOf).join(" "))
  return el.querySelector(BLOCKS) === null
    ? plain(textOf(el))
    : plain(
        blocksIn(el)
          .map((block) => block.words)
          .join(" ")
      )
}

/** The blocks of `el` in order: none of its words left out, and a picture said to be there. */
function blocksIn(el: Element, depth = 0): Array<Block> {
  const blocks: Array<Block> = []
  let loose: Array<Node> = []
  const settle = (): void => {
    const text = lineOf(loose)
    if (text !== "")
      blocks.push({
        el,
        words: plain(loose.map(textOf).join("")),
        drawn: [{ kind: "text", text, depth }],
      })
    loose = []
  }
  for (const node of childrenOf(el)) {
    const whole = isElement(node) && node.matches(BLOCKS)
    if (!isElement(node) || (!whole && node.querySelector(BLOCKS) === null)) {
      loose.push(node)
      continue
    }
    settle()
    if (whole)
      blocks.push({
        el: node,
        words: wordsOf(node),
        drawn: drawnOf(node, depth),
      })
    else blocks.push(...blocksIn(node, depth))
  }
  settle()
  return blocks.filter(({ drawn }) => drawn.length > 0)
}

/** Whether `el` is a heading a link can open on. */
const isAddressed = (el: Element): boolean =>
  HEADING.test(el.tagName) &&
  (el.id !== "" || el.parentElement?.matches("section[id]") === true)

/** The element `anchor` names, as an `id` may spell it: rustdoc's are percent-encoded, mdBook's are not. */
function anchored(doc: Document, anchor: string): Element | null {
  const raw = doc.getElementById(anchor)
  if (raw !== null) return raw
  try {
    return doc.getElementById(decodeURIComponent(anchor))
  } catch {
    return null
  }
}

/**
 * The blocks `url` opens on, to the next heading; or null when it names an
 * anchor the page hasn't. With none, the page's own opening. One heading
 * before any words is the section's own.
 */
function sectionOf(doc: Document, url: string): Array<Block> | null {
  const anchor = url.split("#")[1] ?? ""
  const start = anchor === "" ? null : anchored(doc, anchor)
  if (anchor !== "" && start === null) return null
  const section: Array<Block> = []
  let reached = start === null
  let opened = false
  for (const block of blocksIn(doc.querySelector("main") ?? doc.body)) {
    reached ||=
      start === block.el ||
      ((start?.compareDocumentPosition(block.el) ?? 0) & FOLLOWING) !== 0
    if (!reached) continue
    if (isAddressed(block.el)) {
      if (opened || section.length > 0) break
      opened = true
      continue
    }
    section.push(block)
  }
  return section
}

/** Why no block starts, or ends, as named: `words` may sit inside one. */
function unnamed(
  blocks: ReadonlyArray<Block>,
  words: string,
  said: string,
  verb: "starts" | "ends"
): Copied {
  const holder =
    words === "" ? undefined : blocks.find((b) => b.words.includes(words))
  return {
    ok: false,
    why:
      holder === undefined
        ? `no paragraph, list item or code block there ${verb} with "${said}"`
        : `"${said}" is inside the one that starts "${holder.words.split(" ").slice(0, 8).join(" ")}", which a passage takes whole; name where that one ${verb}`,
  }
}

/** The passage `span` names in the section of `doc` that `url` opens on. */
export function copyPassage(doc: Document, url: string, span: Span): Copied {
  const section = sectionOf(doc, url)
  if (section === null)
    return {
      ok: false,
      why: `the page has no #${url.split("#")[1] ?? ""}; link a heading that is there`,
    }
  const from = plain(span.from)
  const to = plain(span.to)
  const starts =
    from === "" ? [] : section.filter((block) => block.words.startsWith(from))
  const [first] = starts
  if (first === undefined) return unnamed(section, from, span.from, "starts")
  if (starts.length > 1)
    return {
      ok: false,
      why: `${starts.length} places there start with "${span.from}"; give more of its words, or start elsewhere`,
    }
  const rest = section.slice(section.indexOf(first))
  const ends = to === "" ? [] : rest.filter((block) => block.words.endsWith(to))
  const [last] = ends
  if (last === undefined) return unnamed(rest, to, span.to, "ends")
  if (ends.length > 1)
    return {
      ok: false,
      why: `${ends.length} places from there on end with "${span.to}"; give more of its words, or end elsewhere`,
    }
  return {
    ok: true,
    passage: rest
      .slice(0, rest.indexOf(last) + 1)
      .flatMap((block) => block.drawn),
  }
}
