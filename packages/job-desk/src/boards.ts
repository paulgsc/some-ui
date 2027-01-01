import { assertNever, pacificDay } from "@some-ui/core-utils"
import { convert } from "html-to-text"
import { z } from "zod"

import { RUN_HOSTS } from "./policy"
import type { Where } from "./same-job"
import { text } from "./shared"

/**
 * One posting read from the source its link names (ROUTINE.md §3): the
 * Greenhouse, Lever and Ashby boards' public JSON, and Hacker News's through
 * Algolia. Pure: `./read-postings` does the
 * fetching. The
 * shapes were checked live on 2026-12-22.
 */

type Source = keyof typeof RUN_HOSTS

export type PostingRef =
  | { source: "greenhouse"; board: string; id: string }
  | { source: "lever"; company: string; id: string }
  | { source: "ashby"; org: string; id: string }
  | { source: "hackerNews"; id: string }

/** What every source says of a posting. */
type Said = {
  /** The description as text, each link's address in brackets after it. */
  description: string
  /** The instant it was posted, and that instant's Pacific day. */
  postedAt: string
  postedOn: string
}

export type Posting = PagePosting | SourcePosting

/** A posting read from its own web page (`./posting-page`), which may not say its day. */
export type PagePosting = Omit<Said, "postedAt" | "postedOn"> & {
  source: "page"
  title: string
  company: string
  /** Every place, and every limit on where from, in the page's own words. */
  places: ReadonlyArray<string>
  /** Where it is, when that is all its facts say of where; null for anything more or else. */
  where: Where | null
  remote: boolean
  jobType: string | null
  pay: string | null
  postedAt: string | null
  postedOn: string | null
  /** The earliest day "Posted 2 weeks ago" can mean, when that is all it says. */
  postedSince: string | null
  applyUrl: string
}

type SourcePosting = Said &
  (
    | {
        source: Exclude<Source, "hackerNews">
        title: string
        company: string
        places: ReadonlyArray<string>
        /** The posting's workplace type or one of its places says remote; from where is the run's to read. */
        remote: boolean
        jobType: string | null
        pay: string | null
        applyUrl: string
      }
    | {
        source: "hackerNews"
        /** A post is prose: these are the run's to read from its first line and links. */
        title: null
        company: null
        places: null
        remote: null
        jobType: null
        pay: null
        applyUrl: null
      }
  )

export type Reading =
  | { kind: "open"; posting: Posting }
  /** The source answers, and says the posting is gone. */
  | { kind: "closed" }
  /** Nothing can be said of the posting, not even that it closed. */
  | { kind: "unreadable"; why: string }

export const unreadable = (why: string): Reading => ({
  kind: "unreadable",
  why,
})

const PATHS = {
  greenhouse: /^\/([^/]+)\/jobs\/(\d+)$/,
  lever: /^\/([^/]+)\/([^/]+)$/,
  ashby: /^\/([^/]+)\/([^/]+)$/,
} as const

/** The posting a link names, or null when it names none on `RUN_HOSTS`. */
export function postingRef(link: string): PostingRef | null {
  let url: URL
  try {
    url = new URL(link.trim())
  } catch {
    return null
  }
  if (url.protocol !== "https:") return null
  const on = (source: Source): boolean =>
    RUN_HOSTS[source].some((host) => host === url.hostname)
  const path = url.pathname
    .replace(/\/+$/, "")
    .replace(/\/(?:apply|application)$/, "")
  if (on("greenhouse")) {
    const [, board, id] = PATHS.greenhouse.exec(path) ?? []
    return board && id ? { source: "greenhouse", board, id } : null
  }
  if (on("lever")) {
    const [, company, id] = PATHS.lever.exec(path) ?? []
    return company && id ? { source: "lever", company, id } : null
  }
  if (on("ashby")) {
    const [, org, id] = PATHS.ashby.exec(path) ?? []
    return org && id ? { source: "ashby", org, id } : null
  }
  if (on("hackerNews")) {
    const id = url.searchParams.get("id") ?? ""
    return path === "/item" && /^\d+$/.test(id)
      ? { source: "hackerNews", id }
      : null
  }
  return null
}

/** Where a posting's facts are, as JSON. */
export function jsonUrl(ref: PostingRef): string {
  switch (ref.source) {
    case "greenhouse": {
      return `https://boards-api.greenhouse.io/v1/boards/${ref.board}/jobs/${ref.id}?pay_transparency=true`
    }
    case "lever": {
      return `https://api.lever.co/v0/postings/${ref.company}/${ref.id}`
    }
    case "ashby": {
      return `https://api.ashbyhq.com/posting-api/job-board/${ref.org}?includeCompensation=true`
    }
    case "hackerNews": {
      return `https://hn.algolia.com/api/v1/items/${ref.id}`
    }
    default: {
      return assertNever(ref)
    }
  }
}

