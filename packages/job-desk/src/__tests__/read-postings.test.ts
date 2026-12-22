/**
 * Every source's answer as one posting, over a fetch that answers from the
 * table below. The answers are trimmed from real ones of 2026-12-22, every
 * field in its own shape and escaping, with the words replaced.
 */
import type { PostingRef } from "@job-desk/boards"
import { postingRef } from "@job-desk/boards"
import { RUN_HOSTS } from "@job-desk/policy"
import {
  readPostings,
  type Get,
  type LinkReading,
} from "@job-desk/read-postings"
import { describe, expect, it } from "vitest"

const GREENHOUSE = {
  absolute_url: "https://job-boards.greenhouse.io/acme/jobs/4461450008",
  location: {
    name: "Austin, TX; San Francisco, CA | Remote - US • Austin, TX",
  },
  title: "Backend Engineer, Data ",
  pay_input_ranges: [
    {
      min_cents: 12280000,
      max_cents: 19000050,
      currency_type: "USD",
      title: "Annual Salary:",
    },
  ],
  company_name: "Acme Robotics, Inc.",
  first_published: "2026-12-20T23:30:00-05:00",
  content:
    "&lt;h2&gt;&lt;strong&gt;About the role&lt;/strong&gt;&lt;/h2&gt;\n&lt;p&gt;You&#39;ll own R&amp;amp;D&amp;nbsp;tools. See &lt;a href=&quot;https://acme.example/how&quot;&gt;how we work&lt;/a&gt;.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;3+ years of Go&lt;/li&gt;&lt;li&gt;SQL&lt;/li&gt;&lt;/ul&gt;",
}

const LEVER = {
  text: "Engineer - Tools & Infra",
  descriptionPlain: "The Role\n \nBuild tools.",
  lists: [
    {
      text: "What you bring",
      content: "\n<li>Rust &amp; Go</li>\n<li>SQL</li>",
    },
  ],
  additionalPlain: "No clearance needed.\n",
  salaryDescriptionPlain: "The range depends on level.",
  salaryRange: {
    min: 123000,
    max: 168000,
    currency: "USD",
    interval: "per-year-salary",
  },
  categories: {
    commitment: "Full-time",
    location: "Oakland, CA",
    allLocations: ["Oakland, CA", "Berkeley, CA"],
  },
  createdAt: Date.UTC(2026, 11, 20, 7, 59),
  workplaceType: "remote",
  hostedUrl: "https://jobs.lever.co/Acme/6ed7",
}
const LEVER_PAGE =
  "<html><head><title>Acme - Labs LLC - Engineer - Tools &amp; Infra</title></head></html>"

const ASHBY = {
  id: "d3bc",
  title: " Data  Analyst",
  employmentType: "FullTime",
  location: "New York",
  secondaryLocations: [{ location: "Berkeley, CA" }],
  publishedAt: "2026-12-21T07:59:59.158+00:00",
  isRemote: true,
  workplaceType: null,
  jobUrl: "https://jobs.ashbyhq.com/acme/d3bc",
  descriptionPlain: "Reports and SQL.\n",
  compensation: { compensationTierSummary: "$130K – $150K • Offers Equity" },
}
const ASHBY_PAGE = "<title>Data  Analyst @ Acme (USA)</title>"

const HN = {
  type: "comment",
  created_at: "2026-12-16T13:38:59.000Z",
  parent_id: 507,
  story_id: 507,
  text: 'Acme | Backend Engineer | REMOTE (US)<p>We&#x27;re hiring: <a href="https:&#x2F;&#x2F;acme.example&#x2F;jobs&#x2F;backend-engineer-long" rel="nofollow">https:&#x2F;&#x2F;acme.example&#x2F;jobs&#x2F;back...</a>',
}
const thread = (title: string, author = "whoishiring"): object => ({
  hits: [{ objectID: "507", title, author }],
})

