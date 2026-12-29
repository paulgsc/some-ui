/**
 * Whether a page says a sentence (#4474), so a key proved by its subject's
 * documentation is read there and never remembered: the page is asked for as
 * the routine runs, and the sentence quoted has to be on it.
 */

const NAMED: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
}

const decoded = (text: string): string =>
  text.replace(
    /&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi,
    (
      whole: string,
      hex: string | undefined,
      ten: string | undefined,
      name: string | undefined
    ) => {
      if (name !== undefined) return NAMED[name] ?? whole
      const point = parseInt(hex ?? ten ?? "", hex === undefined ? 10 : 16)
      return point <= 0x10_ff_ff ? String.fromCodePoint(point) : whole
    }
  )

/** The letters of `text` alone, as they are matched: no spaces, one shape of quotation mark, no backticks. */
const letters = (text: string): string =>
  text
    .replace(/[\s`]+/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')

/** Fewer letters than this are on any page, so they would settle nothing. */
const QUOTE_LEAST = 16

/** Whether the page `html` says `sentence`, in its own words and their order. */
export function pageSays(html: string, sentence: string): boolean {
  const words = decoded(
    html
      .replace(/<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<!--[\s\S]*?-->|<[^>]*>/g, "")
  )
  const said = letters(sentence)
  return said.length >= QUOTE_LEAST && letters(words).includes(said)
}
