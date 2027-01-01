import { addDays, isRecord } from "@some-ui/core-utils"
import robotsParser from "robots-parser"
import { z } from "zod"

import {
  amounts,
  companyName,
  oneLine,
  posted,
  saysRemote,
  textOf,
  type PagePosting,
  type Reading,
} from "./boards"
import { postingInText, saysEnded } from "./posting-text"
import { cityOf, type Where } from "./same-job"

/**
 * One posting read from its own web page, by the structured data job sites
 * carry for search engines (schema.org's `JobPosting`, as JSON-LD). It reads a
 * hiring system the run has no reader for (Workable) and a site that
 * republishes a posting whole (#4721).
 *
 * Only where an agent may read: a site's `robots.txt` is asked first, a board
 * that refuses agents is never opened, and the first refusal ends that site for
 * the run.
 */

/** One HTTPS GET that follows no redirect: `location` is where one leads. */
export type GetPage = (
  url: string
) => Promise<{ status: number; body: string; location: string | null }>

/**
 * Boards whose pages refuse agents, in any country, and their short links:
 * nothing on them is opened (ROUTINE.md §3, #1902).
 */
const REFUSES_AGENTS =
  /(?:^|\.)(?:(?:indeed|linkedin|glassdoor)\.[a-z]{2,}(?:\.[a-z]{2,})?|lnkd\.in|indeedhi\.re)\.?$/i

/**
 * Who asks: any agent, and Anthropic's by name, since what is read goes to
 * Claude. A site that turns one of them away is not read.
 */
const AGENTS = [
  "*",
  "Claude-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-Web",
  "anthropic-ai",
]

const MAX_REDIRECTS = 3
/** Longer than any posting's page seen, in characters. */
const MAX_PAGE = 3_000_000
/** A title, a company or a place is cut here, before anything searches it. */
const MAX_PART = 300
/** More places, employers or duties than any posting seen names. */
const MAX_MANY = 100

/** A `robots.txt` past this is read no further, as Google's reader does. */
const MAX_ROBOTS = 500_000
/** A path, or a rule's pattern, past these could hold the reader up. */
const MAX_PATH = 2_000
const MAX_STARS = 8

const REFUSALS: ReadonlySet<number> = new Set([401, 403, 407, 429, 451])
export const isRefusal = (status: number): boolean => REFUSALS.has(status)
/** "Too many requests" says to come back another day; the others, never. */
export const isForNow = (status: number): boolean => status === 429

/** Each site that refused in this run, by the status it refused with. */
export type Refusals = Map<string, number>

/** A site's name for remembering that it refused: `www.` or not is one site. */
export const siteOf = (url: string): string =>
  new URL(url).hostname.replace(/^www\./, "").replace(/\.$/, "")

const words = z.string().trim().min(1)
/** One of a thing, or a list of them: schema.org allows either. */
const many = <T>(one: z.ZodType<T>): z.ZodType<Array<T>> =>
  z.preprocess(
    (said) =>
      said == null
        ? said
        : // Cut before anything reads each: no posting names so many of a thing.
          (Array.isArray(said) ? said : [said]).slice(0, MAX_MANY),
    z.array(one)
  )
const part = words.transform((said) => oneLine(textOf(said.slice(0, MAX_PART))))
const named = many(
  z.union([part, z.object({ name: part }).transform((o) => o.name)])
).transform((names, ctx) => {
  const [first] = names
  if (first !== undefined) return first
  ctx.addIssue("names none")
  return z.NEVER
})

/** A section some sites keep apart: a text, or a list of them. */
const section = many(z.string())
  .transform((said) =>
    said.length > 1
      ? `<ul>${said.map((s) => `<li>${s}</li>`).join("")}</ul>`
      : (said[0] ?? "")
  )
  .nullish()
  .catch(null)

const amount = z.coerce.number().positive().nullish().catch(null)

