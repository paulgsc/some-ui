import { companyName, type Posting } from "./boards"
import { stateName } from "./place-names"

/**
 * Whether a posting is the job a board suggested (#4721). Its title and its
 * company decide; its place only refuses one that is plainly elsewhere.
 *
 * SJ1 (promise, Change-Kind: story):
 * - Claim: `sameJob` says `same` only when the title and the company are, and
 *   the place isn't `other`; its place is then `same` only when every place and
 *   limit the page gives is understood and is the one wanted, or a wider one
 *   that holds it. Anything else is `unsure`, for whoever reads the posting.
 * - Family: each of title and company as same, other or unknown, with each
 *   place; a place or a limit in any words or shape, alone or among others.
 * - Tolerance: a limit said only in a posting's prose isn't seen here. Two
 *   openings that share a title and a company are told apart elsewhere
 *   (`./suggested`), or not at all.
 * - Proof: `__tests__/same-job.test.ts`.
 */
export type Is = "same" | "other" | "unknown"
/** `unsure`: what the page says of where isn't surely the place wanted. */
export type Place = "same" | "other" | "unsure"

export type Wanted = {
  readonly company: string
  readonly title: string
  /** As the email gives it, or `NOT_STATED`. */
  readonly location: string
}

const plain = (value: string): string =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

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
  plain(title.replaceAll("+", " plus ").replaceAll("#", " sharp "))

/** A title without any word that may only say how the job is worked. */
const looseTitle = (title: string): string =>
  titleKey(
    title
      .replace(/[([][^()[\]]*[)\]]/g, " ")
      .replace(/\b(?:remote|hybrid|on-?site)\b/gi, " ")
  )

function titleIs(wanted: string, said: string): Is {
  const [mine, theirs] = [wanted, said].map((title) => {
    const bare = title
      .replace(ASIDE, " ")
      .replace(BEFORE, "")
      .replace(AFTER, "")
    return titleKey(bare) || titleKey(title)
  })
  if (mine === theirs) return "same"
  return looseTitle(wanted) === looseTitle(said) ? "unknown" : "other"
}

// --- The company -------------------------------------------------------------

function companyIs(wanted: string, said: string): Is {
  const [mine, theirs] = [plain(companyName(wanted)), plain(companyName(said))]
  if (mine === theirs) return "same"
  // "Quill Harbor" may be "Quill Harbor Health", or its parent, or neither.
  const isPart = (a: string, b: string): boolean => b.startsWith(`${a} `)
  return isPart(mine, theirs) || isPart(theirs, mine) ? "unknown" : "other"
}

// --- The place ---------------------------------------------------------------

const HOME = /^(?:us|usa|u s|u s a|united states(?: of america)?)$/
/** What a place says beside itself: its post code, and how the job is worked. */
const BESIDE = [
  /\s\d{5}(?:-\d{4})?\b/g,
  /^\s*(?:hybrid(?:\s+remote)?|on-?site|remote)(?:\s+work)?(?:\s+in\s+|\s*[-–,]\s*)/i,
  /\s*(?:[-–,]\s*(?:hybrid|on-?site|remote)|\((?:hybrid|on-?site|remote)\))\s*$/i,
]

type Spot = "home" | { readonly city: string; readonly state: string }

/** A place understood whole: this country, or a city and its state; null for anything else. */
function spotIn(said: string): Spot | null {
  let bare = said
  for (const beside of BESIDE) bare = bare.replace(beside, "")
  const [city = "", region, country, ...more] = bare
    .split(",")
    .map((name) => name.trim())
  if (region === undefined) return HOME.test(plain(city)) ? "home" : null
  const state = stateName(region.replaceAll(".", ""))
  return state !== null &&
    more.length === 0 &&
    (country === undefined || HOME.test(plain(country))) &&
    /^\p{L}[\p{L}\p{M}.'’ -]*$/u.test(city) &&
    !/\s(?:or|and)\s/i.test(city)
    ? { city: plain(city), state }
    : null
}

/** The most places of a posting that are looked at. */
const MAX_PLACES = 100

function placeIs(
  location: string,
  posting: Exclude<Posting, { source: "hackerNews" }>
): Place {
  const isRemote =
    /\bremote\b/i.test(location) && !/^\s*hybrid\b/i.test(location)
  const wanted = isRemote ? "home" : spotIn(location)
  const spots = posting.places.slice(0, MAX_PLACES).map(spotIn)
  const isAllRead =
    spots.length > 0 &&
    posting.places.length <= MAX_PLACES &&
    !spots.includes(null) &&
    !("isInWords" in posting && posting.isInWords)
  const cities = spots.flatMap((s) => (s === null || s === "home" ? [] : [s]))
  if (wanted === null) return "unsure"
  if (wanted === "home") {
    const isHome = isAllRead && cities.length === 0
    return isHome && (!isRemote || posting.remote) ? "same" : "unsure"
  }
  if (
    isAllRead &&
    cities.some((c) => c.city === wanted.city && c.state === wanted.state)
  )
    return "same"
  // Plainly elsewhere: every place given is a city, and none is in its state.
  return isAllRead &&
    !posting.remote &&
    cities.length === spots.length &&
    cities.every((c) => c.state !== wanted.state)
    ? "other"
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

/** The one verdict of the three parts (SJ1): an `unsure` place says nothing against it. */
export function sameJob({ title, company, place }: Sameness): Is {
  const all: ReadonlyArray<Is | Place> = [title, company, place]
  if (all.includes("other")) return "other"
  return title === "same" && company === "same" ? "same" : "unknown"
}