/** The search that answers with a Hacker News story, and not its replies. */
export function storyUrl(id: number): string {
  return `https://hn.algolia.com/api/v1/search?tags=story,story_${id}`
}

/** HTML as text, a line per block and a bullet per list item. */
export function textOf(html: string): string {
  return convert(html, {
    wordwrap: false,
    selectors: [
      { selector: "a", options: { hideLinkHrefIfSameAsText: true } },
      { selector: "img", format: "skip" },
      ...["h1", "h2", "h3", "h4", "h5", "h6"].map((selector) => ({
        selector,
        options: { uppercase: false },
      })),
    ],
  })
}

export const oneLine = (value: string): string =>
  value.replace(/\s+/g, " ").trim()

const line = text.transform(oneLine)
const words = z.string().nullish()

/**
 * A company as it names itself, without a legal suffix or its country, so it
 * reads the same from every source (`fingerprint`).
 */
export function companyName(name: string): string {
  const bare = oneLine(name).replace(
    /(?:,?\s+(?:Inc|Incorporated|LLC|L\.L\.C|Ltd|Limited|Corp|Corporation|USA|\(USA\))\.?)+$/i,
    ""
  )
  return bare || oneLine(name)
}

/** The company a posting page's `<title>` names beside the posting's own title. */
function companyOnPage(
  source: "lever" | "ashby",
  title: string,
  page: string
): string | null {
  const [, raw] = /<title[^>]*>([^<]*)<\/title>/i.exec(page) ?? []
  const said = oneLine(textOf(raw ?? ""))
  // Lever's is "Company - Title"; Ashby's "Title @ Company".
  const [before, after] =
    source === "lever" ? ["", ` - ${title}`] : [`${title} @ `, ""]
  if (!said.startsWith(before) || !said.endsWith(after)) return null
  return companyName(said.slice(before.length, said.length - after.length))
}

export function posted(
  at: string | number
): Pick<Said, "postedAt" | "postedOn"> {
  const when = new Date(at)
  return { postedAt: when.toISOString(), postedOn: pacificDay(when) }
}

const instant = z
  .union([z.string(), z.number()])
  .refine((at) => !Number.isNaN(new Date(at).getTime()), "is no time")

export const saysRemote = (
  type: string | null | undefined,
  places: Array<string>
): boolean =>
  type?.toLowerCase() === "remote" || places.some((p) => /\bremote\b/i.test(p))

export function amounts(min: number, max: number): string {
  const said = [...new Set([min, max])]
  return said.map((n) => n.toLocaleString("en-US")).join("–")
}

const GreenhouseSchema = z.object({
  title: line,
  company_name: line,
  /** HTML, entity-escaped. */
  content: text,
  /** One name can hold several places: "Austin, TX; Remote - US | Boston, MA". */
  location: z.object({ name: line }),
  first_published: instant,
  absolute_url: z.url(),
  pay_input_ranges: z
    .array(
      z.object({
        min_cents: z.number(),
        max_cents: z.number(),
        currency_type: z.string(),
        title: words,
      })
    )
    .nullish(),
})

const LeverSchema = z.object({
  text: line,
  /** Empty when the posting says it all in its lists. */
  descriptionPlain: words,
  lists: z.array(z.object({ text: z.string(), content: z.string() })).nullish(),
  additionalPlain: words,
  salaryDescriptionPlain: words,
  salaryRange: z
    .object({
      min: z.number(),
      max: z.number(),
      currency: z.string(),
      interval: words,
    })
    .nullish(),
  categories: z.object({
    allLocations: z.array(line).min(1),
    commitment: words,
  }),
  workplaceType: words,
  createdAt: instant,
  hostedUrl: z.url(),
})

const AshbyBoardSchema = z.object({
  jobs: z.array(z.looseObject({ id: z.string() })),
})

const AshbySchema = z.object({
  title: line,
  descriptionPlain: text,
  location: line,
  secondaryLocations: z.array(z.object({ location: line })).nullish(),
  /** Null on many postings; `isRemote` is true for most hybrid ones. */
  workplaceType: words,
  employmentType: words,
  publishedAt: instant,
  jobUrl: z.url(),
  compensation: z.object({ compensationTierSummary: words }).nullish(),
})

const HackerNewsSchema = z.object({
  type: z.string(),
  text,
  created_at: instant,
  parent_id: z.number().nullable(),
  story_id: z.number().nullable(),
})

const StorySchema = z.object({
  hits: z.array(z.object({ title: z.string(), author: z.string() })),
})

/** `body` as `schema`, handed to `then`; a shape it doesn't have is unreadable, named by its field. */
function reading<T>(
  schema: z.ZodType<T>,
  body: unknown,
  then: (value: T) => Reading
): Reading {
  const parsed = schema.safeParse(body)
  if (parsed.success) return then(parsed.data)
  const issue = parsed.error.issues.at(0)
  return unreadable(
    `its source's answer isn't the shape expected, at ${issue?.path.join(".") || "its top"}`
  )
}