const API = {
  greenhouse:
    "https://boards-api.greenhouse.io/v1/boards/acme/jobs/1?pay_transparency=true",
  lever: "https://api.lever.co/v0/postings/Acme/6ed7",
  leverPage: "https://jobs.lever.co/Acme/6ed7",
  ashby:
    "https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=true",
  ashbyPage: "https://jobs.ashbyhq.com/acme/d3bc",
  hn: "https://hn.algolia.com/api/v1/items/9",
  hnStory: "https://hn.algolia.com/api/v1/search?tags=story,story_507",
}

const LINK = {
  greenhouse: "https://job-boards.greenhouse.io/acme/jobs/1",
  lever: "https://jobs.lever.co/Acme/6ed7",
  ashby: "https://jobs.ashbyhq.com/acme/d3bc",
  hn: "https://news.ycombinator.com/item?id=9",
}

const ANSWERS: Readonly<Record<string, unknown>> = {
  [API.greenhouse]: GREENHOUSE,
  [API.lever]: LEVER,
  [API.leverPage]: LEVER_PAGE,
  [API.ashby]: { apiVersion: "1", jobs: [{ id: "other" }, ASHBY] },
  [API.ashbyPage]: ASHBY_PAGE,
  [API.hn]: HN,
  [API.hnStory]: thread("Ask HN: Who is hiring? (December 2026)"),
}

/** Answers from `ANSWERS` and `changed`; a number is a bare status, and an address in neither is a 404. */
function answering(changed: Readonly<Record<string, unknown>> = {}): {
  get: Get
  asked: ReadonlyArray<string>
} {
  const asked: Array<string> = []
  const get: Get = (url) => {
    asked.push(url)
    const answer = { ...ANSWERS, ...changed }[url] ?? 404
    if (answer instanceof Error) return Promise.reject(answer)
    if (typeof answer === "number") {
      return Promise.resolve({ status: answer, body: "{}" })
    }
    const body = typeof answer === "string" ? answer : JSON.stringify(answer)
    return Promise.resolve({ status: 200, body })
  }
  return { get, asked }
}

const readOne = async (
  link: string,
  changed?: Readonly<Record<string, unknown>>
): Promise<LinkReading | undefined> =>
  (await readPostings([link], answering(changed).get)).at(0)

describe("postingRef", () => {
  const refs: ReadonlyArray<[string, PostingRef]> = [
    [
      "https://boards.greenhouse.io/acme/jobs/12?gh_src=x",
      { source: "greenhouse", board: "acme", id: "12" },
    ],
    [
      " https://jobs.lever.co/Acme/6ed7/apply?lever-source=x ",
      { source: "lever", company: "Acme", id: "6ed7" },
    ],
    [
      "https://jobs.ashbyhq.com/Acme%20Co/d3bc/application/",
      { source: "ashby", org: "Acme%20Co", id: "d3bc" },
    ],
    [
      "https://news.ycombinator.com/item?id=9#up",
      { source: "hackerNews", id: "9" },
    ],
  ]
  it.each(refs)("reads %s", (link, ref) => {
    expect(postingRef(link)).toEqual(ref)
  })

  it("covers every source in RUN_HOSTS", () => {
    expect(new Set(refs.map(([, ref]) => ref.source))).toEqual(
      new Set(Object.keys(RUN_HOSTS))
    )
  })

  it.each([
    "https://job-boards.greenhouse.io/acme",
    "https://jobs.lever.co/Acme",
    "https://jobs.ashbyhq.com/acme",
    "https://news.ycombinator.com/newest",
    "https://www.linkedin.com/jobs/view/1",
    "http://jobs.lever.co/Acme/6ed7",
    "not a link",
  ])("names no posting in %s", (link) => {
    expect(postingRef(link)).toBeNull()
  })
})

