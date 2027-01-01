import { NOT_STATED } from "./application"
import { ENDINGS } from "./company-name"
import { folded } from "./fingerprint"

/** What a name's web address may end with, which its marks no longer set apart. */
const WEB_ENDS: ReadonlySet<string> = new Set(
  "ai app co com dev io net org".split(" ")
)

/**
 * A name's words, as a fingerprint keeps them: no marks, and here no "and",
 * no "the" before it, and no legal or web ending.
 */
function nameWords(company: string): ReadonlyArray<string> {
  const all = folded(company)
    .split(" ")
    .filter((word) => word !== "and")
  const words = all[0] === "the" ? all.slice(1) : [...all]
  const ends = (word = ""): boolean => ENDINGS.has(word) || WEB_ENDS.has(word)
  while (words.length > 1 && ends(words.at(-1))) words.pop()
  return words.length === 0 ? all : words
}

const startsWith = (
  words: ReadonlyArray<string>,
  start: ReadonlyArray<string>
): boolean =>
  words.some((_, i) => words.slice(0, i + 1).join("") === start.join(""))

/** Whether one is the start of the other, word by word, however each is spaced. */
const startAlike = (
  a: ReadonlyArray<string>,
  b: ReadonlyArray<string>
): boolean => a.join("") === b.join("") || startsWith(a, b) || startsWith(b, a)

/** A title's words but for those that say how, or from where, it is worked. */
const titleWords = (title: string): ReadonlyArray<string> =>
  folded(title)
    .replace(/\b(?:united states|u s a|u s|on site)\b/g, " ")
    .replace(/\bsr\b/g, "senior")
    .replace(/\bjr\b/g, "junior")
    .split(" ")
    .filter(
      (word) =>
        !/^(?:|remote|hybrid|onsite|fully|100|only|in|the|us|usa)$/.test(word)
    )

const isUnsaid = (title: string): boolean =>
  ["", folded(NOT_STATED)].includes(folded(title))

/** Whether `print` gives no title, so it may be of any job at its company. */
export const isUntitled = (print: string): boolean =>
  isUnsaid(print.split("|")[1] ?? "")

/**
 * Whether `print`, a fingerprint my record holds, may be of `job`, leaning to
 * yes: a job that turned me down is never named (C1896), so here the harm is a
 * match missed. What the run reads or settles asks for a surer one
 * (`./same-job`). Nor is a title told from one that starts with it: a
 * fingerprint doesn't say which words were in brackets.
 */
export function mayBeRole(
  print: string,
  job: { readonly company: string; readonly title: string }
): boolean {
  const [company = "", title = ""] = print.split("|")
  return (
    startAlike(nameWords(company), nameWords(job.company)) &&
    (isUnsaid(title) ||
      isUnsaid(job.title) ||
      startAlike(titleWords(title), titleWords(job.title)))
  )
}