/** A Greenhouse job. */
export function greenhouse(
  body: unknown,
  ref: Extract<PostingRef, { source: "greenhouse" }>
): Reading {
  return reading(GreenhouseSchema, body, (job) => {
    const places = job.location.name.split(/\s*[;|•]\s*/).filter(Boolean)
    const pay = (job.pay_input_ranges ?? []).map((range) =>
      oneLine(
        `${range.title ?? ""} ${range.currency_type} ${amounts(range.min_cents / 100, range.max_cents / 100)}`
      )
    )
    return {
      kind: "open",
      posting: {
        source: "greenhouse",
        title: job.title,
        company: companyName(job.company_name),
        // Unescaped once to HTML, then read.
        description: textOf(textOf(job.content)),
        places: [...new Set(places)],
        remote: saysRemote(null, places),
        jobType: null,
        pay: pay.join("; ") || null,
        ...posted(job.first_published),
        // Often the company's own page, which the run can't read back to see
        // whether the posting closed; its link on the board leads there too
        // (C2736).
        applyUrl: postingRef(job.absolute_url)
          ? job.absolute_url
          : `https://boards.greenhouse.io/${ref.board}/jobs/${ref.id}`,
      },
    }
  })
}

/** A Lever posting, and its page, which alone names the company. */
export function lever(body: unknown, page: string): Reading {
  return reading(LeverSchema, body, (job) => {
    const company = companyOnPage("lever", job.text, page)
    if (!company) return unreadable("its page doesn't name the company")
    const lists = (job.lists ?? []).map(
      (list) => `${oneLine(list.text)}\n${textOf(`<ul>${list.content}</ul>`)}`
    )
    const description = [
      job.descriptionPlain,
      ...lists,
      job.additionalPlain,
      job.salaryDescriptionPlain,
    ]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join("\n\n")
    if (!description) return unreadable("it has no description")
    const range = job.salaryRange
    const { allLocations, commitment } = job.categories
    return {
      kind: "open",
      posting: {
        source: "lever",
        title: job.text,
        company,
        description,
        places: allLocations,
        remote: saysRemote(job.workplaceType, allLocations),
        jobType: commitment ?? null,
        pay: range
          ? oneLine(
              `${range.currency} ${amounts(range.min, range.max)} ${(range.interval ?? "").replaceAll("-", " ")}`
            )
          : null,
        ...posted(job.createdAt),
        applyUrl: job.hostedUrl,
      },
    }
  })
}

/** The job `id` names on an Ashby board, null when it isn't there, or undefined when `board` is no board. */
export function ashbyJob(board: unknown, id: string): unknown {
  const parsed = AshbyBoardSchema.safeParse(board)
  if (!parsed.success) return undefined
  // The board's own page answers an id in either case.
  const wanted = id.toLowerCase()
  return parsed.data.jobs.find((job) => job.id.toLowerCase() === wanted) ?? null
}

/** An Ashby job (`ashbyJob`), and its page, which alone names the company. */
export function ashby(body: unknown, page: string): Reading {
  return reading(AshbySchema, body, (job) => {
    const company = companyOnPage("ashby", job.title, page)
    if (!company) return unreadable("its page doesn't name the company")
    const places = [
      job.location,
      ...(job.secondaryLocations ?? []).map(({ location }) => location),
    ]
    return {
      kind: "open",
      posting: {
        source: "ashby",
        title: job.title,
        company,
        description: job.descriptionPlain.trim(),
        places: [...new Set(places)],
        remote: saysRemote(job.workplaceType, places),
        jobType: job.employmentType ?? null,
        pay: job.compensation?.compensationTierSummary ?? null,
        ...posted(job.publishedAt),
        applyUrl: job.jobUrl,
      },
    }
  })
}

/** The story a Hacker News item is a top-level reply to, or null for a story, a reply to a reply, or no item. */
export function storyOf(item: unknown): number | null {
  const parsed = HackerNewsSchema.safeParse(item)
  if (!parsed.success) return null
  const { type, parent_id: parent, story_id: story } = parsed.data
  return type === "comment" && parent === story ? story : null
}

/** Whether a story search's answer (`storyUrl`) is a "Who is hiring?" thread. */
export function isHiringThread(body: unknown): boolean {
  const parsed = StorySchema.safeParse(body)
  return (
    parsed.success &&
    parsed.data.hits.some(
      ({ title, author }) =>
        author === "whoishiring" && title.startsWith("Ask HN: Who is hiring?")
    )
  )
}

/** A post in a "Who is hiring?" thread: its text and time, the rest left to the run. */
export function hackerNews(item: unknown): Reading {
  return reading(HackerNewsSchema, item, (post) => ({
    kind: "open",
    posting: {
      source: "hackerNews",
      title: null,
      company: null,
      places: null,
      remote: null,
      jobType: null,
      pay: null,
      applyUrl: null,
      description: textOf(post.text),
      ...posted(post.created_at),
    },
  }))
}
