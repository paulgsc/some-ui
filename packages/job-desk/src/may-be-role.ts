import { NOT_STATED } from "./application"
import { ENDINGS } from "./company-name"
import { folded } from "./fingerprint"
import { bareTitle } from "./same-job"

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

/** Whether one name is the start of the other, word by word, however each is spaced. */
function mayBeNamed(a: string, b: string): boolean {
  const [mine, theirs] = [nameWords(a), nameWords(b)]
  const startsWith = (
    words: ReadonlyArray<string>,
    start: ReadonlyArray<string>
  ): boolean =>
    words.some((_, i) => words.slice(0, i + 1).join("") === start.join(""))
  return startsWith(mine, theirs) || startsWith(theirs, mine)
}

/** A title's words but for those that say how, or from where, it is worked. */
const titleWords = (title: string): string =>
  folded(title)
    .replace(/\b(?:united states|u s a|u s|on site)\b/g, " ")
    .split(" ")
    .filter(
      (word) =>
        !/^(?:|remote|hybrid|onsite|fully|100|only|in|the|us|usa)$/.test(word)
    )
    .join(" ")

const isUnsaid = (title: string): boolean =>
  ["", folded(NOT_STATED)].includes(folded(title))

/**
 * Whether `print`, a fingerprint my record holds, may be of `job`, leaning to
 * yes: a job that turned me down is never named (C1896), so here the harm is a
 * match missed. What the run reads or settles asks for a surer one
 * (`./same-job`).
 */
export function mayBeRole(
  print: string,
  job: { readonly company: string; readonly title: string }
): boolean {
  const [company = "", title = ""] = print.split("|")
  return (
    mayBeNamed(company, job.company) &&
    (isUnsaid(title) ||
      isUnsaid(job.title) ||
      [job.title, bareTitle(job.title)]
        .map(titleWords)
        .includes(titleWords(title)))
  )
}
