import { companyName, type Posting } from "./boards"
import { folded } from "./fingerprint"
import { stateName } from "./place-names"

/**
 * Whether a posting is the job a board suggested (#4721). Its title and its
 * company decide. Where it is never does: that is sure, or for whoever reads
 * the posting to tell.
 *
 * SJ1 (promise, Change-Kind: story):
 * - Claim: `sameJob` says `same` only when the title and the company are. The
 *   place is `same` only of a page or a board that says it is where it was
 *   suggested in one of the few shapes written out here and in `whereOf`
 *   (`./posting-page`), with nothing beside it; it is `unsure` of anything else.
 * - Family: each of title and company as same, other or unknown; a place or a
 *   limit in any words or shape, alone or among others.
 * - Tolerance: a limit said only in a posting's prose, or in a field that
 *   neither `./boards` nor `./posting-page` reads, isn't seen here. Two openings
 *   that share a title and a company are told apart elsewhere (`./suggested`),
 *   or not at all.
 * - Proof: `__tests__/same-job.test.ts`.
 */
export type Is = "same" | "other" | "unknown"
/** `unsure`: what the page says of where isn't surely the place suggested, and may be anywhere. */
export type Place = "same" | "unsure"

export type Wanted = {
  readonly company: string
  readonly title: string
  /** As the email gives it, or `NOT_STATED`. */
  readonly location: string
}

// --- The title ---------------------------------------------------------------

const WAY = String.raw`(?:(?:100%|fully)\s*)?(?:remote|hybrid|on-?site)(?:\s+only)?`
const WHERE = String.raw`(?:\s*[-–,:]?\s*(?:in\s+)?(?:the\s+)?(?:us|usa|u\.s\.a?\.?|united states))?`
/** How a job is worked, set off from its title by a bracket or a mark, and nothing else there. */
const ASIDE = new RegExp(String.raw`[([]\s*${WAY}${WHERE}\s*[)\]]`, "gi")
const BEFORE = new RegExp(String.raw`^\s*${WAY}\s*(?:[:|]|\s[-–]\s)\s*`, "i")
const AFTER = new RegExp(
  String.raw`\s*(?:[|,]|\s[-–])\s*${WAY}${WHERE}\s*$`,
  "i"
)

/** A title to compare: C++ and C# are two languages. */
const titleKey = (title: string): string =>
  folded(title.replaceAll("+", " plus ").replaceAll("#", " sharp "))

/** A title without any word that may only say how the job is worked. */
const looseTitle = (title: string): string =>
  titleKey(
    title
      .replace(/[([][^()[\]]*[)\]]/g, " ")
      .replace(/\b(?:remote|hybrid|on-?site)\b/gi, " ")
  )

/** A title without what is set off from it to say only how the job is worked. */
export const bareTitle = (title: string): string => {
  const bare = title.replace(ASIDE, " ").replace(BEFORE, "").replace(AFTER, "")
  return titleKey(bare) === "" ? title : bare
}

function titleIs(wanted: string, said: string): Is {
  const [mine, theirs] = [wanted, said].map((title) =>
    titleKey(bareTitle(title))
  )
  if (mine === theirs) return "same"
  return looseTitle(wanted) === looseTitle(said) ? "unknown" : "other"
}

// --- The company -------------------------------------------------------------

/**
 * Whether a posting is surely that company's. `./company-name` asks less,
 * whether two names belong on one card, and takes "Quill.ai" for "Quill, Inc.":
 * where only it says so, `./suggested` says it in `tried`, to be counted.
 */
function companyIs(wanted: string, said: string): Is {
  const [mine, theirs] = [
    folded(companyName(wanted)),
    folded(companyName(said)),
  ]
  if (mine === theirs) return "same"
  // "Quill Harbor" may be "Quill Harbor Health", or its parent, or neither.
  const isPart = (a: string, b: string): boolean => b.startsWith(`${a} `)
  return isPart(mine, theirs) || isPart(theirs, mine) ? "unknown" : "other"
}

type Role = Pick<Wanted, "company" | "title">

/** Whether two name one role, wherever it is. */
export const isSameRole = (a: Role, b: Role): boolean =>
  companyIs(a.company, b.company) === "same" &&
  titleIs(a.title, b.title) === "same"

// --- The place ---------------------------------------------------------------

/** A place said whole, and nothing else: one city of a state, or remote from anywhere in this country. */
export type Where =
  | { readonly is: "city"; readonly city: string; readonly state: string }
  | { readonly is: "remote-here" }

/** A city by its name and its state's; null when that is no state's. */
export function cityOf(name: string, region: string): Where | null {
  const state = stateName(region)
  return state === null ? null : { is: "city", city: folded(name), state }
}

/** "Oakland, CA" and no word more, but for its post code and its country. */
function cityIn(said: string): Where | null {
  const [, city = "", region = ""] =
    /^([^,]+), ([^,\d]+?)(?: \d{5}(?:-\d{4})?)?(?:, (?:US|USA|United States))?$/.exec(
      said.trim()
    ) ?? []
  return cityOf(city, region)
}

/** Where the email says the job is, in the ways a board writes it. */
function wantedIn(location: string): Where | null {
  if (/^remote(?: in (?:the )?(?:us|usa|united states))?$/i.test(location))
    return { is: "remote-here" }
  const place = location.replace(/^hybrid (?:work|remote) in /i, "")
  return /\b(?:remote|hybrid)\b/i.test(place) ? null : cityIn(place)
}

/** Where a posting says it is, or null for one not said in so few words. */
function saidBy(
  posting: Exclude<Posting, { source: "hackerNews" }>
): Where | null {
  if (posting.source === "page") return posting.where
  const [place, ...more] = posting.places
  return place === undefined || more.length > 0 || posting.remote
    ? null
    : cityIn(place)
}

function placeIs(
  location: string,
  posting: Exclude<Posting, { source: "hackerNews" }>
): Place {
  const [wanted, said] = [wantedIn(location), saidBy(posting)]
  const worked = `${posting.title} ${posting.jobType ?? ""}`
  if (wanted?.is === "remote-here")
    return said?.is === "remote-here" &&
      !/\b(?:hybrid|on-?site)\b/i.test(worked)
      ? "same"
      : "unsure"
  return wanted !== null &&
    said?.is === "city" &&
    wanted.state === said.state &&
    wanted.city === said.city &&
    !/\b(?:remote|hybrid|on-?site)\b/i.test(worked)
    ? "same"
    : "unsure"
}

// --- The table ---------------------------------------------------------------

export type Sameness = Readonly<Record<"title" | "company", Is>> & {
  readonly place: Place
}

/** Each part of the table; null for a post that names no job of its own. */
export function sameness(wanted: Wanted, posting: Posting): Sameness | null {
  if (posting.source === "hackerNews") return null
  return {
    title: titleIs(wanted.title, posting.title),
    company: companyIs(wanted.company, posting.company),
    place: placeIs(wanted.location, posting),
  }
}

/** The one verdict of the title and the company (SJ1). */
export function sameJob({
  title,
  company,
}: Pick<Sameness, "title" | "company">): Is {
  if (title === "other" || company === "other") return "other"
  return title === "same" && company === "same" ? "same" : "unknown"
}
