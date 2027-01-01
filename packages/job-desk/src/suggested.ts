import { addDays } from "@some-ui/core-utils"
import { z } from "zod"

import { AppliedPartSchema, BOARDS, NOT_STATED } from "./application"
import {
  companyName,
  type PagePosting,
  type Posting,
  postingRef,
  type Reading,
} from "./boards"
import { role } from "./fingerprint"
import { RUN_HOSTS } from "./policy"
import {
  type GetPage,
  isRefusal,
  type PageReading,
  pageReader,
  siteOf,
} from "./posting-page"
import { type Get, readPostings } from "./read-postings"
import { IdSchema, parseWith, type Parsed } from "./shared"
import { stateName } from "./us-states"

/**
 * A job a board suggested by email, looked for where an agent may read it
 * (#4721, JC20). The email names a title, a company and a place, and holds no
 * posting; the board's own pages refuse agents. So a session searches the web
 * with `searchesFor`, hands back every link that may be the job, and
 * `findSuggested` reads them and decides by code whether one is that job.
 *
 * It never guesses: a posting that may be another job, or that isn't whole,
 * leaves the suggestion unread, which is never the same as poor.
 */

/** The most links read for one suggestion; the first are the session's likeliest. */
const MAX_LINKS = 8

const SuggestedSchema = z.array(
  z.strictObject({
    id: IdSchema,
    company: AppliedPartSchema,
    title: AppliedPartSchema,
    /** As the email gives it, or `NOT_STATED`. */
    location: AppliedPartSchema,
    board: z.enum(BOARDS),
    /** The day the email was sent: the job was open then, so the board says. */
    on: z.iso.date(),
    /** What the searches found; absent until they are done. */
    links: z.array(z.string().min(1)).max(MAX_LINKS).optional(),
  })
)

export type Suggested = z.infer<typeof SuggestedSchema>[number]

export function parseSuggested(
  raw: string
): Parsed<z.infer<typeof SuggestedSchema>> {
  return parseWith(SuggestedSchema, "a list of suggested jobs", raw)
}

/** Hiring systems read as pages: an employer posts there itself. */
const PAGE_HIRING_SYSTEMS: ReadonlyArray<string> = ["jobs.workable.com"]

type Search = {
  readonly query: string
  /** The only hosts to search; null for the whole web. */
  readonly hosts: ReadonlyArray<string> | null
}

/** The searches that may find a suggestion's posting, the likeliest first. */
function searchesFor(
  job: Pick<Suggested, "company" | "title">
): ReadonlyArray<Search> {
  const query = `${job.title} ${job.company}`
  return [
    {
      query,
      hosts: [
        ...RUN_HOSTS.greenhouse,
        ...RUN_HOSTS.lever,
        ...RUN_HOSTS.ashby,
        ...PAGE_HIRING_SYSTEMS,
      ],
    },
    { query: `${query} job`, hosts: null },
  ]
}

const plain = (value: string): string =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

/** "Hybrid remote in Oakland, CA" is a job in Oakland; "Remote in Oakland, CA" is remote. */
const IN =
  /^\s*(?:hybrid(?:\s+remote)?|on-?site|remote)(?:(?:\s+work)?\s+in\s+|\s*[-–:|]\s*)/i
const isRemote = (place: string): boolean =>
  /\bremote\b/i.test(place) && !/^\s*hybrid\b/i.test(place)

/** The country all the suggestions are in, by each of its names. */
const HOME = /^(?:us|usa|u s|u s a|(?:the )?united states(?: of america)?)$/
const isHome = (said: string): boolean => HOME.test(plain(said))

/**
 * A place's city and region, each null when it names none. A region is a
 * state, or a country other than `HOME`: "Paris, France" is not in Texas.
 */