const JobPostingSchema = z.object({
  title: part,
  description: words,
  /** Workable keeps its two sections apart from the description. */
  requirementsSection: section,
  benefitsSection: section,
  qualifications: section,
  experienceRequirements: section,
  datePosted: words.refine((at) => !Number.isNaN(new Date(at).getTime())),
  validThrough: z.string().nullish().catch(null),
  hiringOrganization: named,
  /** Where it is, and where a remote one is open to: read by `placesIn`, whatever their shape. */
  applicantLocationRequirements: z.unknown().optional(),
  jobLocation: z.unknown().optional(),
  eligibilityToWorkRequirement: z.unknown().optional(),
  jobLocationType: z.unknown().optional(),
  employmentType: many(z.string()).nullish().catch(null),
  baseSalary: z
    .object({
      currency: words,
      value: z.object({
        value: amount,
        minValue: amount,
        maxValue: amount,
        unitText: z.string().nullish(),
      }),
    })
    .nullish()
    .catch(null),
})

type JobPosting = z.infer<typeof JobPostingSchema>

const isJobPosting = (node: unknown): boolean =>
  isRecord(node) &&
  [node["@type"]]
    .flat()
    .some((type) =>
      /^(?:https?:\/\/schema\.org\/)?JobPosting$/.test(String(type))
    )

