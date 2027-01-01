/**
 * Made-up suggestions, each with the pages its searches would find. The pages
 * keep the shape of a real one of 2026-12-31 (Workable's), its words replaced.
 */
import type { GetPage, Refusals } from "@job-desk/posting-page"
import {
  findSuggested,
  type Found,
  isWhole,
  parseSuggested,
  type Suggested,
} from "@job-desk/suggested"
import { describe, expect, it } from "vitest"

const NOW = new Date("2026-12-31T20:00:00Z")

const JOB: Suggested = {
  id: "mail-18c2f0a9b3d4e5f9",
  company: "Quill Harbor, Inc.",
  title: "Platform Engineer",
  location: "Oakland, CA 94601",
  board: "indeed",
  on: "2026-12-28",
}
const WHOLE =
  "<p>Keep the harbour running.</p><h3>Requirements</h3><ul><li>3 years of Rust</li><li>SQL</li></ul>"
const FACTS = {
  "@context": "https://schema.org/",
  "@type": "JobPosting",
  title: "Platform  Engineer",
  description: WHOLE,
  datePosted: "2026-12-22",
  hiringOrganization: { "@type": "Organization", name: "Quill Harbor" },
  jobLocation: {
    "@type": "Place",
    address: {
      addressLocality: "Oakland",
      addressRegion: "California",
      addressCountry: "US",
    },
  },
  employmentType: "FULL_TIME",
}
const page = (...facts: ReadonlyArray<object>): string =>
  facts
    .map(
      (f) => `<script type="application/ld+json">${JSON.stringify(f)}</script>`
    )
    .join("")

const WORKABLE = "https://jobs.workable.com/view/abc/platform-engineer"
const COPY = "https://remote.example/jobs/platform-engineer"

type Answer = string | { status: number; location?: string }

/** `find` over `answers` by address; `asked` is every request made, in order. */
async function find(
  links: ReadonlyArray<string>,
  answers: Readonly<Record<string, Answer>>,
  job: Partial<Suggested> = {},
  refused: Refusals = new Map()
): Promise<{ found: Found; asked: ReadonlyArray<string> }> {
  const asked: Array<string> = []
  const getPage: GetPage = (url) => {
    asked.push(url)
    const answer = answers[url] ?? {
      status: url.endsWith("/robots.txt") ? 404 : 500,
    }
    return Promise.resolve(
      typeof answer === "string"
        ? { status: 200, body: answer, location: null }
        : { status: answer.status, body: "", location: answer.location ?? null }
    )
  }
  const found = await findSuggested(
    { ...JOB, ...job, links: [...links] },
    { get: getPage, getPage, now: NOW, isLate: () => false, refused }
  )
  return { found, asked }
}