function cityOf(place: string): { city: string | null; region: string | null } {
  const parts = place
    .replace(IN, "")
    .replace(/\s*[-–|]\s*(?:hybrid|on-?site|remote)\s*$/i, "")
    // "Washington DC", with no comma.
    .replace(/([^,\s])\s+([A-Z]{2})$/, (said, end: string, code: string) =>
      stateName(code) === null ? said : `${end}, ${code}`
    )
    .replace(/\s\d{5}(?:-\d{4})?\b/g, "")
    .replace(/\([^()]*\)/g, "")
    .split(",")
    // A street comes before its city.
    .filter(
      (said, i, all) => !(i === 0 && all.length > 2 && /^\s*\d/.test(said))
    )
  // Some boards write the country first: "US, CA, Oakland".
  const [first = "", ...rest] =
    parts.length > 2 && isHome(parts[0] ?? "") ? parts.reverse() : parts
  const regionOf = (said: string): string | null => {
    if (isHome(said)) return null
    const bare = plain(said.replaceAll(".", "")).replace(
      /^us (?=[a-z]{2}$)/,
      ""
    )
    return bare === "" ? null : (stateName(bare) ?? bare)
  }
  const region = rest.map(regionOf).find((r) => r !== null) ?? null
  const city = plain(first)
    .replace(/^st (?=.)/, "saint ")
    .replace(/^new york city$/, "new york")
  // A state alone names no city, but for the one always written so.
  return region === null && city !== "new york" && stateName(city) !== null
    ? { city: null, region: stateName(city) }
    : { city: city || null, region }
}

/** Whether a place is in `HOME`, by its country or a state of it, or is anywhere. */
function isAtHome(place: string): boolean {
  const bare = plain(place)
    .replace(/\b(?:remote|anywhere|worldwide|work|from|in)\b/g, " ")
    .trim()
  if (bare === "" || isHome(bare) || stateName(bare) !== null) return true
  if (place.split(/[,()]/).some(isHome)) return true
  const { region } = cityOf(place)
  return region !== null && stateName(region) !== null
}

/** Whether a posting is where a suggestion says its job is. */
function isThere(
  location: string,
  { places, remote }: { places: ReadonlyArray<string>; remote: boolean }
): boolean {
  if (location === NOT_STATED) return true
  // "United States", or "Remote in United States": a remote job open there.
  if (isHome(location.replace(IN, ""))) {
    return (
      places.some(isHome) ||
      (remote && (places.length === 0 || places.some(isAtHome)))
    )
  }
  if (isRemote(location)) {
    return remote && (places.length === 0 || places.some(isAtHome))
  }
  const wanted = cityOf(location)
  return places
    .map(cityOf)
    .some(
      ({ city, region }) =>
        city !== null &&
        city === wanted.city &&
        (region === null || wanted.region === null || region === wanted.region)
    )
}

const WAY = String.raw`(?:100%\s*|fully\s+)?(?:remote|hybrid|on-?site)`
/**
 * "Remote Support Engineer" supports from afar, and a "Hybrid Cloud Engineer"
 * builds one, so but for a plain "Remote Data Engineer" a mark must set it off.
 */
const WAY_FIRST = new RegExp(
  String.raw`^\s*(?:${WAY}\s*[:|,–-]+\s*|(?:100%\s*|fully\s+)?remote\s+(?!(?:access|control|desktop|hands|monitoring|operations|sensing|support)\b))`,
  "i"
)
const WAY_LAST = new RegExp(
  String.raw`(?:[\s:|,–-]+)${WAY}(?:[\s,–-]+(?:us|usa|united states))?\s*$`,
  "i"
)
const WAY_ASIDE = new RegExp(
  String.raw`[([]\s*${WAY}\b[^()[\]]{0,60}[)\]]`,
  "gi"
)

/**
 * A title as `role` compares it. How the job is worked is its place, not its
 * title; and C++ and C# are two languages.
 */
function titleOf(title: string): string {
  const bare = title
    .replace(WAY_ASIDE, " ")
    .replace(WAY_FIRST, "")
    .replace(WAY_LAST, "")
  return (bare.trim() === "" ? title : bare)
    .replaceAll("+", " plus ")
    .replaceAll("#", " sharp ")
}

/** Why a posting isn't the job suggested, or null when it is. */
export function differs(
  job: Pick<Suggested, "company" | "title" | "location">,
  posting: Posting
): string | null {
  if (posting.source === "hackerNews") return "it names no job of its own"
  const [mine, theirs] = [
    { company: companyName(job.company), title: titleOf(job.title) },
    { company: companyName(posting.company), title: titleOf(posting.title) },
  ]
  if (role(mine) !== role(theirs)) {
    return role({ ...mine, title: "" }) === role({ ...theirs, title: "" })
      ? "its title is another"
      : "its company is another"
  }
  return isThere(job.location, posting) ? null : "its place is another"
}

