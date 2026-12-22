/**
 * A passage copied out of a source's page (RR39, C2751), as a ticket's real
 * code is copied from its commit: the model names where it starts and ends,
 * and code takes everything between, as Markdown. So no word of a passage is
 * ever the model's, and none is left out of the middle.
 *
 * It takes whole blocks (a paragraph, a list item, a code block), from the
 * one whose words start as named to the one whose words end as named, and
 * only from the section its link opens on. A page's own marks (a rule's
 * label, a footnote's number, a snippet's hidden lines) are not its words.
 */

/** Where a passage starts and ends, by the page's own words there. */
export type Span = { readonly from: string; readonly to: string }

export type Copied =
  | { readonly ok: true; readonly markdown: string }
  | { readonly ok: false; readonly why: string }

/** One block of a page: its element, its words, and its Markdown. */
type Block = {
  readonly el: Element
  readonly words: string
  readonly markdown: string
}

/** What mdBook and rustdoc draw around a page's words. */
const ASIDES = [
  "script",
  "style",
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

/** `text` as code, fenced by more backticks than it holds. */
const inlineCode = (text: string): string => {
  const words = text.replace(/\s+/g, " ")
  return words.includes("`") ? `\`\` ${words} \`\`` : `\`${words}\``
}

type Inline = (el: Element, inner: () => string) => string

const asWritten: Inline = (_, inner) => inner()
const slanted: Inline = (_, inner) => `*${inner().trim()}*`
const heavy: Inline = (_, inner) => `**${inner().trim()}**`

/** The elements that mean something on a line; any other is its words. */
const INLINE: Readonly<Record<string, Inline | undefined>> = {
  CODE: (el) => inlineCode(el.textContent),
  EM: slanted,
  I: slanted,
  STRONG: heavy,
  B: heavy,
  SUP: (_, inner) => `^${inner()}`,
  SUB: (_, inner) => `\\_${inner()}`,
  BR: () => " ",
  IMG: (el) => `(a picture: ${el.getAttribute("alt") ?? "not described"})`,
}

/** What a node says on a line of Markdown. */
function inline(node: Node): string {
  if (!isElement(node))
    return node.nodeType === TEXT
      ? (node.nodeValue ?? "")
          .replace(/\s+/g, " ")
          .replace(/[\\`*_<>[\]#~|]/g, "\\$&")
      : ""
  const inner = (): string => [...node.childNodes].map(inline).join("")
  return (INLINE[node.tagName] ?? asWritten)(node, inner)
}

const indented = (text: string, by: string): string =>
  text.replace(/\n(?=[^\n])/g, `\n${by}`)

/** A list item's own mark: its number in a numbered list. */
function markOf(item: Element): string {
  const list = item.parentElement
  if (list?.tagName !== "OL") return "- "
  const at = [...list.children].indexOf(item)
  return `${Number(list.getAttribute("start") ?? "1") + at}. `
}

type AsBlock = (el: Element) => string

const headed: AsBlock = (el) => `**${flow(el)}**`

/** The blocks Markdown marks; any other is its own flow. */
const MARKED: Readonly<Record<string, AsBlock | undefined>> = {
  PRE: (el) => {
    const fence = el.textContent.includes("```") ? "````" : "```"
    return `${fence}\n${el.textContent.replace(/\s+$/, "")}\n${fence}`
  },
  LI: (el) => {
    const mark = markOf(el)
    return `${mark}${indented(flow(el), " ".repeat(mark.length))}`
  },
  TR: (el) => [...el.children].map((cell) => flow(cell)).join(" · "),
  BLOCKQUOTE: (el) => flow(el).replace(/^/gm, "> ").replace(/ +$/gm, ""),
  H1: headed,
  H2: headed,
  H3: headed,
  H4: headed,
  H5: headed,
  H6: headed,
}

/** A block as Markdown, the blocks inside it included. */
const blockMarkdown = (el: Element): string => (MARKED[el.tagName] ?? flow)(el)

/** Everything in `el`, its loose words as paragraphs between its blocks. */
function flow(el: Element): string {
  return blocksIn(el)
    .map((block) => block.markdown)
    .join("\n\n")
}

/** The blocks of `el` in order, none of its words left out. */
function blocksIn(el: Element): Array<Block> {
  const blocks: Array<Block> = []
  let loose: Array<Node> = []
  const settle = (): void => {
    const markdown = loose.map(inline).join("").trim()
    if (markdown !== "")
      blocks.push({
        el,
        words: plain(loose.map((node) => node.textContent ?? "").join("")),
        markdown,
      })
    loose = []
  }
  for (const node of el.childNodes) {
    if (!isElement(node) && node.nodeType !== TEXT) continue
    const whole = isElement(node) && node.matches(BLOCKS)
    if (!isElement(node) || (!whole && node.querySelector(BLOCKS) === null)) {
      loose.push(node)
      continue
    }
    settle()
    if (whole)
      blocks.push({
        el: node,
        words: plain(node.textContent),
        markdown: blockMarkdown(node),
      })
    else blocks.push(...blocksIn(node))
  }
  settle()
  return blocks.filter((block) => block.words !== "")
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
 * anchor the page hasn't. With none, the page's own opening. A heading before
 * any words is the section's own.
 */
function sectionOf(doc: Document, url: string): Array<Block> | null {
  const anchor = url.split("#")[1] ?? ""
  const start = anchor === "" ? null : anchored(doc, anchor)
  if (anchor !== "" && start === null) return null
  // A rule's anchor is on its label, so mark what follows it before labels go.
  const after = new Set(
    [...doc.querySelectorAll("*")].filter(
      (el) =>
        start === null ||
        start === el ||
        (start.compareDocumentPosition(el) & FOLLOWING) !== 0
    )
  )
  doc.querySelectorAll(ASIDES).forEach((aside) => aside.remove())
  const section: Array<Block> = []
  let reached = false
  for (const block of blocksIn(doc.querySelector("main") ?? doc.body)) {
    reached ||= after.has(block.el)
    if (!reached) continue
    if (isAddressed(block.el)) {
      if (section.length > 0) break
      continue
    }
    section.push(block)
  }
  return section
}

/** The passage `span` names in the section of `doc` that `url` opens on, as Markdown. */
export function copyPassage(doc: Document, url: string, span: Span): Copied {
  const section = sectionOf(doc, url)
  if (section === null)
    return {
      ok: false,
      why: `the page has no #${url.split("#")[1] ?? ""}; link a heading that is there`,
    }
  const from = plain(span.from)
  const to = plain(span.to)
  const starts = section.filter((block) => block.words.startsWith(from))
  const [first] = starts
  if (from === "" || first === undefined)
    return {
      ok: false,
      why: `no paragraph, list item or code block in the section it opens on starts with "${span.from}"`,
    }
  if (starts.length > 1)
    return {
      ok: false,
      why: `${starts.length} places there start with "${span.from}"; give more of its words`,
    }
  const rest = section.slice(section.indexOf(first))
  const last = rest.findIndex((block) => block.words.endsWith(to))
  if (to === "" || last === -1)
    return {
      ok: false,
      why: `no paragraph, list item or code block from there to the next heading ends with "${span.to}"; a passage takes them whole`,
    }
  return {
    ok: true,
    markdown: rest
      .slice(0, last + 1)
      .map((block) => block.markdown)
      .join("\n\n"),
  }
}
