/**
 * Whether a page says a sentence (#4474), so a key proved by its subject's
 * documentation is read there and never remembered: the page is asked for as
 * the routine runs, and what is quoted has to be on it, by whole sentences.
 */
import type { DefaultTreeAdapterTypes } from "parse5"
import { parse } from "parse5"

/** The letters of `text` alone, as they are matched: no spaces, one shape of quotation mark, no backticks. */
const letters = (text: string): string =>
  text
    .replace(/[\s`]+/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')

/** Fewer letters than this are on any page, so they would settle nothing. */
const QUOTE_LEAST = 16

/** What sits inside a line of text; every other element is a block of its own. */
const INLINE =
  /^(?:a|abbr|b|del|ins|bdi|bdo|cite|code|data|dfn|em|font|i|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var|wbr)$/i

const SENTENCES = new Intl.Segmenter("en", { granularity: "sentence" })

/** An abbreviation's point, which ends no sentence though a capital follows it. */
const ABBREVIATED = /\b(?:e\.g|i\.e|etc|vs|cf)\.$/i

/** The sentences of one block's text. */
function sentencesOf(text: string): Array<string> {
  const out: Array<string> = []
  for (const { segment } of SENTENCES.segment(text)) {
    const before = out.at(-1)
    if (before !== undefined && ABBREVIATED.test(before))
      out[out.length - 1] = `${before} ${segment.trim()}`
    else out.push(segment.trim())
  }
  return out
}

/** The elements whose text a browser never draws as the page's (QP1), what stands in for a picture or a player included. */
export const UNSEEN: ReadonlySet<string> = new Set([
  "audio",
  "canvas",
  "datalist",
  "iframe",
  "noembed",
  "noframes",
  "noscript",
  "object",
  "script",
  "style",
  "svg",
  "template",
  "title",
  "video",
])

type Node = DefaultTreeAdapterTypes.Node

/** Adds `node`'s text to the last of `blocks`, each block element's to one of its own. */
function gather(node: Node, blocks: Array<string>): void {
  if ("value" in node) {
    blocks.push(`${blocks.pop() ?? ""}${node.value}`)
    return
  }
  if (!("childNodes" in node) || UNSEEN.has(node.nodeName)) return
  const isBlock = !INLINE.test(node.nodeName)
  if (isBlock) blocks.push("")
  for (const child of node.childNodes) gather(child, blocks)
  if (isBlock) blocks.push("")
}

/**
 * Each block of a page (a paragraph, a list's item, a heading), as its
 * sentences. `parse5` only reads the page into a tree: nothing in it runs and
 * nothing it names is fetched.
 */
function blocksOf(html: string): Array<Array<string>> {
  const blocks: Array<string> = []
  gather(parse(html), blocks)
  return blocks
    .map((block) => sentencesOf(block.replace(/\s+/g, " ").trim()))
    .filter((sentences) => sentences.length > 0)
}

/** A sentence's letters without the mark it ends in, which a quote may leave off; a question stays one. */
const body = (text: string): string => letters(text).replace(/[.!:]+$/, "")

/**
 * Why `quote` isn't what the page `html` says, or null when it is: one whole
 * sentence of it, or several in a row of one paragraph. Part of one can say
 * the opposite ("it is not true that …"), so the whole of it is named back.
 */
export function quoteProblem(html: string, quote: string): string | null {
  const wanted = body(quote)
  if (wanted.length < QUOTE_LEAST) return "the quote is too short to settle it"
  let around: string | null = null
  for (const sentences of blocksOf(html)) {
    if (!letters(sentences.join("")).includes(wanted)) continue
    for (const [first] of sentences.entries())
      for (let last = first + 1; last <= sentences.length; last += 1) {
        const said = sentences.slice(first, last)
        if (body(said.join("")) === wanted) return null
        if (
          around === null &&
          last === first + 1 &&
          letters(said.join("")).includes(wanted)
        )
          around = said.join("")
      }
  }
  return around === null
    ? `it doesn't say "${quote}" in one paragraph, by whole sentences`
    : `that is part of a sentence, which may say otherwise; the whole of it is "${around}"`
}
