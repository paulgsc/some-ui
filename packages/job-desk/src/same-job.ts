import { NOT_STATED } from "./application"
import { companyName, type Posting } from "./boards"
import { countryNamed, stateName } from "./place-names"

/**
 * Whether a posting is the job a board suggested, as one table (#4721): its
 * title, its company and its place, each `same`, `other` or `unknown`.
 *
 * SJ1 (promise, Change-Kind: story):
 * - Claim: `sameJob` says `same` only when all three are, `other` when any is
 *   known to differ, and `unknown` of anything else. A place not understood is
 *   `unknown`, and never one at home.
 * - Family: each part as same, other or unknown, in every mix; a place as a
 *   city, a state, a country, a code that is two of them, a word for anywhere,
 *   or words that are no place.
 * - Tolerance: two openings that share all three are told apart elsewhere
 *   (`./suggested`), or not at all.
 * - Proof: `__tests__/same-job.test.ts`.
 */
export type Is = "same" | "other" | "unknown"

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

const HOME = /^(?:us|usa|u s|u s a|(?:the )?united states(?: of america)?)$/
const isHome = (said: string): boolean => HOME.test(plain(said))

/** Cities a posting names with no state, that no other is meant by. */
const ALONE: ReadonlySet<string> = new Set([
  "san francisco",
  "new york",
  "los angeles",
  "chicago",
  "seattle",
])