describe("readPostings", () => {
  it("reads a Greenhouse job", async () => {
    expect(await readOne(LINK.greenhouse)).toEqual({
      link: LINK.greenhouse,
      kind: "open",
      posting: {
        source: "greenhouse",
        title: "Backend Engineer, Data",
        company: "Acme Robotics",
        description: expect.stringMatching(
          /^About the role\s+You'll own R&D\stools\. See how we work \[https:\/\/acme\.example\/how\]\.\s+\* 3\+ years of Go\n \* SQL$/
        ),
        places: ["Austin, TX", "San Francisco, CA", "Remote - US"],
        remote: true,
        jobType: null,
        pay: "Annual Salary: USD 122,800–190,000.5",
        postedAt: "2026-12-21T04:30:00.000Z",
        postedOn: "2026-12-20",
        applyUrl: "https://job-boards.greenhouse.io/acme/jobs/4461450008",
      },
    })
  })

  it("reads a Lever posting, its company from its page", async () => {
    expect(await readOne(LINK.lever)).toEqual({
      link: LINK.lever,
      kind: "open",
      posting: {
        source: "lever",
        title: "Engineer - Tools & Infra",
        company: "Acme - Labs",
        description:
          "The Role\n \nBuild tools.\n\nWhat you bring\n * Rust & Go\n * SQL\n\nNo clearance needed.\n\nThe range depends on level.",
        places: ["Oakland, CA", "Berkeley, CA"],
        remote: true,
        jobType: "Full-time",
        pay: "USD 123,000–168,000 per year salary",
        postedAt: "2026-12-20T07:59:00.000Z",
        postedOn: "2026-12-19",
        applyUrl: "https://jobs.lever.co/Acme/6ed7",
      },
    })
  })

  it("gives a Greenhouse job on the company's own page by its link on the board, which reads back", async () => {
    const read = await readOne(LINK.greenhouse, {
      [API.greenhouse]: {
        ...GREENHOUSE,
        absolute_url: "https://acme.example/careers?gh_jid=1",
      },
    })
    const applyUrl = read?.kind === "open" ? read.posting.applyUrl : null
    expect(applyUrl).toBe("https://boards.greenhouse.io/acme/jobs/1")
    expect(postingRef(applyUrl ?? "")).toEqual(postingRef(LINK.greenhouse))
  })

  it("reads a Lever posting that says it all in its lists", async () => {
    const read = await readOne(LINK.lever, {
      [API.lever]: { ...LEVER, descriptionPlain: "" },
    })
    expect(read?.kind === "open" && read.posting.description).toMatch(
      /^What you bring\n/
    )
  })

  it("finds an Ashby job by its id in either case", async () => {
    const page = "https://jobs.ashbyhq.com/acme/D3BC"
    const read = await readOne(page, { [page]: ASHBY_PAGE })
    expect(read?.kind).toBe("open")
  })

  it("says one figure once when the range is a point", async () => {
    const salaryRange = {
      min: 47,
      max: 47,
      currency: "USD",
      interval: "per-hour-wage",
    }
    const read = await readOne(LINK.lever, {
      [API.lever]: { ...LEVER, salaryRange },
    })
    expect(read?.kind === "open" && read.posting.pay).toBe(
      "USD 47 per hour wage"
    )
  })

  it("reads an Ashby job, its company from its page, never remote by isRemote", async () => {
    expect(await readOne(LINK.ashby)).toEqual({
      link: LINK.ashby,
      kind: "open",
      posting: {
        source: "ashby",
        title: "Data Analyst",
        company: "Acme",
        description: "Reports and SQL.",
        places: ["New York", "Berkeley, CA"],
        remote: false,
        jobType: "FullTime",
        pay: "$130K – $150K • Offers Equity",
        postedAt: "2026-12-21T07:59:59.158Z",
        postedOn: "2026-12-20",
        applyUrl: "https://jobs.ashbyhq.com/acme/d3bc",
      },
    })
  })

  it("reads a Hacker News post's text and whole links, and leaves the rest to the run", async () => {
    expect(await readOne(LINK.hn)).toEqual({
      link: LINK.hn,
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
        description:
          "Acme | Backend Engineer | REMOTE (US)\n\nWe're hiring: https://acme.example/jobs/back... [https://acme.example/jobs/backend-engineer-long]",
        postedAt: "2026-12-16T13:38:59.000Z",
        postedOn: "2026-12-16",
      },
    })
  })

  it.each([
    ["a Greenhouse 404", LINK.greenhouse, { [API.greenhouse]: 404 }],
    ["a Lever 404", LINK.lever, { [API.lever]: 404 }],
    ["an Ashby board without it", LINK.ashby, { [API.ashby]: { jobs: [] } }],
  ])("%s is closed", async (_, link, changed) => {
    expect(await readOne(link, changed)).toEqual({ link, kind: "closed" })
  })

  it.each<[string, string, Record<string, unknown>]>([
    [
      "no answer",
      LINK.greenhouse,
      { [API.greenhouse]: new Error("timed out") },
    ],
    ["a source in trouble", LINK.lever, { [API.lever]: 503 }],
    ["an Ashby board that isn't there", LINK.ashby, { [API.ashby]: 404 }],
    ["an Ashby answer with no jobs", LINK.ashby, { [API.ashby]: {} }],
    ["an answer that isn't JSON", LINK.greenhouse, { [API.greenhouse]: "<p>" }],
    [
      "a posting with no title",
      LINK.greenhouse,
      { [API.greenhouse]: { ...GREENHOUSE, title: " " } },
    ],
    [
      "a posting with no posted time",
      LINK.greenhouse,
      { [API.greenhouse]: { ...GREENHOUSE, first_published: null } },
    ],
    [
      "a Lever posting that says nothing",
      LINK.lever,
      {
        [API.lever]: {
          ...LEVER,
          descriptionPlain: "",
          lists: [],
          additionalPlain: "",
          salaryDescriptionPlain: undefined,
        },
      },
    ],
    ["a page that can't be read", LINK.lever, { [API.leverPage]: 500 }],
    [
      "a page that names another title",
      LINK.ashby,
      { [API.ashbyPage]: "<title>Jobs</title>" },
    ],
    ["a missing Hacker News item", LINK.hn, { [API.hn]: 404 }],
    ["a Hacker News reply", LINK.hn, { [API.hn]: { ...HN, parent_id: 508 } }],
    [
      "a Hacker News story",
      LINK.hn,
      { [API.hn]: { ...HN, type: "story", parent_id: null } },
    ],
    [
      "a post under another story",
      LINK.hn,
      {
        [API.hnStory]: thread("Ask HN: Who wants to be hired? (December 2026)"),
      },
    ],
    [
      "a post under someone else's story",
      LINK.hn,
      { [API.hnStory]: thread("Ask HN: Who is hiring?", "someone") },
    ],
    ["a link to no source", "https://www.linkedin.com/jobs/view/1", {}],
  ])("%s is unreadable, never closed", async (_, link, changed) => {
    expect(await readOne(link, changed)).toEqual({
      link,
      kind: "unreadable",
      why: expect.stringMatching(/./),
    })
  })

  it("answers every link in order, past one that fails, and fetches a shared board once", async () => {
    const { get, asked } = answering({ [API.greenhouse]: new Error("down") })
    const links = [
      LINK.ashby,
      LINK.greenhouse,
      ...Array.from(
        { length: 8 },
        (_, i) => `https://jobs.ashbyhq.com/acme/${i}`
      ),
      LINK.lever,
    ]
    const readings = await readPostings(links, get)
    expect(readings.map(({ link }) => link)).toEqual(links)
    expect(readings.map(({ kind }) => kind)).toEqual([
      "open",
      "unreadable",
      ...Array.from({ length: 8 }, () => "closed"),
      "open",
    ])
    expect(asked.filter((url) => url === API.ashby)).toHaveLength(1)
  })
})