describe("findSuggested", () => {
  it("gives the searches to do while no link is given", async () => {
    const asks = (): Promise<never> => Promise.reject(new Error("asked"))
    const found = await findSuggested(JOB, {
      get: asks,
      getPage: asks,
      now: NOW,
      isLate: () => false,
      refused: new Map(),
    })
    expect(found).toMatchObject({ id: JOB.id, kind: "to-search" })
  })

  it("reads the employer's posting before a copy of it", async () => {
    const { found } = await find([COPY, WORKABLE], {
      [COPY]: page(FACTS),
      [WORKABLE]: page({
        ...FACTS,
        requirementsSection: "<ul><li>Go too</li></ul>",
      }),
    })
    expect(found).toMatchObject({
      kind: "read",
      from: "hiring-system",
      link: WORKABLE,
      posting: { company: "Quill Harbor", postedOn: "2026-12-22" },
    })
    expect(JSON.stringify(found)).toContain("Go too")
  })

  it("reads a Workable link to its Markdown as the posting's page", async () => {
    const { found, asked } = await find(
      ["https://jobs.workable.com/jobs/abc.md"],
      {
        "https://jobs.workable.com/view/abc": {
          status: 301,
          location: WORKABLE,
        },
        [WORKABLE]: page(FACTS),
      }
    )
    expect(found.kind).toBe("read")
    expect(asked).toHaveLength(3)
  })

  it("reads a whole copy, and says it is one", async () => {
    const { found } = await find([COPY], { [COPY]: page(FACTS) })
    expect(found).toMatchObject({ kind: "read", from: "copy", link: COPY })
  })

  it.each([
    ["a part of it", { description: "<p>Keep the harbour running…</p>" }, {}],
    ["another title", { title: "Senior Platform Engineer" }, {}],
    [
      "a company that starts alike",
      { hiringOrganization: "Quill Harbor Health" },
      {},
    ],
    ["another language", { title: "C# Developer" }, { title: "C++ Developer" }],
  ])("doesn't read %s", async (_, facts, job) => {
    const { found } = await find(
      [COPY],
      { [COPY]: page({ ...FACTS, ...facts }) },
      job
    )
    expect(found).toMatchObject({ kind: "unreadable", why: "none-is-it" })
  })

  it.each([
    [
      "a city abroad",
      {
        jobLocation: {
          address: { addressLocality: "Oakland", addressCountry: "NZ" },
        },
      },
      ["Oakland, NZ"],
    ],
    [
      "a country that could be a state",
      {
        jobLocation: {
          address: {
            addressLocality: "Oakland",
            addressRegion: "CA",
            addressCountry: "CA",
          },
        },
      },
      ["Oakland, CA, CA"],
    ],
    [
      "a code",
      { jobLocation: { address: "Oakland, US-NJ" } },
      ["Oakland, US-NJ"],
    ],
    ["no place", { jobLocation: undefined }, []],
    [
      "a city of that name elsewhere",
      {
        jobLocation: {
          address: { ...FACTS.jobLocation.address, addressRegion: "NJ" },
        },
      },
      ["Oakland, NJ, US"],
    ],
    [
      "no country",
      {
        jobLocation: {
          address: { addressLocality: "Oakland", addressRegion: "CA" },
        },
      },
      ["Oakland, CA"],
    ],
    [
      "a limit for a street",
      {
        jobLocation: {
          address: {
            streetAddress: "Canada only",
            ...FACTS.jobLocation.address,
          },
        },
      },
      ["Canada only, Oakland, California, US"],
    ],
    [
      "a foreign post code",
      {
        jobLocation: {
          address: { postalCode: "M5V 2T6", ...FACTS.jobLocation.address },
        },
      },
      ["M5V 2T6, Oakland, California, US"],
    ],
    [
      "a limit on who may work it",
      { eligibilityToWorkRequirement: `${"  ".repeat(300)}Canadians` },
      ["Oakland, California, US", "open to: Canadians"],
    ],
    [
      "more beside its address",
      {
        jobLocation: {
          ...FACTS.jobLocation,
          containedInPlace: { name: "EMEA" },
        },
      },
      ["Oakland, California, US, EMEA"],
    ],
    [
      "a number",
      { jobLocation: [7, FACTS.jobLocation] },
      ["7", "Oakland, California, US"],
    ],
  ])(
    "reads one of %s as unsure, in its own words",
    async (_, facts, places) => {
      const { found } = await find([COPY], {
        [COPY]: page({ ...FACTS, ...facts }),
      })
      expect(found).toMatchObject({ kind: "read", place: "unsure" })
      expect(found).toHaveProperty("posting.places", places)
    }
  )

  const ABROAD: ReadonlyArray<unknown> = [
    "Canada",
    ["Canada"],
    { name: ["Canada"] },
    { "@type": "Country", name: { "@value": "Canada" } },
    { "@type": "Country", "@id": "Canada" },
    { address: { addressCountry: "Canada" } },
    { name: "US", containedIn: "Canada" },
    [[{ shape: { of: { its: "Canada" } } }]],
    [{ name: "US" }, { name: "Canada" }],
    "Canada <img alt=''>",
  ]
  it.each(ABROAD)(
    "is never sure of a page with %j among its places",
    async (x) => {
      const here = { addressCountry: "US" }
      const city = FACTS.jobLocation
      const remote = {
        jobLocationType: "TELECOMMUTE",
        jobLocation: { address: here },
      }
      for (const [location, facts] of [
        ["Oakland, CA", { applicantLocationRequirements: x }],
        ["Oakland, CA", { jobLocation: [city, x] }],
        ["Oakland, CA", { jobLocation: { ...city, more: x } }],
        [
          "Oakland, CA",
          { jobLocation: { address: { ...city.address, more: x } } },
        ],
        ["Oakland, CA", { jobLocationType: x }],
        ["Remote", { ...remote, applicantLocationRequirements: x }],
        ["Remote", { ...remote, jobLocation: x }],
        ["Remote", { ...remote, jobLocation: { address: here, geo: x } }],
        [
          "Remote",
          { ...remote, jobLocation: { address: { ...here, more: x } } },
        ],
        ["Remote", { ...remote, jobLocationType: ["TELECOMMUTE", x] }],
      ] as const)
        for (const ended of [{}, { validThrough: "2026-12-29" }]) {
          // oxlint-disable-next-line no-await-in-loop -- small cases, in turn
          const { found } = await find(
            [WORKABLE],
            { [WORKABLE]: page({ ...FACTS, ...facts, ...ended }) },
            { location }
          )
          if ("validThrough" in ended) expect(found.kind).toBe("unreadable")
          else {
            expect(found).toMatchObject({ kind: "read", place: "unsure" })
            expect(
              found.kind === "read" ? found.posting.places?.join() : ""
            ).toContain("Canada")
          }
        }
    }
  )

  it("isn't held up by facts of where without end, and says there were more", async () => {
    const keys = Object.fromEntries(
      Array.from({ length: 200_000 }, (_, i) => [`k${String(i)}`, "x"])
    )
    for (const limit of [
      keys,
      Array.from({ length: 200_000 }, () => "x"),
      "x".repeat(2_000_000),
      JSON.parse(`${"[".repeat(500)}1${"]".repeat(500)}`),
    ]) {
      // oxlint-disable-next-line no-await-in-loop -- small cases, in turn
      const { found } = await find([COPY], {
        [COPY]: page({ ...FACTS, applicantLocationRequirements: limit }),
      })
      expect(found).toMatchObject({ kind: "read", place: "unsure" })
      const said =
        found.kind === "read" ? (found.posting.places?.join() ?? "") : ""
      expect(said).toMatch(/and more|…/)
      expect(said.length).toBeLessThan(4000)
    }
  }, 4000)

  it("goes on past facts nested without end", async () => {
    const deep = `${"[".repeat(100_000)}1${"]".repeat(100_000)}`
    const { found } = await find([COPY, WORKABLE], {
      [COPY]: page({ ...FACTS, jobLocation: "DEEP" }).replace('"DEEP"', deep),
      [WORKABLE]: page(FACTS),
    })
    expect(found).toMatchObject({ kind: "read", link: WORKABLE })
  })

  it("isn't sure of a remote job that says nothing of from where", async () => {
    const { found } = await find(
      [COPY],
      {
        [COPY]: page({
          ...FACTS,
          jobLocation: undefined,
          jobLocationType: "TELECOMMUTE",
        }),
      },
      { location: "Remote" }
    )
    expect(found).toMatchObject({ kind: "read", place: "unsure" })
  })

  it("reads a sure copy before a page of the employer's that only names the city", async () => {
    const { found } = await find([WORKABLE, COPY], {
      [WORKABLE]: page({ ...FACTS, jobLocation: "Oakland or Toronto" }),
      [COPY]: page(FACTS),
    })
    expect(found).toMatchObject({ link: COPY, place: "same" })
  })

  it("takes a city for named only by its whole name, and chooses when none was suggested", async () => {
    const two = {
      [WORKABLE]: page({ ...FACTS, jobLocation: "Toronto, Canada" }),
      [COPY]: page({ ...FACTS, jobLocation: "Pontotoc County" }),
    }
    const ada = await find([WORKABLE, COPY], two, { location: "Ada, OK" })
    expect(ada.found).toMatchObject({ why: "several-are" })
    const none = await find([WORKABLE, COPY], two, { location: "Not stated" })
    expect(none.found).toMatchObject({ kind: "read", link: WORKABLE })
  })

  it("names every page that may be the job, and reads the one that names its city", async () => {
    const at = (jobLocation: unknown): string => page({ ...FACTS, jobLocation })
    const near = await find([WORKABLE, COPY], {
      [WORKABLE]: at("Toronto, Canada"),
      [COPY]: at("Oakland"),
    })
    expect(near.found).toMatchObject({
      kind: "read",
      link: COPY,
      tried: [
        { link: WORKABLE, why: "it may be the job too: Toronto, Canada" },
      ],
    })
    const far = {
      [WORKABLE]: at("Toronto, Canada"),
      [COPY]: at("Berlin"),
    }
    const none = await find([WORKABLE, COPY], far)
    expect(none.found).toMatchObject({ why: "several-are" })
    expect(none.found).toHaveProperty("tried.length", 2)
    const remote = await find([COPY, WORKABLE], far, { location: "Remote" })
    expect(remote.found).toMatchObject({ kind: "read", link: WORKABLE })
  })

  it("takes the one surely there before one that may be another city's", async () => {
    const { found } = await find([WORKABLE, COPY], {
      [WORKABLE]: page({ ...FACTS, jobLocation: "Berlin" }),
      [COPY]: page(FACTS),
    })
    expect(found).toMatchObject({ kind: "read", link: COPY, place: "same" })
  })

  it("says when only the looser rule has the two names as one company's", async () => {
    const why = async (name: string, title = FACTS.title): Promise<unknown> => {
      const { found } = await find([COPY], {
        [COPY]: page({ ...FACTS, title, hiringOrganization: { name } }),
      })
      return found.kind === "unreadable" ? found.tried[0]?.why : found.kind
    }
    expect(await why("QuillHarbor.ai")).toBe(
      "its company is another; its company is written another way"
    )
    expect(await why("QuillHarbor.ai", "Porter")).toBe(
      "its title and company is another; its company is written another way"
    )
    expect(await why("Quill Harbor Careers")).toBe(
      "its company can't be told to be the same; its company is written another way"
    )
    expect(await why("Tern Works")).toBe("its company is another")
    expect(await why("Quill Harbor", "Porter")).toBe("its title is another")
  })

  it("can't choose between two of one site, unless they read alike", async () => {
    const twin = `${WORKABLE}-2`
    const other = { ...FACTS, description: `${WHOLE}<p>Nights.</p>` }
    const split = await find([WORKABLE, twin], {
      [WORKABLE]: page(FACTS),
      [twin]: page(other),
    })
    expect(split.found).toMatchObject({
      kind: "unreadable",
      why: "several-are",
    })
    const same = await find([WORKABLE, twin], {
      [WORKABLE]: page(FACTS),
      [twin]: page(FACTS),
    })
    expect(same.found.kind).toBe("read")
  })

  it("says it closed only when the job itself says so", async () => {
    const ended = await find([WORKABLE], {
      [WORKABLE]: page({ ...FACTS, validThrough: "2026-12-29" }),
    })
    expect(ended.found.kind).toBe("closed")
    const today = await find([WORKABLE], {
      [WORKABLE]: page({ ...FACTS, validThrough: "2026-12-31" }),
    })
    expect(today.found.kind).toBe("read")
    for (const validThrough of [
      "2026-12-31T00:00:00",
      "2026-12-31T05:00:00Z",
      "2026-12-31 00:00:00 +0000",
      "Dec 31, 2026",
      "2026-12-30T23:00:00Z",
      "1970-01-01T00:00:00Z",
      "soon",
    ]) {
      // oxlint-disable-next-line no-await-in-loop -- three small cases, in turn
      const open = await find([WORKABLE], {
        [WORKABLE]: page({ ...FACTS, validThrough }),
      })
      expect(open.found.kind, validThrough).toBe("read")
    }
    const twin = await find([WORKABLE, `${WORKABLE}-2`], {
      [WORKABLE]: page({ ...FACTS, validThrough: "2026-12-29" }),
      [`${WORKABLE}-2`]: page(FACTS),
    })
    expect(twin.found).toMatchObject({ kind: "read", link: `${WORKABLE}-2` })
    const copy = await find([WORKABLE, COPY], {
      [WORKABLE]: { status: 503 },
      [COPY]: page({ ...FACTS, validThrough: "2026-12-29" }),
    })
    expect(copy.found).toMatchObject({ why: "no-answer" })
    const gone = await find([WORKABLE], { [WORKABLE]: { status: 404 } })
    expect(gone.found).toMatchObject({ kind: "unreadable", why: "none-is-it" })
  })

  it.each([
    [
      "ended before the email said it was open",
      { validThrough: "2026-12-27" },
      "unreadable",
    ],
    [
      "was put up long before the email",
      { datePosted: "2026-09-01", validThrough: "2026-12-29" },
      "unreadable",
    ],
    [
      "was put up 61 days before it",
      { datePosted: "2026-10-28", validThrough: "2026-12-29" },
      "unreadable",
    ],
    [
      "was put up the day after it",
      { datePosted: "2026-12-29", validThrough: "2026-12-29" },
      "unreadable",
    ],
    [
      "doesn't say when it was put up",
      { datePosted: undefined, validThrough: "2026-12-29" },
      "unreadable",
    ],
    [
      "was put up the same day",
      { datePosted: "2026-12-28", validThrough: "2026-12-29" },
      "closed",
    ],
    [
      "was put up 60 days before it",
      { datePosted: "2026-10-29", validThrough: "2026-12-29" },
      "closed",
    ],
  ])("weighs a posting that %s", async (_, facts, kind) => {
    const { found } = await find([WORKABLE], {
      [WORKABLE]: page({ ...FACTS, ...facts }),
    })
    expect(found.kind).toBe(kind)
  })

  it.each([
    ["a site that didn't answer", { [COPY]: { status: 503 } }, {}, "no-answer"],
    ["no place to tell it by", {}, { location: "Not stated" }, "none-is-it"],
  ])("doesn't close a job with %s", async (_, answers, job, why) => {
    const { found } = await find(
      [WORKABLE, COPY],
      {
        [COPY]: { status: 404 },
        [WORKABLE]: page({ ...FACTS, validThrough: "2026-12-29" }),
        ...answers,
      },
      job
    )
    expect(found).toMatchObject({ kind: "unreadable", why })
  })

  /** Every way a second link leaves it open whether the job still is (#4726). */
  const TEASER = { ...FACTS, description: "<p>Keep it running…</p>" }
  it.each([
    ["a teaser", page(TEASER), "none-is-it"],
    ["one that refused", { status: 403 }, "none-is-it"],
    ["one that asks to slow down", { status: 429 }, "no-answer"],
    ["one that is down", { status: 503 }, "no-answer"],
    ["one undated", page({ ...FACTS, datePosted: undefined }), "none-is-it"],
    ["one that says no job", "<html></html>", "none-is-it"],
    [
      "the job in other words",
      page({ ...FACTS, title: "Platform Eng." }),
      "none-is-it",
    ],
    [
      "one that may be its parent",
      page({ ...FACTS, hiringOrganization: "Quill" }),
      "none-is-it",
    ],
  ] satisfies ReadonlyArray<[string, Answer, string]>)(
    "isn't closed beside %s",
    async (_, copy, why) => {
      const { found } = await find([WORKABLE, COPY], {
        [WORKABLE]: page({ ...FACTS, validThrough: "2026-12-29" }),
        [COPY]: copy,
      })
      expect(found).toMatchObject({ kind: "unreadable", why })
    }
  )
  it("isn't closed beside a board that refused, or a site asked not to be read", async () => {
    const ended = page({ ...FACTS, validThrough: "2026-12-29" })
    const board = "https://boards.greenhouse.io/quill/jobs/1"
    const refused = await find([WORKABLE, board], {
      [WORKABLE]: ended,
      "https://boards-api.greenhouse.io/v1/boards/quill/jobs/1?pay_transparency=true":
        { status: 403 },
    })
    expect(refused.found.kind).toBe("unreadable")
    const barred = await find([WORKABLE, COPY], {
      [WORKABLE]: ended,
      "https://remote.example/robots.txt": "User-agent: *\nDisallow: /",
    })
    expect(barred.found.kind).toBe("unreadable")
  })
  it.each([
    ["a page that is gone", { status: 404 }],
    ["a copy that ended", page({ ...FACTS, validThrough: "2026-12-29" })],
  ] satisfies ReadonlyArray<[string, Answer]>)(
    "is closed beside %s",
    async (_, copy) => {
      const { found } = await find([WORKABLE, COPY], {
        [WORKABLE]: page({ ...FACTS, validThrough: "2026-12-29" }),
        [COPY]: copy,
      })
      expect(found.kind).toBe("closed")
    }
  )
  it("says a site asked to slow down may answer another day, and asks it no more", async () => {
    const refused: Refusals = new Map()
    const first = await find(
      [COPY, `${COPY}-2`],
      { [COPY]: { status: 429 } },
      {},
      refused
    )
    expect(first.found).toMatchObject({ why: "no-answer" })
    expect(first.asked).toHaveLength(2)
    const later = await find([COPY], {}, {}, refused)
    expect([later.found, later.asked]).toMatchObject([{ why: "no-answer" }, []])
  })

  it.each([
    "<h2>Similar jobs</h2><p>This job has expired</p>",
    "<p>This role is filled with variety.</p>",
    "<p>This job has expired.</p>",
  ])("isn't closed by a second page's words: %s", async (words) => {
    const { found } = await find([WORKABLE, COPY], {
      [WORKABLE]: page({ ...FACTS, validThrough: "2026-12-29" }),
      [COPY]: `${page(FACTS)}<h1>Platform Engineer</h1><p>Keep it running.</p>${words}`,
    })
    expect(found.kind).not.toBe("closed")
  })
  it("reads a remote job by where it is open to, and a city's by its office", async () => {
    const facts = (name: string, jobLocation: unknown): string =>
      page({
        ...FACTS,
        jobLocation,
        jobLocationType: "TELECOMMUTE",
        applicantLocationRequirements: { name },
      })
    const placeOf = async (
      name: string,
      location: string,
      office: unknown
    ): Promise<unknown> => {
      const jobLocation = office ?? undefined
      const body = facts(name, jobLocation)
      const { found } = await find([COPY], { [COPY]: body }, { location })
      return found.kind === "read" ? found.place : found.kind
    }
    expect(await placeOf("Canada", "Remote", null)).toBe("unsure")
    expect(await placeOf("US", "Remote", null)).toBe("same")
    expect(await placeOf("US", "Remote", "Berlin")).toBe("unsure")
    expect(await placeOf("US", "Oakland, CA", FACTS.jobLocation)).toBe("unsure")
  })
  it("isn't closed by a copy alone, whatever it says", async () => {
    const { found } = await find([COPY], {
      [COPY]: page({ ...FACTS, validThrough: "2026-12-29" }),
    })
    expect(found.kind).toBe("unreadable")
  })
  it("doesn't read a page whose words say it is over, whatever its facts", async () => {
    const said = `${page(FACTS)}<h1>Platform Engineer</h1><p>This job is no longer available.</p>`
    const { found } = await find([WORKABLE], { [WORKABLE]: said })
    expect(found).toMatchObject({ why: "none-is-it" })
  })
  it("keeps what it read when no time is left for the rest", async () => {
    const asked: Array<string> = []
    const getPage: GetPage = (url) => {
      asked.push(url)
      const isRules = url.endsWith("/robots.txt")
      return Promise.resolve({
        status: isRules ? 404 : 200,
        body: page(FACTS),
        location: null,
      })
    }
    const found = await findSuggested(
      { ...JOB, links: [WORKABLE, COPY] },
      {
        get: getPage,
        getPage,
        now: NOW,
        isLate: () => asked.length > 0,
        refused: new Map(),
      }
    )
    expect(found.kind).toBe("read")
    expect(asked).not.toContain(COPY)
  })

  it("reads a copy still open before an ended page of the employer's", async () => {
    const { found } = await find([WORKABLE, COPY], {
      [COPY]: page(FACTS),
      [WORKABLE]: page({ ...FACTS, validThrough: "2026-12-29" }),
    })
    expect(found).toMatchObject({
      kind: "read",
      from: "copy",
      tried: [{ link: WORKABLE, why: "the employer's own page says it ended" }],
    })
  })

  it("isn't closed by an ended page that may be another city's", async () => {
    const { found } = await find([WORKABLE], {
      [WORKABLE]: page({
        ...FACTS,
        jobLocation: "Berkeley, CA",
        validThrough: "2026-12-29",
      }),
    })
    expect(found).toMatchObject({ kind: "unreadable", why: "none-is-it" })
  })

  it("tells a site that didn't answer from one that isn't the job", async () => {
    const { found } = await find([COPY], { [COPY]: { status: 503 } })
    expect(found).toMatchObject({ kind: "unreadable", why: "no-answer" })
  })
})