const ASKS =
  /\b(?:requirements?|qualifications?|required|must[- ]haves?|skills|(?:your|relevant|preferred|work) experience|what (?:you['’]?ll|you will|you) (?:bring|need|have)|what we(?:['’]re| are) looking for|who you are|you have(?! (?:the|a|an)\b)|you bring|about you|ideal candidate|your (?:profile|background)|looking for|you(?:['’]ll| will)? need)\b|^\W*experience\W*$/i
/** A heading of what they give, though it may say "required" too. */
const GIVES = /\b(?:we offer|benefits|perks|no experience)\b/i
const ITEM = /^\s*(?:[*•●·▪◦‣–-]|\d+[.)])\s+\S/
/** A line by which a page says that the rest is elsewhere. */
const CUT =
  /^\W*(?:(?:click here to |sign in to |log in to |register to )?(?:(?:read|see|show|view) more|(?:read|see|show|view) (?:the |this )?(?:full|whole|complete|original) (?:job|description|posting|listing|details|text)\b.*)|continue reading)\W*$/i

/**
 * Whether a republished description holds what the job asks for: a heading of
 * it and a list under it, and no cut. A teaser with a "read more" is a part,
 * and a part scored would call a job good or poor on a guess.
 */
export function isWhole(description: string): boolean {
  const lines = description
    .replace(/\[(?:https?:|\/)[^[\]\s]{1,2000}\]/gi, "")
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== "")
  if (lines.some((l) => l.length <= 80 && CUT.test(l))) return false
  const isCutShort = (l: string): boolean =>
    /(?:…|\.{3})\W*(?:(?:read|see|show|view) more)?\W*$/i.test(l)
  if (
    lines.some(
      (l, i) => isCutShort(l) && (ITEM.test(l) || i >= lines.length - 3)
    )
  ) {
    return false
  }
  return lines.some(
    (line, i) =>
      !ITEM.test(line) &&
      line.trim().length <= 120 &&
      ASKS.test(line) &&
      !GIVES.test(line) &&
      lines.slice(i + 1, i + 4).filter((l) => ITEM.test(l)).length >= 2
  )
}

/** A link that didn't give the job, with why, for the one who looks into it. */
type Tried = { readonly link: string; readonly why: string }

/** What came of looking for a suggestion's posting. */
export type Found = { readonly id: string } & (
  | { readonly kind: "to-search"; readonly searches: ReadonlyArray<Search> }
  | {
      readonly kind: "read"
      /** `copy` is another site's: the employer's own page wasn't found. */
      readonly from: "hiring-system" | "copy"
      readonly link: string
      readonly posting: Posting
      readonly tried: ReadonlyArray<Tried>
    }
  /** The job itself was found where its employer posts, ended since the email. */
  | {
      readonly kind: "closed"
      readonly link: string
      readonly tried: ReadonlyArray<Tried>
    }
  | {
      readonly kind: "unreadable"
      /** `no-answer`: a site didn't answer, so another day may read it. */
      readonly why: "none-is-it" | "several-are" | "no-answer"
      readonly tried: ReadonlyArray<Tried>
    }
)

type Match = {
  readonly link: string
  readonly posting: Posting
  readonly from: "hiring-system" | "copy"
  readonly ended: boolean
}

const isPageOfHiringSystem = (link: string): boolean =>
  URL.canParse(link) && PAGE_HIRING_SYSTEMS.includes(new URL(link).hostname)

/** Where a match is from: a board by its name, since one may have two hosts. */
const placeOf = ({ link, posting }: Match): string =>
  posting.source === "page" ? siteOf(link) : posting.source

/**
 * What the matches of one kind of place come to, an open one before one that
 * ended. One site with two postings that both fit can't say which was
 * suggested, unless they read alike.
 */
function pick(matches: ReadonlyArray<Match>): Match | "several" | null {
  const isSplit = matches.some((a) =>
    matches.some(
      (b) =>
        placeOf(a) === placeOf(b) &&
        plain(a.posting.description) !== plain(b.posting.description)
    )
  )
  if (isSplit) return "several"
  return matches.find((m) => !m.ended) ?? matches[0] ?? null
}

/** A posting put up longer before the email than this is an earlier opening's. */
const MAX_DAYS_UP = 60

/**
 * Whether an ended posting is the end of the job suggested. The board said it
 * was open on the email's day, and calling an open job closed loses it for
 * good: so only the employer's own page says so, of a posting put up not long
 * before the email and ended no earlier than it.
 */
const isEndOf = (
  job: Suggested,
  from: Match["from"],
  { on, posting }: { on: string | null; posting: PagePosting }
): boolean =>
  from === "hiring-system" &&
  // With no place to tell it by, it may be another opening of that name.
  job.location !== NOT_STATED &&
  on !== null &&
  on >= job.on &&
  posting.postedOn !== null &&
  posting.postedOn >= addDays(job.on, -MAX_DAYS_UP)

type ReadLink = (link: string) => Promise<PageReading | Reading>

/**
 * Reads each link by its board, or as a page. A site that refused is asked
 * nothing more, whichever way it is read. The boards' own public answers are
 * read as the daily run reads them, their terms looked at by hand (#1902); any
 * other site's `robots.txt` is asked.
 */
function linkReader(get: Get, getPage: GetPage, now: Date): ReadLink {
  const refused = new Set<string>()
  const page = pageReader(getPage, now, refused)
  return async (link) => {
    if (postingRef(link) === null) return page(link)
    const down: Array<string> = []
    const minding: Get = async (url) => {
      const site = siteOf(url)
      if (refused.has(site)) throw new Error(`${site} refused`)
      try {
        const answer = await get(url)
        if (isRefusal(answer.status)) refused.add(site)
        if (answer.status >= 500) down.push(`${site} answered ${answer.status}`)
        return answer
      } catch (error) {
        down.push(`${site} didn't answer`)
        throw error
      }
    }
    const [reading] = await readPostings([link], minding)
    const [why] = down
    if (why !== undefined) return { kind: "no-answer", why }
    return reading ?? { kind: "unreadable", why: "it gave nothing" }
  }
}

async function find(
  job: Suggested,
  links: ReadonlyArray<string>,
  read: ReadLink
): Promise<Found> {
  const tried: Array<Tried> = []
  const matches: Array<Match> = []
  let isUnanswered = false
  // One at a time, so a site's first refusal is its last request.
  for (const link of new Set(links.map((l) => l.trim()))) {
    // oxlint-disable-next-line no-await-in-loop -- in turn, as above
    const reading = await read(link)
    if (reading.kind === "closed") {
      // It names no job any more, so it can't be told to be this one.
      const why = "it is closed, and no longer says which job it was"
      tried.push({ link, why })
      continue
    }
    if (reading.kind === "unreadable" || reading.kind === "no-answer") {
      isUnanswered ||= reading.kind === "no-answer"
      tried.push({ link, why: reading.why })
      continue
    }
    const { posting } = reading
    const from =
      posting.source !== "page" || isPageOfHiringSystem(link)
        ? "hiring-system"
        : "copy"
    const isEnded = reading.kind === "ended"
    const why =
      differs(job, posting) ??
      (isEnded && !isEndOf(job, from, reading)
        ? "it is an older posting, or a copy that ended"
        : null) ??
      (from === "copy" && !isWhole(posting.description)
        ? "it is a part of the posting"
        : null)
    if (why === null) matches.push({ link, posting, from, ended: isEnded })
    else tried.push({ link, why })
  }
  const own = matches.filter((m) => m.from === "hiring-system")
  // An ended page of the employer's doesn't stand over a copy still open.
  const best = pick(own.some((m) => !m.ended) ? own : matches)
  if (best === "several") {
    return { id: job.id, kind: "unreadable", why: "several-are", tried }
  }
  // Nor while a site that didn't answer may yet say it is open.
  if (best === null || (best.ended && isUnanswered)) {
    const why = isUnanswered ? "no-answer" : "none-is-it"
    return { id: job.id, kind: "unreadable", why, tried }
  }
  const { link, posting, from, ended } = best
  return ended
    ? { id: job.id, kind: "closed", link, tried }
    : { id: job.id, kind: "read", from, link, posting, tried }
}

/** What came of each suggestion, in order: the searches to do, or its posting. */
export async function findSuggested(
  jobs: ReadonlyArray<Suggested>,
  { get, getPage, now }: { get: Get; getPage: GetPage; now: Date }
): Promise<ReadonlyArray<Found>> {
  const read = linkReader(get, getPage, now)
  const found: Array<Found> = []
  for (const job of jobs) {
    found.push(
      job.links === undefined
        ? { id: job.id, kind: "to-search", searches: searchesFor(job) }
        : // oxlint-disable-next-line no-await-in-loop -- one site's requests in turn
          await find(job, job.links, read)
    )
  }
  return found
}