/** The names of a place, its country last: letters set off by commas, and nothing else. */
function namesIn(place: string): ReadonlyArray<string> | null {
  const bare = place
    .replace(/\s\d{5}(?:-\d{4})?\b/g, "")
    .replace(/\(\s*(?:remote|hybrid|on-?site)\s*\)/gi, "")
    .replace(
      /^\s*(?:hybrid(?:\s+remote)?|on-?site|remote)(?:\s+work)?(?:\s+(?:in|within|from)\s+|\s*[-–:|,]\s*)/i,
      ""
    )
    .replace(/\s*[-–|,]\s*(?:hybrid|on-?site|remote)\s*$/i, "")
    // "Washington DC", with no comma.
    .replace(/([^,\s])\s+([A-Z]{2})\s*$/, (said, end: string, code: string) =>
      stateName(code) === null ? said : `${end}, ${code}`
    )
    .trim()
  const names = bare
    .split(",")
    .map((name) => name.trim())
    // A street comes before its city.
    .filter((name, i, all) => !(i === 0 && all.length > 2 && /^\d/.test(name)))
  // Some boards write the country first: "US, CA, Oakland".
  const ordered =
    names.length > 2 && isHome(names[0] ?? "") ? [...names].reverse() : names
  return ordered.every((name) => /^\p{L}[\p{L}\p{M}.'’ -]*$/u.test(name)) &&
    // "OR" is Oregon; " or " is a choice.
    !/\s(?:or|and|et)\s|\b(?:[Oo]nly|[Ll]ocations?|[Oo]ffices?)\b/.test(bare)
    ? ordered
    : null
}

/** A state by its name or its code, "US-NJ" and "N.J." among the ways to write one. */
const stateIn = (name: string): string | null =>
  stateName(name.replaceAll(".", "").replace(/^US[- ](?=[A-Z]{2}$)/i, ""))

const cityKey = (name: string): string =>
  plain(name)
    .replace(/^st (?=.)/, "saint ")
    .replace(/^new york city$/, "new york")

/** Whether a place is in the country the suggestions are in. */
function atHome(place: string): Is {
  const bare = place.replace(/\b(?:anywhere|worldwide)\b/gi, "").trim()
  if (bare === "" && place.trim() !== "") return "same"
  const names = namesIn(place)
  if (names === null) return "unknown"
  if (names.some(isHome)) return "same"
  const last = names.at(-1) ?? ""
  const named = last.replace(/^state of /i, "")
  const state = stateIn(named)
  const country = countryNamed(named)
  // "Berlin, DE", "Toronto, CA" and "Tbilisi, Georgia" are not in a state.
  if (state !== null && country === null) return "same"
  if (state === null && country !== null) return "other"
  if (ALONE.has(cityKey(names[0] ?? ""))) return "same"
  return "unknown"
}

/** Whether one place a posting gives is the city wanted. */
function cityIs(wanted: ReadonlyArray<string>, place: string): Is {
  const names = namesIn(place)
  if (names === null || /^state of /i.test(names[0] ?? "")) return "unknown"
  // "Milan, MI, Italy" is not in Michigan, though its first two names agree.
  const last = wanted.at(-1) ?? ""
  const namesCountry = countryNamed(last) !== null && stateIn(last) === null
  if (!namesCountry && atHome(place) === "other") return "other"
  const regionOf = (of: ReadonlyArray<string>): string | null => {
    const region = of.slice(1).find((name) => !isHome(name))
    return region === undefined ? null : (stateIn(region) ?? plain(region))
  }
  const [mine, theirs] = [cityKey(wanted[0] ?? ""), cityKey(names[0] ?? "")]
  const [myRegion, region] = [regionOf(wanted), regionOf(names)]
  if (mine !== theirs) {
    // A name alone that is a state's or a country's says no city.
    const says = names.length > 1 || !isWide(names[0] ?? "")
    return says ? "other" : "unknown"
  }
  if (myRegion !== null && region !== null)
    return myRegion === region ? "same" : "other"
  return ALONE.has(mine) ? "same" : "unknown"
}

const isWide = (name: string): boolean =>
  /\b(?:remote|hybrid|anywhere|worldwide)\b/i.test(name) ||
  isHome(name) ||
  stateIn(name) !== null ||
  countryNamed(name) !== null

/** One verdict of a posting's several places: one that is the place is enough. */
const any = (places: ReadonlyArray<Is>): Is =>
  places.includes("same")
    ? "same"
    : places.length === 0 || places.includes("unknown")
      ? "unknown"
      : "other"

/** The most places of a posting that are looked at. */
const MAX_PLACES = 100

function placeIs(
  location: string,
  posting: { places: ReadonlyArray<string>; remote: boolean }
): Is {
  const places = posting.places.slice(0, MAX_PLACES)
  const wanted = location === NOT_STATED ? null : namesIn(location)
  const isRemote =
    /\bremote\b/i.test(location) && !/^\s*hybrid\b/i.test(location)
  if (isRemote || (wanted?.length === 1 && isHome(wanted[0] ?? ""))) {
    // The email's own "Remote in …" must be at home too, or say no more.
    if (
      isRemote &&
      atHome(location) !== "same" &&
      !/^\s*remote\s*$/i.test(location)
    )
      return "unknown"
    // "New York, NY; Remote - Germany" is remote from Germany alone.
    const from = places.filter(
      (p) =>
        /\b(?:remote|anywhere|worldwide|work from home|wfh)\b/i.test(p) &&
        !/^[\s(),.–-]*remote[\s(),.–-]*$/i.test(p)
    )
    const home = any((from.length > 0 ? from : places).map(atHome))
    if (home !== "same" || posting.remote) return home
    // "United States" on both is one place, whatever else is left unsaid.
    return !isRemote && places.some(isHome) ? "same" : "unknown"
  }
  if (wanted === null || (wanted.length === 1 && isWide(wanted[0] ?? "")))
    return "unknown"
  return any(places.map((place) => cityIs(wanted, place)))
}

// --- The table ---------------------------------------------------------------

export type Sameness = Readonly<Record<"title" | "company" | "place", Is>>

/** Each part of the table; null for a post that names no job of its own. */
export function sameness(wanted: Wanted, posting: Posting): Sameness | null {
  if (posting.source === "hackerNews") return null
  return {
    title: titleIs(wanted.title, posting.title),
    company: companyIs(wanted.company, posting.company),
    place: placeIs(wanted.location, posting),
  }
}

/** The one verdict of the three parts (SJ1). */
export function sameJob(parts: Sameness): Is {
  const all = Object.values(parts)
  if (all.includes("other")) return "other"
  return all.includes("unknown") ? "unknown" : "same"
}
