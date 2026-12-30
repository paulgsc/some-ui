import { z } from "zod"

import { MAX_URL } from "./shared"

/**
 * What the pass copies out of an email word for word: a link, and an
 * excerpt; and what the mailbox would refuse of either.
 */

/**
 * A link, in the one form home, the mailbox and the phone read alike:
 * `https://` in lower case, then ASCII you can see but a backslash, the first
 * of it no slash, at most `MAX_URL` characters. Held before the URL parse,
 * which would clean one and take it.
 */
export const MailLinkSchema = z
  .string()
  .max(MAX_URL)
  .regex(/^https:\/\/(?!\/)[!-[\]-~]+$/)
  .pipe(z.url({ protocol: /^https$/ }))

/** A message's text with each line break, and the space around it, read as one space. */
const unbroken = (text: string): string =>
  text
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join(" ")

/**
 * Whether `at` falls inside a word or a figure of `text`: between two
 * letters or digits, before an accent, beside an apostrophe within a word
 * ("can't"), or beside a mark within a figure ("1,500", "3:30", "10/12", "3-5").
 */
function isInside(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 3), at)
  const after = text.slice(at, at + 3)
  return (
    (/[\p{L}\p{N}\p{M}]$/u.test(before) &&
      /^(?:['’‘ʼ´`]?[\p{L}\p{N}]|\p{M})/u.test(after)) ||
    (/[\p{L}\p{N}]['’‘ʼ´`]$/u.test(before) && /^\p{L}/u.test(after)) ||
    (/\d[.,:/’\p{Pd}−]$/u.test(before) && /^\d/.test(after)) ||
    (/\d$/.test(before) && /^[.,:/’\p{Pd}−]\d/u.test(after))
  )
}

/**
 * What is wrong with an excerpt against the text of the message it was taken
 * from: it must be in it word for word, whole words and figures at both
 * ends, but for line breaks (`unbroken`). That it doesn't leave out what
 * changes its sense ("do not") is the pass's to see.
 */
export function excerptFindings(
  excerpt: string | null,
  text: string
): ReadonlyArray<string> {
  if (excerpt === null) return []
  const said = unbroken(text)
  let at = said.indexOf(excerpt)
  while (at !== -1) {
    if (!isInside(said, at) && !isInside(said, at + excerpt.length)) return []
    at = said.indexOf(excerpt, at + 1)
  }
  return ["The excerpt isn't in the message: copy its own words, unbroken."]
}

/** A Drive link, or a `data:` URI, as the mailbox finds one (its `DRIVE_LINK`, `DATA_URI`). */
const LINK_OR_DATA =
  /drive\.google\.com|docs\.google\.com\/(?:uc|open|file)|\bdata:[\w.+-]+\/[\w.+-]+[;,]/i
/** Bytes in text, as it finds them in `flat` (its `ENCODED_RUN`). */
const LONG_RUN = /[A-Za-z0-9+/=_-]{256,}/

/**
 * Where in a file about to be put the mailbox would find something it
 * refuses the whole file for (its `carriesRefusal`, MB2), so the pass leaves
 * that out: a page left out still has the message's own link. Each text is
 * read as it will be sent, `JSON.stringify`'s, as the mailbox reads it.
 */
export function mailboxFindings(file: unknown, at = ""): ReadonlyArray<string> {
  if (typeof file === "string") {
    const sent = JSON.stringify(file)
    const flat = sent.replace(/\\[nr]/g, "").replaceAll("\\/", "/")
    return LINK_OR_DATA.test(sent) || LONG_RUN.test(flat)
      ? [
          `The mailbox refuses a Drive link or so long a code, at ${at}: leave it out.`,
        ]
      : []
  }
  if (typeof file !== "object" || file === null) return []
  return Object.entries(file).flatMap(([key, value]) =>
    mailboxFindings(value, at === "" ? key : `${at}.${key}`)
  )
}