describe("facts, however a site writes them", () => {
  const script = (json: string, type = "application/ld+json"): string =>
    `<script type="${type}">${json}</script>`
  const json = JSON.stringify(FACTS)
  it.each([
    ["in a comment", script(`<!-- ${json} -->`)],
    ["in CDATA", script(`//<![CDATA[\n${json}\n//]]>`)],
    ["with a semicolon", script(`${json};`)],
    ["with a raw line break", script(json.replace("harbour", "har\nbour"))],
    ["with its type escaped", script(json, "application/ld&#x2B;json")],
    ["in a list", script(`[{"@type":"Organization"},${json}]`)],
    ["in a graph", script(`{"@graph":[${json}]}`)],
    ["as a page's main entity", script(`{"mainEntity":${json}}`)],
    ["twice", script(json) + script(json)],
    ["beside broken JSON", script("{") + script(json)],
    [
      "by the type's address",
      page({ ...FACTS, "@type": ["https://schema.org/JobPosting"] }),
    ],
    [
      "an escaped description",
      page({ ...FACTS, description: WHOLE.replaceAll("<", "&lt;") }),
    ],
    [
      "a plain description",
      page({ ...FACTS, description: "Hello.\nRequirements:\n- Rust\n- SQL" }),
    ],
    [
      "a sign in its description",
      page({ ...FACTS, description: `${WHOLE}<p>p99 &lt;p5 ms</p>` }),
    ],
    [
      "a list of qualifications",
      page({
        ...FACTS,
        description: "<p>Hi.</p>",
        qualifications: ["Rust", "SQL"],
      }),
    ],
    [
      "a list of employers",
      page({ ...FACTS, hiringOrganization: [{ name: "Quill Harbor" }] }),
    ],
    ["one bad place", page({ ...FACTS, jobLocation: [7, FACTS.jobLocation] })],
    [
      "a street",
      page({
        ...FACTS,
        jobLocation: { address: "1 Pier Rd, Oakland, CA 94601" },
      }),
    ],
    [
      "a place by its name",
      page({ ...FACTS, jobLocation: { name: "Oakland, CA" } }),
    ],
  ])("reads one %s", async (_, body) => {
    const { found } = await find([COPY], { [COPY]: body })
    expect(found.kind).toBe("read")
  })

  it("reads no page of two postings", async () => {
    const { found } = await find([COPY], {
      [COPY]: page(FACTS, { ...FACTS, title: "Porter" }),
    })
    expect(found.kind).toBe("unreadable")
  })

  it.each([
    [
      { minValue: 100000, maxValue: 120000, unitText: "YEAR" },
      "USD 100,000–120,000 YEAR",
    ],
    [{ value: 50, maxValue: null, unitText: "HOUR" }, "USD 50 HOUR"],
    [{ minValue: 100000, maxValue: "" }, "USD 100,000"],
    [{}, null],
  ])("says the pay of %j as %j", async (value, pay) => {
    const { found } = await find([COPY], {
      [COPY]: page({ ...FACTS, baseSalary: { currency: "USD", value } }),
    })
    expect(found).toMatchObject({ posting: { pay } })
  })

  it("reads a remote job by its type, whatever its case", async () => {
    const facts = {
      ...FACTS,
      jobLocation: { address: { addressCountry: "US" } },
      jobLocationType: "Telecommute",
    }
    const { found } = await find(
      [COPY],
      { [COPY]: page(facts) },
      { location: "Remote" }
    )
    expect(found.kind).toBe("read")
  })

  it.each([
    "<script ".repeat(50_000),
    "<div>".repeat(20_000),
    "<meta ".repeat(50_000),
  ])(
    "goes on past a page that is only noise",
    async (noise) => {
      const { found } = await find([COPY, WORKABLE], {
        [COPY]: noise,
        [WORKABLE]: page({ ...FACTS, hiringOrganization: "Quill Harbor" }),
      })
      expect(found.kind).toBe("read")
    },
    5000
  )
})

