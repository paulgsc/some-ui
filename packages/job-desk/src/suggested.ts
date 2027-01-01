import { addDays, assertNever } from "@some-ui/core-utils"
import { z } from "zod"

import { AppliedPartSchema, BOARDS, NOT_STATED } from "./application"
import {
  oneLine,
  type PagePosting,
  type Posting,
  postingRef,
  type Reading,
} from "./boards"
import { isSameName, nameForms } from "./company-name"
import { folded } from "./fingerprint"
import { RUN_HOSTS } from "./policy"
import {
  type GetPage,
  isForNow,
  isRefusal,
  type PageReading,
  pageReader,
  type Refusals,
  siteOf,
} from "./posting-page"
import { type Get, readPostings } from "./read-postings"
import { sameJob, sameness } from "./same-job"
import { IdSchema, parseWith, type Parsed } from "./shared"

/**
 * A job a board suggested by email, looked for where an agent may read it
 * (#4721, JC20). The email names a title, a company and a place, and holds no
 * posting; the board's own pages refuse agents. So a session searches the web
 * with `searchesFor`, hands back every link that may be the job, and
 * `findSuggested` reads them and decides by code whether one is that job.
 *
 * It never guesses: a posting whose title or company may be another's, or that
 * isn't whole, leaves the suggestion unread, which is never the same as poor.
 * Where the job is, when its page isn't plain, is the run's to read: `place`.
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
  // The end alone: a pattern over a whole line of dots goes over it again for each.
  const isCutShort = (l: string): boolean =>
    /(?:…|\.{3})[^\p{L}\p{N}]{0,10}(?:(?:read|see|show|view) more)?[^\p{L}\p{N}]{0,10}$/iu.test(
      l.slice(-40)
    )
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
      /** `copy` is another site's: the employer's own page wasn't found, or is among those `tried`. */
      readonly from: "hiring-system" | "copy"
      readonly link: string
      /**
       * `unsure`: the posting's `places` hold something other than the place
       * suggested, or nothing. Whether it is that job, and where I may work it
       * from, is to be read in the posting first.
       */
      readonly place: "same" | "unsure"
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
  readonly place: "same" | "unsure"
  readonly posting: Posting
  readonly from: "hiring-system" | "copy"
}

/** What reading one link came to. */
type Outcome =
  /** The job, read whole and open. */
  | ({ readonly is: "the-job" } & Match)
  /** The job, ended since the email, by its employer's own page. */
  | { readonly is: "its-end"; readonly link: string }
  /** Another job's page, as far as its words say. */
  | { readonly is: "another"; readonly why: string }
  /** Nothing is there now, or what is there ended. */
  | { readonly is: "over"; readonly why: string }
  /** It may be the job, and may be open: refused, barred, in part, or not understood. */
  | { readonly is: "unknown"; readonly why: string }
  | { readonly is: "no-answer"; readonly why: string }

/**
 * Whether each outcome leaves it sure that the job isn't open there. A job is
 * called closed only when every link's does, since calling an open one closed
 * loses it for good. Another job's page doesn't: "NYC" for "New York", or "Sr."
 * for "Senior", is enough to take the job for another. A new outcome has to say
 * here.
 */
const IS_SURELY_NOT_OPEN: Readonly<Record<Outcome["is"], boolean>> = {
  "the-job": false,
  "its-end": true,
  another: false,
  over: true,
  unknown: false,
  "no-answer": false,
}

const isPageOfHiringSystem = (link: string): boolean =>
  URL.canParse(link) && PAGE_HIRING_SYSTEMS.includes(new URL(link).hostname)

/** Where a match is from: a board by its name, since one may have two hosts. */
const sourceOf = ({ link, posting }: Match): string =>
  posting.source === "page" ? siteOf(link) : posting.source

/**
 * What the matches of one kind of place come to. One site with two postings
 * that both fit can't say which was suggested, unless they read alike.
 */
