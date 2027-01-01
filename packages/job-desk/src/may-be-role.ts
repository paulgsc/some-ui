import { NOT_STATED } from "./application"
import { ENDINGS } from "./company-name"
import { folded } from "./fingerprint"

/** What a name's web address may end with, which its marks no longer set apart. */
const WEB_ENDS: ReadonlySet<string> = new Set(
  "ai app co com dev io net org".split(" ")
)

/**
 * A name's words, as a fingerprint keeps them: no marks, and here no "and",
 * no "the" before it, and no legal or web ending, country or start-up batch.
 */
function nameKey(company: string): string {
  const all = folded(company)
    .replace(/(?<=\S) yc [a-z]\d\d$/, "")
    .replace(/\bl l c\b/g, "llc")
    .split(" ")
    .filter((word) => word !== "and")
  const words = all[0] === "the" ? all.slice(1) : [...all]
  const ends = (word = ""): boolean =>
    ENDINGS.has(word) || WEB_ENDS.has(word) || word === "usa" || word === "us"
  while (words.length > 1 && ends(words.at(-1))) words.pop()
  return (words.length === 0 ? all : words).join("")
}

/** What a title may say of how, when or from where it is worked, and nothing of the job. */
const WAYS =
  /\b(?:united states|u s a|u s|usa|us|on site|onsite|remote|hybrid|(?:work|working) from home|wfh|(?:full|part) time|fully|100|only|in|the)\b/g
const LEVELS: Readonly<Partial<Record<string, string>>> = {
  i: "1",
  ii: "2",
  iii: "3",
  iv: "4",
  v: "5",
}

type Title = { readonly words: string; readonly level: string | null }

/** A title's words without `places` at its end, and the level it ends with. */
function titleOf(title: string, places: ReadonlyArray<string>): Title {
  const words = folded(title)
    .replace(WAYS, " ")
    .replace(/\bsr\b/g, "senior")
    .replace(/\bjr\b/g, "junior")
    .split(" ")
    .filter((word) => word !== "")
  const isPlace = new Set(places.flatMap((place) => folded(place).split(" ")))
  while (words.length > 1 && isPlace.has(words.at(-1) ?? "")) words.pop()
  const last = words.at(-1) ?? ""
  const level = /^[1-5]$/.test(last) ? last : (LEVELS[last] ?? null)
  const said = level === null || words.length === 1 ? words : words.slice(0, -1)
  return { words: said.join(" "), level }
}

const isUnsaid = (title: string): boolean =>
  ["", folded(NOT_STATED)].includes(folded(title))

/** Whether `print` gives no title, so it may be of any job at its company. */
export const isUntitled = (print: string): boolean =>
  isUnsaid(print.split("|")[1] ?? "")

/**
 * Whether `print`, a fingerprint my record holds, may be of `job`. A job that
 * turned me down is never named (C1896), so a name or a title said another way
 * is the same: how it is worked, Sr. or Senior, its marks, Inc. or a web
 * ending, a level only one of them gives. Any other word makes it another job,
 * which is never hidden for it. What the run reads or settles asks for a
 * surer match (`./same-job`).
 */
export function mayBeRole(
  print: string,
  job: {
    readonly company: string
    readonly title: string
    readonly location: string
  }
): boolean {
  const [company = "", title = "", location = ""] = print.split("|")
  const names = [job.company, job.company.replace(/\(.*?\)/g, " ")]
  if (!names.map(nameKey).includes(nameKey(company))) return false
  if (isUnsaid(title) || isUnsaid(job.title)) return true
  const places = [location, job.location]
  const [mine, theirs] = [titleOf(title, places), titleOf(job.title, places)]
  return (
    mine.words === theirs.words &&
    (mine.level === null ||
      theirs.level === null ||
      mine.level === theirs.level)
  )
}