describe("a page with no facts, only words", () => {
  const words = (
    title = "[Remote Job] Platform Engineer at Quill Harbor | Some Nomads",
    notice = ""
  ): string =>
    `<html><head><meta property="og:title" content="${title}" /></head><body>
    <a href="/">Jobs</a> <h1>Platform Engineer</h1><div>Quill Harbor</div>
    <div>Full-time</div><div>Oakland, CA</div><div>Posted 1 week ago</div>
    <p>${notice}</p>${WHOLE}<footer>About us</footer></body></html>`

  it("reads its job, and since when it may be up", async () => {
    const { found } = await find([COPY], { [COPY]: words() })
    expect(found).toMatchObject({
      kind: "read",
      from: "copy",
      posting: {
        places: ["Oakland, CA"],
        remote: true,
        jobType: "Full-time",
        postedOn: null,
        postedSince: "2026-12-17",
      },
    })
  })
  it("never calls the job closed for a copy that expired", async () => {
    const { found } = await find([COPY], {
      [COPY]: words(undefined, "The job listing has expired."),
    })
    expect(found).toMatchObject({ kind: "unreadable", why: "none-is-it" })
  })
  it.each([
    "[Remote Job] Senior Platform Engineer at Quill Harbor | Some Nomads",
    "Platform Engineer at Quill Harbor Health | Some Nomads",
    "Platform Engineer Jobs | Some Nomads",
  ])("doesn't take %s", async (title) => {
    const { found } = await find([COPY], { [COPY]: words(title) })
    expect(found.kind).toBe("unreadable")
  })
})