function pick<M extends Match>(
  matches: ReadonlyArray<M>
): M | "several" | null {
  const isSplit = matches.some((a) =>
    matches.some(
      (b) =>
        sourceOf(a) === sourceOf(b) &&
        oneLine(a.posting.description) !== oneLine(b.posting.description)
    )
  )
  if (isSplit) return "several"
  return matches[0] ?? null
}

/**
 * The match to read: one surely where it was suggested, before one that names
 * that city, before any other; and of those, the employer's own before a copy.
 * Several that are each somewhere else can't say which was suggested.
 */
function bestOf<M extends Match>(
  job: Suggested,
  all: ReadonlyArray<M>
): M | "several" | null {
  const isRemote = /\bremote\b/i.test(job.location)
  const [said = ""] = job.location.replace(/^hybrid\b.*\bin /i, "").split(",")
  const city =
    isRemote || job.location === NOT_STATED ? null : ` ${folded(said)} `
  const whereOf = (m: M): string => m.posting.places?.join("; ") ?? ""
  const there = all.filter((m) => m.place === "same")
  const named = all.filter(
    (m) => city !== null && ` ${folded(whereOf(m))} `.includes(city)
  )
  const near = there.length > 0 ? there : named
  if (near.length === 0 && city !== null && new Set(all.map(whereOf)).size > 1)
    return "several"
  const pool = near.length > 0 ? near : all
  const own = pool.filter((m) => m.from === "hiring-system")
  return pick(own.length > 0 ? own : pool)
}

/** A posting put up longer before the email than this is an earlier opening's. */
const MAX_DAYS_UP = 60

/**
 * Whether an ended posting is the end of the job suggested. The board said it
 * was open on the email's day, and calling an open job closed loses it for
 * good: so only the employer's own page says so, of a posting put up by the
 * email's day, not long before it, and ended no earlier than it.
 */
const isEndOf = (
  job: Suggested,
  from: Match["from"],
  { on, posting }: { on: string | null; posting: PagePosting }
): boolean =>
  from === "hiring-system" &&
  on !== null &&
  on >= job.on &&
  posting.postedOn !== null &&
  posting.postedOn <= job.on &&
  posting.postedOn >= addDays(job.on, -MAX_DAYS_UP)

type ReadLink = (link: string) => Promise<PageReading | Reading>

/**
 * Reads each link by its board, or as a page. A site that refused is asked
 * nothing more, whichever way it is read. The boards' own public answers are
 * read as the daily run reads them, their terms looked at by hand (#1902); any
 * other site's `robots.txt` is asked.
 */
