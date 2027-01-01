/**
 * Whether two names an email or a record gives are one company's, by the
 * names alone: `Pinewell, Inc.`, `Pinewell.ai` and `PINE-WELL` are one, and
 * `Northgate Health` and `Northgate Robotics` only start alike. Any looser
 * tie needs evidence beside the name (`./graph`).
 */

import { folded } from "./fingerprint"

/** What a name may end with and be the same company's: its legal form, or what its hiring desk signs. */
const ENDINGS: ReadonlySet<string> = new Set([
  "inc",
  "incorporated",
  "llc",
  "ltd",
  "limited",
  "corp",
  "corporation",
  "co",
  "company",
  "gmbh",
  "plc",
  "pbc",
  "careers",
  "hiring",
  "jobs",
  "recruiting",
  "talent",
  "team",
])
const WEB_END = /\.(?:ai|app|co|com|dev|io|net|org)$/i
/** A shorter name says too little to be the start of another. */
const MIN_START = 3

/** `text`'s words, folded, "&" as "and" and an apostrophe as nothing. */
export const wordsOf = (text: string): ReadonlyArray<string> =>
  folded(text.replace(/['’]/g, "").replaceAll("&", " and "))
    .split(" ")
    .filter((word) => word !== "")

/** `name` without what it says in brackets, "The" and its endings; whole where nothing else is left. */
function core(name: string): string {
  const parts = name
    .replace(/\([^()]*\)/g, " ")
    .split(/[\s,|\p{Pd}]+/u)
    .filter((part) => part !== "")
  while (ENDINGS.has(wordsOf(parts.at(-1) ?? "").join(""))) parts.pop()
  if (wordsOf(parts[0] ?? "").join("") === "the") parts.shift()
  return parts.length === 0 ? name : parts.join(" ")
}

/** What a name comes down to: with a web ending, and without. */
export type NameForms = ReadonlySet<string>

export function nameForms(name: string): NameForms {
  const own = core(name)
  return new Set(
    [own, own.replace(WEB_END, "")]
      .map((form) => wordsOf(form).join(""))
      .filter((form) => form !== "")
  )
}

export const isSameName = (a: NameForms, b: NameForms): boolean =>
  [...a].some((form) => b.has(form))

/** Whether one name starts the other: a hint, never enough alone. */
export const startsAlike = (a: NameForms, b: NameForms): boolean =>
  [...a].some((x) =>
    [...b].some(
      (y) =>
        Math.min(x.length, y.length) >= MIN_START &&
        (x.startsWith(y) || y.startsWith(x))
    )
  )

/**
 * Whether `print`, a fingerprint my record holds, may be of a job at
 * `company`, leaning to yes: one name may start the other. A fingerprint has
 * lost its name's marks, so `company` is read without them too.
 */
export function mayBeAt(print: string, company: string): boolean {
  const mine = nameForms(print.split("|")[0] ?? "")
  const theirs = new Set([...nameForms(company), ...nameForms(folded(company))])
  return isSameName(mine, theirs) || startsAlike(mine, theirs)
}