describe("a page of words that could mislead", () => {
  const PAD =
    "<p>We keep boats, docks and lamps in order, day and night, whatever the weather is.</p>"
  const body = (
    head: string,
    { rest = WHOLE, title = "Platform Engineer at Quill Harbor" } = {}
  ): string =>
    `<html><head><title>${title}</title></head><body><h1>Platform Engineer</h1>
    <div>Quill Harbor</div>${head}${rest}</body></html>`
  const line = (...lines: ReadonlyArray<string>): string =>
    lines.map((l) => `<div>${l}</div>`).join("")
  const kindOf = async (
    html: string,
    job: Partial<Suggested> = {}
  ): Promise<unknown> => (await find([COPY], { [COPY]: html }, job)).found.kind

  it("reads the plain one", async () => {
    expect(await kindOf(body(line("Oakland, CA")))).toBe("read")
  })
  it.each([
    "We will keep this posting open until the position has been filled.",
    "This position supports our closed beta",
    "We are no longer accepting agency submissions",
    "Report this job as expired",
  ])("doesn't take %j for its end", async (said) => {
    expect(await kindOf(body(line("Oakland, CA", said)))).toBe("read")
  })
  it.each([
    "This job has expired.",
    "The position has been filled",
    "Sorry, this job is no longer available",
    "This role is no longer accepting applications",
  ])("takes %j for its end", async (said) => {
    expect(await kindOf(body(line("Oakland, CA", said)))).toBe("unreadable")
  })
  it("takes words far down for the posting's own", async () => {
    const far = line(
      ...Array.from({ length: 30 }, () => "Boats"),
      "This job has expired."
    )
    expect(await kindOf(body(line("Oakland, CA") + far))).toBe("read")
  })
  it.each([["another job's place", line("Similar jobs near", "Oakland, CA")]])(
    "isn't misled by %s",
    async (_, head) => {
      expect(await kindOf(body(head))).toBe("unreadable")
    }
  )
  it.each([
    [
      ["Berlin", "Oakland, CA"],
      ["Berlin", "Oakland, CA"],
    ],
    [
      ["Oakland, CA", "Remote - Germany"],
      ["Oakland, CA", "Remote - Germany"],
    ],
    [
      ["Anywhere", "Europe only"],
      ["Anywhere", "Europe only"],
    ],
    [["Offices: Oakland, CA"], ["Offices: Oakland, CA"]],
    [["Remote", "🇩🇪 Germany"], ["🇩🇪 Germany"]],
    [["Full-time", "Remote"], []],
  ])(
    "keeps every line of where, and is never sure: %j",
    async (said, places) => {
      for (const location of ["Oakland, CA", "Remote"]) {
        // oxlint-disable-next-line no-await-in-loop -- two small cases, in turn
        const { found } = await find(
          [COPY],
          { [COPY]: body(line(...said, PAD)) },
          { location }
        )
        expect(found).toMatchObject({ kind: "read", place: "unsure" })
        expect(found).toHaveProperty("posting.places", places)
      }
    }
  )
  it("doesn't read a teaser by another job's list", async () => {
    const rest = `<p>Keep it running.</p><h3>Similar jobs</h3>${WHOLE}`
    expect(await kindOf(body(line("Oakland, CA"), { rest }))).toBe("unreadable")
  })
  it("reads no page whose title isn't on it", async () => {
    const html = body(line("Oakland, CA")).replace(
      "<h1>Platform Engineer</h1>",
      ""
    )
    expect(await kindOf(html)).toBe("unreadable")
  })
  it("reads a title in single quotes", async () => {
    const html = body(line("Oakland, CA")).replace(
      /<title>.*<\/title>/,
      `<meta property='og:title' content='Platform Engineer at Quill Harbor'>`
    )
    expect(await kindOf(html)).toBe("read")
  })
  it("isn't held up by a robots.txt or a page of nothing", async () => {
    const { found } = await find([COPY], {
      "https://remote.example/robots.txt": "\n".repeat(200_000),
      [COPY]: body(line("Oakland, CA") + "[".repeat(1_000_000)),
    })
    expect(found.kind).toBeDefined()
  }, 5000)
})