function linkReader({ get, getPage, now, refused }: Means): ReadLink {
  const page = pageReader(getPage, now, refused)
  return async (link) => {
    if (postingRef(link) === null) return page(link)
    const down: Array<string> = []
    const minding: Get = async (url) => {
      const site = siteOf(url)
      const before = refused.get(site)
      if (before !== undefined) {
        if (isForNow(before)) down.push(`${site} answered ${String(before)}`)
        throw new Error(`${site} refused`)
      }
      try {
        const answer = await get(url)
        if (isRefusal(answer.status)) refused.set(site, answer.status)
        if (answer.status >= 500 || isForNow(answer.status))
          down.push(`${site} answered ${String(answer.status)}`)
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

/** What one link's reading says of `job`. */
function outcomeOf(
  job: Suggested,
  link: string,
  reading: PageReading | Reading
): Outcome {
  switch (reading.kind) {
    case "no-answer": {
      return { is: "no-answer", why: reading.why }
    }
    case "unreadable": {
      return { is: "unknown", why: reading.why }
    }
    case "gone":
    case "closed": {
      return { is: "over", why: "it is gone" }
    }
    case "open":
    case "ended": {
      const { posting } = reading
      const parts = sameness(job, posting)
      if (parts === null)
        return { is: "unknown", why: "it names no job of its own" }
      const verdict = sameJob(parts)
      const { place, ...names } = parts
      if (verdict !== "same") {
        const which = Object.entries(names)
          .filter(([, is]) => is === verdict)
          .map(([part]) => part)
          .join(" and ")
        const isNamedAlike =
          names.company !== "same" &&
          posting.company !== null &&
          isSameName(nameForms(job.company), nameForms(posting.company))
        const but = isNamedAlike ? "; its company is written another way" : ""
        return verdict === "other"
          ? { is: "another", why: `its ${which} is another${but}` }
          : {
              is: "unknown",
              why: `its ${which} can't be told to be the same${but}`,
            }
      }
      const from =
        posting.source !== "page" || isPageOfHiringSystem(link)
          ? "hiring-system"
          : "copy"
      if (reading.kind === "ended") {
        // Another city's opening may have ended, and this one not.
        if (place === "unsure")
          return { is: "unknown", why: "it ended, and its place isn't plain" }
        if (isEndOf(job, from, reading)) return { is: "its-end", link }
        // A page's words can be another job's, or mean something else.
        return reading.on === null
          ? { is: "unknown", why: "it says that it is over" }
          : { is: "over", why: "it is an older posting, or a copy that ended" }
      }
      return from === "copy" && !isWhole(posting.description)
        ? { is: "unknown", why: "it is a part of the posting" }
        : { is: "the-job", link, place, posting, from }
    }
    default: {
      return assertNever(reading)
    }
  }
}

async function find(
  job: Suggested,
  links: ReadonlyArray<string>,
  means: Means
): Promise<Found> {
  const read = linkReader(means)
  const outcomes: Array<{ readonly link: string } & Outcome> = []
  // One at a time, so a site's first refusal is its last request.
  for (const link of new Set(links.map((l) => l.trim()))) {
    if (means.isLate()) {
      outcomes.push({ is: "no-answer", why: "no time was left for it", link })
      continue
    }
    // oxlint-disable-next-line no-await-in-loop -- in turn, as above
    outcomes.push({ ...outcomeOf(job, link, await read(link)), link })
  }
  const all = outcomes.filter((o) => o.is === "the-job")
  const best = bestOf(job, all)
  const tried = outcomes.flatMap((o): ReadonlyArray<Tried> => {
    if (o === best) return []
    if (o.is === "its-end")
      return [{ link: o.link, why: "the employer's own page says it ended" }]
    if (o.is !== "the-job") return [{ link: o.link, why: o.why }]
    const at = o.posting.places?.join("; ") ?? ""
    return [{ link: o.link, why: `it may be the job too: ${at || "no place"}` }]
  })
  if (best === "several") {
    return { id: job.id, kind: "unreadable", why: "several-are", tried }
  }
  if (best !== null) {
    const { link, place, posting, from } = best
    return { id: job.id, kind: "read", from, link, place, posting, tried }
  }
  const end = outcomes.find((o) => o.is === "its-end")
  if (end !== undefined && outcomes.every((o) => IS_SURELY_NOT_OPEN[o.is])) {
    return { id: job.id, kind: "closed", link: end.link, tried }
  }
  const why = outcomes.some((o) => o.is === "no-answer")
    ? "no-answer"
    : "none-is-it"
  return { id: job.id, kind: "unreadable", why, tried }
}

/** What a suggestion is looked for with. */
export type Means = {
  readonly get: Get
  readonly getPage: GetPage
  readonly now: Date
  /** Whether to read no further link, so what is read already is kept. */
  readonly isLate: () => boolean
  /** Kept across a run's suggestions, and added to. */
  readonly refused: Refusals
}

/** What came of one suggestion: the searches to do, or its posting. */
export async function findSuggested(
  job: Suggested,
  means: Means
): Promise<Found> {
  return job.links === undefined
    ? { id: job.id, kind: "to-search", searches: searchesFor(job) }
    : find(job, job.links, means)
}