/** A script's JSON, however a site wrapped it, or undefined for none. */
function jsonIn(script: string): unknown {
  // Its own brackets end a CDATA section; past them, what isn't JSON is wrapping.
  const inner = script.replace("<![CDATA[", "").replace(/\]\]>\s*$/, "")
  const end = Math.max(inner.lastIndexOf("}"), inner.lastIndexOf("]")) + 1
  const bare = inner.slice(0, end).replace(/^[^{[]*/, "")
  // A raw line break inside a string is no JSON; as a space it is, everywhere.
  // oxlint-disable-next-line no-control-regex -- the point is to replace control characters
  for (const text of [bare, bare.replace(/[\u0000-\u001f]/g, " ")]) {
    try {
      const facts: unknown = JSON.parse(text)
      // What nests too deep to be told one from another is none either.
      JSON.stringify(facts)
      return facts
    } catch {
      continue
    }
  }
  return undefined
}

/**
 * Every `JobPosting` a page's JSON-LD holds, each once, a list's, a
 * `@graph`'s or a `mainEntity` among them.
 */
function jobPostingsIn(html: string): ReadonlyArray<unknown> {
  const nodes = html
    .split(/<script\b/i)
    .slice(1)
    .flatMap((script) => {
      const open = script.indexOf(">")
      if (!/ld(?:\+|&#x2b;|&#43;)json/i.test(script.slice(0, open))) return []
      return [jsonIn(script.slice(open + 1).split(/<\/script/i, 1)[0] ?? "")]
    })
    .flat()
    .flatMap((node: unknown) =>
      isRecord(node) ? [node, node["@graph"], node["mainEntity"]].flat() : []
    )
    .filter(isJobPosting)
  return [...new Map(nodes.map((n) => [JSON.stringify(n), n])).values()]
}

/** HTML, HTML escaped once more, or plain text with its lines, as text. */
function said(html: string): string {
  if (/<\/?[a-z][^<>]{0,200}>/i.test(html)) return textOf(html).trim()
  if (/&lt;\/?[a-z]/i.test(html)) return textOf(textOf(html)).trim()
  return textOf(html.replaceAll("\n", "<br>")).trim()
}

/** How much of what a page says of where is kept: no posting seen says a tenth of it. */
const MAX_WORDS = 300
const MAX_DEEP = 20

/**
 * What a page's facts say of where, in its own words, whatever their shape: a
 * line for each thing in a list, and a word at the end when there was more.
 * Only what names a thing's kind is left out (`@type`, `@context`).
 */
function wordsOf(facts: ReadonlyArray<unknown>): ReadonlyArray<string> {
  let left = MAX_WORDS
  const wordsIn = (value: unknown, deep: number): ReadonlyArray<string> => {
    if (left === 0) return []
    if (typeof value === "object" && value !== null) {
      if (deep > MAX_DEEP) {
        left = 0
        return []
      }
      const words: Array<string> = []
      for (const key in value) {
        if (left === 0) break
        if (key !== "@type" && key !== "@context")
          words.push(...wordsIn(Reflect.get(value, key), deep + 1))
      }
      return words
    }
    const whole = value == null ? "" : oneLine(String(value))
    const raw = whole.slice(0, MAX_PART)
    if (raw === "") return []
    left -= 1
    return [whole.length > MAX_PART ? `${raw}…` : raw]
  }
  const lines: Array<string> = []
  for (const fact of facts.flatMap((f): ReadonlyArray<unknown> =>
    Array.isArray(f) ? f : [f]
  )) {
    if (left === 0) break
    const line = wordsIn(fact, 0).join(", ")
    if (line !== "") lines.push(line)
  }
  return left === 0 ? [...lines, "and more"] : [...new Set(lines)]
}

const typed = { "@type": z.string().optional() }
const Here = z.string().regex(/^(?:US|USA|United States)$/)
const HereSchema = z.union([Here, z.strictObject({ ...typed, name: Here })])
/** A city, its state and this country, as most sites write an address. */
const CitySchema = z.strictObject({
  ...typed,
  address: z.strictObject({
    ...typed,
    streetAddress: z
      .string()
      .regex(/^\d[^,]*$/)
      .nullish(),
    postalCode: z
      .union([z.literal(""), z.string().regex(/^\d{5}(?:-\d{4})?$/)])
      .nullish(),
    addressLocality: z.string().regex(/^[\p{L}\p{M}.'’ -]{1,80}$/u),
    addressRegion: z.string(),
    addressCountry: HereSchema,
  }),
})
/** This country alone, as a place or as where a remote job is open to. */
const CountrySchema = z.union([
  HereSchema,
  z.strictObject({
    ...typed,
    address: z.strictObject({ ...typed, addressCountry: HereSchema }),
  }),
])

const oneOf = (value: unknown): unknown => {
  const all: ReadonlyArray<unknown> = Array.isArray(value) ? value : [value]
  return all.length === 1 ? all[0] : value
}

/**
 * Where the job is, when its facts say it in one of two ways and nothing more:
 * one city of this country; or remote, and this country alone. Anything else,
 * a word or a field too many among them, is null.
 */
function whereOf(job: JobPosting): Where | null {
  const [at, type, openTo] = [
    job.jobLocation,
    job.jobLocationType,
    job.applicantLocationRequirements,
  ].map(oneOf)
  const isSaid = (value: unknown): boolean =>
    value !== undefined && value !== null
  const isHere = (value: unknown): boolean =>
    CountrySchema.safeParse(value).success
  if (isSaid(job.eligibilityToWorkRequirement)) return null
  if (isSaid(type)) {
    const said = [at, openTo].filter(isSaid)
    return type === "TELECOMMUTE" && said.length > 0 && said.every(isHere)
      ? { is: "remote-here" }
      : null
  }
  const city = CitySchema.safeParse(at)
  if (!city.success || (isSaid(openTo) && !isHere(openTo))) return null
  const { addressLocality, addressRegion } = city.data.address
  return cityOf(addressLocality, addressRegion)
}

/** A day alone is that day in Pacific time, not the evening before. */
const instantOf = (at: string): string =>
  /^\d{4}-\d{2}-\d{2}$/.test(at) ? `${at}T20:00:00Z` : at

/**
 * The day a page's `validThrough` names, once it is over anywhere, or null
 * while it isn't. Sites write the day as its midnight, in one zone or another,
 * so a time is read as its day, and given one more; one before the job was posted says nothing.
 */
function endedOn(
  { validThrough, datePosted }: JobPosting,
  now: Date
): string | null {
  const said = validThrough?.trim() ?? ""
  const at = new Date(said)
  const day =
    /^\d{4}-\d{2}-\d{2}/.exec(said)?.[0] ??
    (Number.isNaN(at.getTime()) ? "" : at.toISOString().slice(0, 10))
  if (day === "") return null
  const end = new Date(`${addDays(day, 1)}T23:59:59-12:00`)
  return end < now && end >= new Date(datePosted) ? day : null
}

function payOf({ baseSalary }: JobPosting): string | null {
  if (!baseSalary) return null
  const { value, minValue, maxValue, unitText } = baseSalary.value
  const [min, max] = [
    minValue ?? value ?? maxValue,
    maxValue ?? value ?? minValue,
  ]
  return min == null || max == null
    ? null
    : oneLine(`${baseSalary.currency} ${amounts(min, max)} ${unitText ?? ""}`)
}

function postingOf(job: JobPosting, url: string): PagePosting {
  const types = [job.jobLocationType].flat()
  const isRemote = types.some((t) => /^telecommute$/i.test(String(t)))
  const places = [
    ...wordsOf([
      job.jobLocation,
      types.filter((t) => !/^telecommute$/i.test(String(t))),
    ]),
    ...wordsOf([
      job.applicantLocationRequirements,
      job.eligibilityToWorkRequirement,
    ]).map((l) => `open to: ${l}`),
  ]
  const description = said(job.description)
  const sections = [
    ["Requirements", job.requirementsSection],
    ["Requirements", job.qualifications],
    ["Requirements", job.experienceRequirements],
    ["Benefits", job.benefitsSection],
  ].flatMap(([heading, section]) => {
    const text = said(section ?? "")
    return text === "" || description.includes(text)
      ? []
      : [`${heading ?? ""}\n${text}`]
  })
  return {
    source: "page",
    title: job.title,
    company: companyName(job.hiringOrganization),
    description: [description, ...sections].join("\n\n"),
    places,
    where: whereOf(job),
    remote: isRemote || saysRemote(null, places),
    jobType: job.employmentType?.join(", ") ?? null,
    pay: payOf(job),
    ...posted(instantOf(job.datePosted)),
    postedSince: null,
    applyUrl: url,
  }
}

/**
 * A page's reading: `ended` is a posting whose page says its day has passed,
 * given whole, so whoever asked can tell which job it was.
 */
export type PageReading =
  | Extract<Reading, { kind: "unreadable" }>
  | { kind: "open"; posting: PagePosting }
  /** `on` is the day it ended, null when the page doesn't say. */
  | { kind: "ended"; on: string | null; posting: PagePosting }
  | { kind: "gone" }
  /** The site didn't answer, or not now, so another day may. */
  | { kind: "no-answer"; why: string }

const notRead = (why: string): PageReading => ({ kind: "unreadable", why })

/** The one posting `html`, at `url`, is of: by its facts, else by its words. */
function postingOnPage(html: string, url: string, now: Date): PageReading {
  const [job, ...others] = jobPostingsIn(html)
  if (job === undefined) {
    const read = postingInText(html, url, now)
    return read === null
      ? notRead("its page doesn't say which job it is of")
      : read.ended
        ? { kind: "ended", on: null, posting: read.posting }
        : { kind: "open", posting: read.posting }
  }
  if (others.length > 0) return notRead("its page lists more than one posting")
  const parsed = JobPostingSchema.safeParse(job)
  if (!parsed.success) {
    const field = parsed.error.issues.at(0)?.path.join(".")
    return notRead(`its page's facts lack a part, at ${field || "their top"}`)
  }
  const posting = postingOf(parsed.data, url)
  const on = endedOn(parsed.data, now)
  // A page can say that it is over and leave its facts as they were.
  return on !== null || saysEnded(html, posting.title)
    ? { kind: "ended", on, posting }
    : { kind: "open", posting }
}

/** Workable's Markdown copy says no posted day; the same posting's page does. */
const pageOf = (url: URL): URL => {
  const [, id] = /^\/jobs\/([^/]+)\.md$/.exec(url.pathname) ?? []
  return url.hostname === "jobs.workable.com" && id
    ? new URL(`/view/${id}`, url)
    : url
}

/** An address no posting is at: this machine's, a private network's, or a number. */
function isNowhere(hostname: string): boolean {
  const host = hostname.replace(/\.$/, "")
  return (
    /^[\d.]+$/.test(host) ||
    host.startsWith("[") ||
    !host.includes(".") ||
    /\.(?:localhost|local|internal|lan|home|arpa)$/i.test(host)
  )
}

/** An address with each letter, figure and mark that needs no escape written plainly, so `/%6Aobs` is `/jobs`. */
const unescaped = (address: string): string =>
  address.replace(/%([0-9a-f]{2})/gi, (escape, code: string) => {
    const said = String.fromCodePoint(Number.parseInt(code, 16))
    return /[\w.~-]/.test(said) ? said : escape
  })

/** Whether `robots`, a site's `robots.txt`, lets an agent read `url` into a model. */
function mayRead(robots: string, url: URL): boolean {
  // Content Signals (contentsignals.org): `ai-input=no` keeps it from a model.
  if (/^[ \t]*content-signal:.*\bai-input[ \t]*=[ \t]*no\b/im.test(robots))
    return false
  if (url.pathname.length + url.search.length > MAX_PATH) return false
  // Each star is a guess the matcher goes back over, so a rule of many is a bar.
  if (robots.split("\n").some((line) => line.split("*").length > MAX_STARS + 1))
    return false
  const at = new URL("/robots.txt", url).href
  const rules = robotsParser(at, unescaped(robots))
  return AGENTS.every(
    (agent) => rules.isAllowed(unescaped(url.href), agent) !== false
  )
}

type Got = { status: number; body: string; url: URL }

/**
 * A reader of posting pages. It remembers each site's `robots.txt` for as long
 * as it is kept, and adds each site that refused to `refused`, which
 * is asked nothing more.
 */
export function pageReader(
  get: GetPage,
  now: Date,
  refused: Refusals
): (link: string) => Promise<PageReading> {
  const robots = new Map<string, string>()

  const noAnswer = (site: string, status: number): PageReading => ({
    kind: "no-answer",
    why: `${site} answered ${String(status)}`,
  })
  const refusal = (site: string, status: number): PageReading =>
    isForNow(status) ? noAnswer(site, status) : notRead(`${site} refused`)

  /** Why `url` may not be asked for, of what its address alone says. */
  const barred = (url: URL, site: string): PageReading | null => {
    if (url.protocol !== "https:") return notRead("it is no https link")
    if (isNowhere(url.hostname)) return notRead("it is no public address")
    if (REFUSES_AGENTS.test(url.hostname))
      return notRead(`${url.host} refuses agents`)
    if (siteOf(url.href) !== site) return notRead("it leads to another site")
    const status = refused.get(site)
    return status === undefined ? null : refusal(site, status)
  }

  /** `from`, or where it leads within its site, each step `allowed` first. */
  const follow = async (
    from: URL,
    allowed: (url: URL) => Promise<PageReading | null>
  ): Promise<Got | PageReading> => {
    const site = siteOf(from.href)
    let url = from
    for (let hops = 0; hops <= MAX_REDIRECTS; hops += 1) {
      const why = barred(url, site)
      if (why !== null) return why
      // oxlint-disable-next-line no-await-in-loop -- each step is known only from the one before
      const no = await allowed(url)
      if (no !== null) return no
      // oxlint-disable-next-line no-await-in-loop -- each step is known only from the one before
      const { status, body, location } = await get(url.href)
      if (isRefusal(status)) {
        refused.set(site, status)
        return refusal(site, status)
      }
      if (status < 300 || status >= 400 || location === null) {
        return { status, body: body.slice(0, MAX_PAGE), url }
      }
      if (!URL.canParse(location, url)) return notRead("it leads nowhere")
      url = new URL(location, url)
    }
    return notRead("it leads on without end")
  }

  /** Null when its site's `robots.txt` lets `url` be read; else why it isn't. */
  const asked = async (url: URL): Promise<PageReading | null> => {
    let rules = robots.get(url.host)
    if (rules === undefined) {
      const got = await follow(new URL("/robots.txt", url), () =>
        Promise.resolve(null)
      )
      if ("kind" in got) return got
      if (![200, 404, 410].includes(got.status)) {
        return noAnswer(url.host, got.status)
      }
      rules = got.status === 200 ? got.body.slice(0, MAX_ROBOTS) : ""
      robots.set(url.host, rules)
    }
    return mayRead(rules, url)
      ? null
      : notRead(`${url.host} asks agents not to read it`)
  }

  return async (link) => {
    if (!URL.canParse(link)) return notRead("it is no link")
    let got: Got | PageReading
    try {
      got = await follow(pageOf(new URL(link)), asked)
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error)
      return { kind: "no-answer", why }
    }
    if ("kind" in got) return got
    if (got.status === 404 || got.status === 410) return { kind: "gone" }
    if (got.status !== 200) return noAnswer(got.url.host, got.status)
    try {
      return postingOnPage(got.body, got.url.href, now)
    } catch {
      return notRead("its page can't be made sense of")
    }
  }
}