describe("the run's own boards", () => {
  const LINK = "https://boards.greenhouse.io/quill/jobs/1"
  const api = (id: number): string =>
    `https://boards-api.greenhouse.io/v1/boards/quill/jobs/${String(id)}?pay_transparency=true`
  const job = (content = WHOLE): string =>
    JSON.stringify({
      title: "Platform Engineer",
      company_name: "Quill Harbor",
      content,
      location: { name: "Oakland, California, United States" },
      first_published: "2026-12-20T20:00:00Z",
      absolute_url: LINK,
    })

  it("reads one as the employer's, whole or not", async () => {
    const { found } = await find([LINK], { [api(1)]: job("<p>Come.</p>") })
    expect(found).toMatchObject({ kind: "read", from: "hiring-system" })
  })
  it("can't choose between two on a board's two hosts", async () => {
    const { found } = await find(
      [LINK, "https://job-boards.greenhouse.io/quill/jobs/2"],
      { [api(1)]: job(), [api(2)]: job("<p>Nights.</p>") }
    )
    expect(found).toMatchObject({ why: "several-are" })
  })
  it("asks nothing more once refused", async () => {
    const { asked } = await find(
      [LINK, "https://boards.greenhouse.io/quill/jobs/2"],
      { [api(1)]: { status: 429 } }
    )
    expect(asked).toEqual([api(1)])
  })
  it("tells one that is gone from one that didn't answer", async () => {
    const gone = await find([LINK], { [api(1)]: { status: 404 } })
    expect(gone.found).toMatchObject({ why: "none-is-it" })
    const down = await find([LINK], { [api(1)]: { status: 503 } })
    expect(down.found).toMatchObject({ why: "no-answer" })
  })
})

describe("where an agent may read", () => {
  it.each([
    "https://www.indeed.com/viewjob?jk=1",
    "https://www.indeed.com./viewjob?jk=1",
    "https://cts.indeed.com/x",
    "https://uk.indeed.com/x",
    "https://www.linkedin.com/jobs/view/1",
    "https://lnkd.in/x",
    "https://indeedhi.re/x",
    "https://www.glassdoor.com/x",
    "https://www.glassdoor.co.uk/x",
  ])("never opens %s, nor follows a link to it", async (link) => {
    const { found, asked } = await find([link, COPY], {
      [COPY]: { status: 302, location: link },
    })
    expect(found.kind).toBe("unreadable")
    expect(asked).toEqual(["https://remote.example/robots.txt", COPY])
  })

  it("follows a link within its site, and to no other", async () => {
    const www = "https://www.remote.example/jobs/1"
    const near = await find([COPY], {
      [COPY]: { status: 301, location: www },
      [www]: page(FACTS),
    })
    expect(near.found.kind).toBe("read")
    for (const location of [
      "https://other.example/1",
      "http://remote.example/1",
    ]) {
      // oxlint-disable-next-line no-await-in-loop -- two small cases, in turn
      const far = await find([COPY], { [COPY]: { status: 301, location } })
      expect(far.asked).not.toContain(location)
    }
    const round = await find([COPY], {
      [COPY]: { status: 301, location: COPY },
    })
    expect(round.found).toMatchObject({ why: "none-is-it" })
  })

  it.each([
    "https://127.0.0.1/1",
    "https://10.0.0.8/1",
    "https://169.254.169.254/latest",
    "https://2130706433/1",
    "https://[::1]/1",
    "https://localhost/1",
    "https://localhost./1",
    "https://router./1",
    "https://home.local/1",
  ])("never asks %s, which is no public address", async (link) => {
    const { found, asked } = await find([link], { [link]: page(FACTS) })
    expect([found.kind, asked]).toEqual(["unreadable", []])
  })

  it("isn't held up by a rule of many stars or a path without end", async () => {
    const long = `${COPY}/${"a".repeat(12_000)}`
    const stars = await find([long], {
      "https://remote.example/robots.txt": `User-agent: *\nDisallow: /${"*".repeat(200_000)}b`,
    })
    expect(stars.found.kind).toBe("unreadable")
  }, 2000)

  it.each([
    ["an escape in the address", "https://remote.example/%6Aobs/1", "/jobs/"],
    ["an escape in the rule", "https://remote.example/jobs/1", "/%6Aobs/"],
    ["a path too long", `https://remote.example/${"a".repeat(3000)}`, "/x"],
    ["a rule of many stars", COPY, "/*a*b*c*d*e*f*g*h*i"],
  ])("reads nothing past %s", async (_, link, rule) => {
    const { asked } = await find([link], {
      "https://remote.example/robots.txt": `User-agent: *\nDisallow: ${rule}`,
      [link]: page(FACTS),
    })
    expect(asked).toEqual(["https://remote.example/robots.txt"])
  })

  it("asks robots.txt of where a link leads, on that very host", async () => {
    const www = "https://www.remote.example/private/1"
    const { found, asked } = await find([COPY], {
      [COPY]: { status: 301, location: www },
      "https://www.remote.example/robots.txt":
        "User-agent: *\nDisallow: /private/",
      [www]: page(FACTS),
    })
    expect(found.kind).toBe("unreadable")
    expect(asked).not.toContain(www)
  })

  it("goes on past links that are none, and a fetch that fails", async () => {
    const fails = (): Promise<never> => Promise.reject(new Error("no network"))
    const links = ["no link", "http://remote.example/1", COPY]
    const found = await findSuggested(
      { ...JOB, links },
      {
        get: fails,
        getPage: fails,
        now: NOW,
        isLate: () => false,
        refused: new Map(),
      }
    )
    expect(found).toMatchObject({ kind: "unreadable", why: "no-answer" })
  })

  it.each([
    [403, "none-is-it"],
    [503, "no-answer"],
  ])(
    "reads nothing of a site whose robots.txt answers %i",
    async (status, why) => {
      const { found, asked } = await find([COPY], {
        "https://remote.example/robots.txt": { status },
        [COPY]: page(FACTS),
      })
      expect(found).toMatchObject({ why })
      expect(asked).not.toContain(COPY)
    }
  )

  it.each([
    ["everyone", "User-agent: *\nDisallow: /jobs/"],
    ...[
      "Claude-User",
      "ClaudeBot",
      "Claude-SearchBot",
      "Claude-Web",
      "anthropic-ai",
    ].map((agent) => [
      agent,
      `User-agent: *\nAllow: /\n\nUser-agent: ${agent}\nDisallow: /`,
    ]),
    [
      "any model",
      "User-agent: *\nContent-Signal: search=yes, ai-input=no\nAllow: /",
    ],
  ])("leaves a site that turns away %s", async (_, robots) => {
    const { found, asked } = await find([COPY], {
      "https://remote.example/robots.txt": robots,
      [COPY]: page(FACTS),
    })
    expect(found.kind).toBe("unreadable")
    expect(asked).toEqual(["https://remote.example/robots.txt"])
  })

  it.each([401, 403, 407, 429, 451])(
    "asks a site nothing more after a %i",
    async (status) => {
      const { asked } = await find([COPY, `${COPY}-2`], { [COPY]: { status } })
      expect(asked).toEqual(["https://remote.example/robots.txt", COPY])
    }
  )
})

describe("isWhole", () => {
  it.each([
    ["What you'll bring\n * Rust\n * SQL", true],
    ["Qualifications:\n- Rust\n- SQL\nApply today.", true],
    ["Requirements\n * Rust\n * SQL\nRead more", false],
    ["The ideal candidate has\n ● Rust\n ● SQL", true],
    ["Requirements\n * Rust\nApply today.", false],
    ["What you'll do\n * Sail\n * Row", false],
    ["What you'll get\n * Lunch\n * Dental", false],
    ["Requirements\n * Rust\n * SQL\nRead more [https://a.example/1]", false],
    ["Requirements\n * Rust\n * SQL\nView the full job description", false],
    ["Requirements\n * Rust\n * SQL\nWe also want…\nApply now", false],
    ["Requirements\n * Rust\n * 5 yea…\nPay\nPlace\nApply", false],
    ["The Quill Harbor experience\n * Lunch\n * Dental", false],
    ["You have the chance to:\n * Sail\n * Row", false],
    ["Requirements\n * Rust\n * SQL\nAnd more… Read more", false],
    ["Requirements\n * Rust\n * SQL\nAnd more […]", false],
    ["Requirements\n * Rust\n * SQL\nRead more [/jobs/1]", false],
    ["No experience required! We offer:\n * Lunch\n * Dental", false],
    ["Requirements\n * Rust\n * SQL\nContinue reading", false],
    [
      "Requirements\n * Rust\n * SQL\nSign in to view the full description",
      false,
    ],
    [
      "Requirements\n * Rust\n * SQL\nView all\nView full company profile",
      true,
    ],
    ["Benefits\n * Lunch\n * Dental", false],
    ["You have a chance to build.", false],
  ])("%j is %s", (description, whole) => {
    expect(isWhole(description)).toBe(whole)
  })
})

it("isn't held up by a line of dots or a page of places", async () => {
  expect(isWhole(`Requirements\n * ${".".repeat(200_000)}a\n * SQL`)).toBe(true)
  const jobLocation = Array.from({ length: 20_000 }, () => FACTS.jobLocation)
  const { found } = await find([COPY], {
    [COPY]: page({ ...FACTS, jobLocation }),
  })
  expect(found.kind).toBe("read")
}, 2000)

it("refuses a suggestion with a word too many", () => {
  expect(parseSuggested(JSON.stringify([{ ...JOB, pay: "$1" }])).ok).toBe(false)
})
