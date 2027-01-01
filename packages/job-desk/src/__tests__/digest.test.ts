import { readFileSync } from "node:fs"
import { parseDecisions } from "@job-desk/decisions"
import type { Digest } from "@job-desk/digest"
import {
  parseDigest,
  RESUME_VARIANTS,
  SOFTWARE_VARIANTS,
  SUBMISSION_TEMPLATES,
} from "@job-desk/digest"
import { digestFindings } from "@job-desk/findings"
import { fingerprint } from "@job-desk/fingerprint"
import { FORBIDDEN_TERMS } from "@job-desk/policy"
import type { Scouts } from "@job-desk/scouts"
import { parseScouts } from "@job-desk/scouts"
import { describe, expect, it } from "vitest"

const SAMPLE = readFileSync(
  new URL("../sample.digest.json", import.meta.url),
  "utf8"
)

function sample(): Digest {
  const parsed = parseDigest(SAMPLE)
  if (!parsed.ok) throw new Error(parsed.problem)
  return parsed.value
}

function messages(digest: Digest): ReadonlyArray<string> {
  return digestFindings(digest).map((f) => `${f.path}: ${f.message}`)
}

describe("the sample digest", () => {
  it("parses and breaks no rule", () => {
    expect(messages(sample())).toEqual([])
  })
})

describe("the sample digest's postings", () => {
  // The web builds show it to anyone: it must name no posting I looked at.
  it("are made up, each linking to example.com", () => {
    for (const pick of sample().picks) {
      expect(new URL(pick.posting.applyUrl).hostname).toBe("jobs.example.com")
    }
  })
})

/**
 * SD1: the sample digest carries no real person's contact details.
 * - Claim: every paste kit's Email, Location, GitHub and Portfolio field in
 *   `sample.digest.json` is the made-up person's below, and every email
 *   address and every web address on one of `ADDRESS`'s top-level domains,
 *   with or without a scheme, in any string in the file, is on a name
 *   reserved for examples (RFC 2606, RFC 6761).
 * - Family: every pick of the sample, every such field, every address in its
 *   text, and every build that shows it (each reads this file, `sample.ts`).
 * - Proof: the two tests below, over every pick and the whole parsed file.
 * - Tolerance: free text that names no such address (cover letters, drafted
 *   answers) is read by review, not by these tests.
 */
describe("the sample digest's paste kits (SD1)", () => {
  const PERSON: Readonly<Record<string, string>> = {
    Email: "sam.rivera@example.com",
    Location: "Springfield, IL",
    GitHub: "https://github.example/sam-rivera",
    Portfolio: "https://sam-rivera.example",
  }

  /** RFC 2606 and RFC 6761. */
  const reserved = (host: string): boolean =>
    /(^|\.)example\.(com|net|org)$/.test(host) || host.endsWith(".example")

  /**
   * An email address's domain, or a web address's host, scheme or not: on
   * the top-level domains a person's address is likely on, so file names
   * (`.json`, `.py`) and versions are not read as hosts.
   */
  const ADDRESS =
    /(?:[\w.+-]+@|(?:https?:\/\/)?)((?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|app|me|co|ai|us|edu|gov|info|example))(?![a-z0-9-])/gi

  it("give a made-up person's contact details, in every pick", () => {
    const contacts = sample().picks.flatMap((pick) =>
      pick.kit.fields.filter((field) => Object.hasOwn(PERSON, field.label))
    )
    expect(contacts.length).toBeGreaterThan(0)
    for (const { label, value } of contacts) {
      expect(value, label).toBe(PERSON[label])
    }
  })

  it("name only reserved domains, in any address anywhere in the file", () => {
    // Every string the file holds, parsed, so an escaped `\/` reads as itself.
    const strings: Array<string> = []
    const walk = (value: unknown): void => {
      if (typeof value === "string") strings.push(value)
      else if (value !== null && typeof value === "object") {
        Object.values(value).forEach(walk)
      }
    }
    walk(JSON.parse(SAMPLE))
    const found = strings.flatMap((text) => [...text.matchAll(ADDRESS)])
    expect(found.length).toBeGreaterThan(0)
    for (const [address, host = ""] of found) {
      expect(reserved(host.toLowerCase()), address).toBe(true)
    }
    for (const real of [
      "a@mail.io",
      "HTTPS://Site.dev/x",
      "github.com/someone",
      "www.someone.me",
    ]) {
      const host = [...real.matchAll(ADDRESS)][0]?.[1]
      expect(host, real).toBeDefined()
      expect(reserved((host ?? "").toLowerCase()), real).toBe(false)
    }
  })
})

describe("parseDigest", () => {
  it("names what is wrong, by path", () => {
    const digest = sample()
    digest.picks[0]!.scores.fit = 1.4
    const parsed = parseDigest(JSON.stringify(digest))
    expect(parsed.ok).toBe(false)
    if (!parsed.ok)
      expect(parsed.problem).toMatch(/^Not a digest: picks\.0\.scores\.fit/)
  })

  it("reads an older digest's `transcribed` as `notesDone`", () => {
    const { notesDone: _, ...older } = sample()
    const notes = ["2026-10-18_tid-7f2a_voice-1.webm"]
    const parsed = parseDigest(JSON.stringify({ ...older, transcribed: notes }))
    expect(parsed).toMatchObject({ ok: true, value: { notesDone: notes } })
    // A digest that has both keeps its own `notesDone`.
    const both = { ...older, notesDone: [], transcribed: notes }
    expect(parseDigest(JSON.stringify(both))).toMatchObject({
      ok: true,
      value: { notesDone: [] },
    })
  })

  it("takes an apply link longer than home keeps a scout's", () => {
    const digest = sample()
    digest.picks[0]!.posting.applyUrl = `https://apply.example/?r=${"a".repeat(3_000)}`
    expect(parseDigest(JSON.stringify(digest)).ok).toBe(true)
  })

  it("refuses a file that isn't JSON", () => {
    expect(parseDigest("digest")).toEqual({
      ok: false,
      problem: "That file isn’t JSON.",
    })
  })

  it("refuses a software pick that names a family", () => {
    const digest = sample()
    const [first, ...rest] = digest.picks
    const named = { ...first, family: "data" }
    expect(
      parseDigest(JSON.stringify({ ...digest, picks: [named, ...rest] })).ok
    ).toBe(false)
  })
})

/** A file in `@some-ui/resume`, read as text: the lists below copy its own. */
function resumeFile(path: string): string {
  return readFileSync(
    new URL(`../../../ui/resume/${path}`, import.meta.url),
    "utf8"
  )
}

describe("the résumé lists a digest names", () => {
  it("are the compositions the résumé builds", () => {
    const [, list] = /export const variants = \[([^\]]*)\]/.exec(
      resumeFile("scripts/typst.mjs")
    )!
    const names = [...list!.matchAll(/"([^"]+)"/g)].map(([, name]) => name)
    expect(RESUME_VARIANTS).toEqual(names)
  })

  it("send a software pick only the compositions the résumé tracks as software", () => {
    const source = resumeFile("src/data/resume.typ")
    const software = [
      ...source.matchAll(/^ {2}([a-z-]+): \(\s*track: "software"/gm),
    ].map(([, name]) => name)
    expect(SOFTWARE_VARIANTS).toEqual(software)
  })

  it("rule out the terms the résumé does", () => {
    const [, list] = /const FORBIDDEN_TERMS = \[([^\]]*)\]/.exec(
      resumeFile("scripts/check-claims.mjs")
    )!
    const terms = [...list!.matchAll(/"([^"]+)"/g)].map(([, term]) => term)
    expect(FORBIDDEN_TERMS).toEqual(terms)
  })

  it("are the layouts that take contact details", () => {
    const envelope: unknown = JSON.parse(resumeFile("src/pii/envelope.json"))
    expect(envelope).toMatchObject({ templates: SUBMISSION_TEMPLATES })
  })
})

describe("digestFindings", () => {
  it("holds each track to its daily count", () => {
    const digest = sample()
    const extra = digest.picks.filter((p) => p.track === "adjacent")[0]!
    digest.picks.push({ ...extra, id: "dup-0001" })
    expect(messages(digest)).toContain("picks: 3 adjacent picks; the most is 2")
  })

  it("finds a posting picked twice, or picked and set aside", () => {
    const digest = sample()
    digest.picks.push({ ...digest.picks[0]!, id: "avm-again" })
    digest.setAside.push({
      ...digest.setAside[0]!,
      fingerprint: digest.picks[1]!.fingerprint,
    })
    expect(messages(digest)).toEqual(
      expect.arrayContaining([
        "picks.4.fingerprint: same posting as picks.0",
        "setAside.4.fingerprint: also picked as picks.1",
      ])
    )
  })

  it("checks each fingerprint against its posting", () => {
    const digest = sample()
    digest.picks[0]!.fingerprint = "northwind|engineer|remote"
    expect(messages(digest)).toEqual([
      'picks.0.fingerprint: should be "northwind avionics|backend engineer|remote"',
    ])
  })

  it("never picks a customer-facing or phone role", () => {
    const digest = sample()
    digest.picks[2]!.posting.title = "Technical Support Engineer"
    digest.picks[2]!.fingerprint = fingerprint(digest.picks[2]!.posting)
    expect(messages(digest)).toEqual([
      "picks.2.posting.title: customer-facing or phone roles are never picked",
    ])
  })

  it("sets aside a stale posting", () => {
    const digest = sample()
    digest.picks[1]!.posting.postedOn = "2026-07-28"
    expect(messages(digest)).toEqual([
      "picks.1.posting.postedOn: older than 30 days on 2026-10-18",
    ])
  })

  it("lets only a scout's pick be undated", () => {
    const digest = sample()
    // The sample's undated pick came from a scout (SC3, owner, 2026-10-31).
    expect(digest.picks[3]!.posting.postedOn).toBe(null)
    expect(digest.scouts.find((s) => s.pickId === digest.picks[3]!.id)).toBe(
      digest.scouts[1]
    )
    digest.picks[1]!.posting.postedOn = null
    expect(messages(digest)).toEqual([
      "picks.1.posting.postedOn: only a scout's pick may be undated",
    ])
    digest.scouts[1]!.pickId = null
    digest.scouts[1]!.verdict = "not-found"
    expect(messages(digest)).toEqual([
      "picks.1.posting.postedOn: only a scout's pick may be undated",
      "picks.3.posting.postedOn: only a scout's pick may be undated",
    ])
  })

  it("finds the same role picked from two places", () => {
    const digest = sample()
    digest.queue = null // room for a third software pick
    const remote = digest.picks[1]!
    const posting = { ...remote.posting, location: "Oakland, CA" }
    digest.picks.push({
      ...remote,
      id: "apl-oak1",
      posting,
      fingerprint: fingerprint(posting),
    })
    expect(messages(digest)).toEqual([
      "picks.4.fingerprint: same role as picks.1, in another place",
    ])
  })

  it("finds the same role set aside from two places, or picked and set aside", () => {
    const digest = sample()
    const aside = digest.setAside[0]!
    digest.setAside.push({
      ...aside,
      fingerprint: fingerprint({ ...aside, location: "Oakland, CA" }),
    })
    const { company, title } = digest.picks[1]!.posting
    digest.setAside.push({
      company,
      title,
      why: "Seen again from Berkeley",
      fingerprint: fingerprint({ company, title, location: "Berkeley, CA" }),
    })
    expect(messages(digest)).toEqual([
      "setAside.4.fingerprint: same role as setAside.0, in another place",
      "setAside.5.fingerprint: same role as picks.1, in another place",
    ])
  })

  it("checks a set-aside fingerprint against its company and title", () => {
    const digest = sample()
    digest.setAside[0]!.title = "Frontend Engineer"
    expect(messages(digest)).toEqual([
      'setAside.0.fingerprint: should start "juniper row|frontend engineer|", from its company and title',
    ])
  })

  it("lists at most 40 set-aside postings", () => {
    const digest = sample()
    const many = Array.from({ length: 41 }, (_, n) => ({
      company: `Co ${n}`,
      title: "Engineer",
      why: "Stale",
      fingerprint: fingerprint({
        company: `Co ${n}`,
        title: "Engineer",
        location: "Remote",
      }),
    }))
    expect(parseDigest(JSON.stringify({ ...digest, setAside: many })).ok).toBe(
      false
    )
  })

  it("counts at least the postings it lists as seen", () => {
    const digest = sample()
    digest.seen = 3
    expect(messages(digest)).toEqual([
      "seen: 3 is fewer than the 8 postings picked or set aside",
    ])
  })

  it("builds at the commit the fits were checked at", () => {
    const digest = sample()
    digest.evidence.someUi = "e61af8f"
    expect(messages(digest)).toEqual([
      "picks.0.resume.ref: builds at cb503cb, but the fits were checked at e61af8f",
      "picks.1.resume.ref: builds at cb503cb, but the fits were checked at e61af8f",
      "picks.2.resume.ref: builds at cb503cb, but the fits were checked at e61af8f",
    ])
  })

  it("patches an adjacent pick with its own family's composition", () => {
    const digest = sample()
    const resume = digest.picks[3]!.resume
    if (resume.kind === "patch") resume.variant = "data"
    expect(messages(digest)).toEqual([
      "picks.3.resume.variant: a qa pick's patch is the qa composition",
    ])
  })

  it("links at most one résumé PR, and only to change a composition that exists", () => {
    const digest = sample()
    const [software, , , qa] = digest.picks
    if (qa!.resume.kind === "patch") qa!.resume.pr = 1901
    expect(messages(digest)).toEqual([])

    // Two picks may wait on one PR when both want the change it makes.
    const data = digest.picks[2]!
    const twin = structuredClone(qa!)
    twin.id = "kes-21c1"
    twin.posting.title = "SDET II"
    twin.posting.postedOn = "2026-10-12"
    twin.fingerprint = fingerprint(twin.posting)
    digest.picks[2] = twin
    expect(messages(digest)).toEqual([])
    if (twin.resume.kind === "patch") twin.resume.variant = "data"
    expect(messages(digest)).toEqual([
      "picks.3.resume.pr: PR #1901 changes data, not qa",
      "picks.2.resume.variant: a qa pick's patch is the qa composition",
    ])
    digest.picks[2] = data

    software!.resume = {
      kind: "patch",
      variant: "embedded",
      template: "safe",
      fallback: "backend",
      pr: 1902,
      change: "A composition that leads with the firmware work.",
    }
    expect(messages(digest)).toEqual([
      "picks: links 2 résumé PRs; the most is 1",
      "picks.0.resume.pr: a run's PR changes an existing composition, not a new embedded",
    ])
  })

  it("sends each pick a composition of its own track", () => {
    const digest = sample()
    const [software, , data, qa] = digest.picks
    if (software!.resume.kind === "build") software!.resume.variant = "data"
    if (data!.resume.kind === "build") data!.resume.variant = "backend"
    if (qa!.resume.kind === "patch") qa!.resume.fallback = "solutions"
    expect(messages(digest)).toEqual([
      "picks.0.resume.variant: a software pick sends one of backend, platform, fullstack",
      "picks.2.resume.variant: a data pick sends the data composition",
      "picks.3.resume.fallback: a qa pick sends the qa composition",
    ])
  })

  it("links a scout to a pick only when the run agreed with it", () => {
    const digest = sample()
    digest.scouts.push({
      scoutId: "sc-1234",
      verdict: "disagree",
      note: "Senior only",
      pickId: "nor-0b77",
      rule: null,
      review: null,
      suggested: null,
    })
    expect(messages(digest)).toEqual([
      "scouts.2.pickId: a scout the run did not agree with became no pick",
    ])
  })

  it("finds a posting set aside twice", () => {
    const digest = sample()
    digest.setAside.push({ ...digest.setAside[0]! })
    expect(messages(digest)).toEqual([
      "setAside.4.fingerprint: same posting as setAside.0",
    ])
  })

  it("finds a posting dated after the digest", () => {
    const digest = sample()
    digest.picks[1]!.posting.postedOn = "2026-10-19"
    expect(messages(digest)).toEqual([
      "picks.1.posting.postedOn: after the digest's day, 2026-10-18",
    ])
  })

  it("matches what not to claim as a whole word", () => {
    const digest = sample()
    digest.picks[1]!.dontClaim.push("Java")
    digest.picks[1]!.fits[0]!.detail = "JavaScript and TypeScript services."
    expect(messages(digest)).toEqual([])
    digest.picks[1]!.fits[0]!.detail = "Services in Java."
    expect(messages(digest)).toEqual([
      'picks.1.fits.0: claims "Java", which dontClaim rules out',
    ])
  })

  it("finds a fit that claims what the evidence or the pick rules out", () => {
    const digest = sample()
    digest.picks[0]!.fits[0]!.detail = "Years of managed cloud tenure."
    expect(messages(digest)).toEqual([
      'picks.0.fits.0: claims "Managed cloud tenure", which dontClaim rules out',
    ])
    digest.picks[0]!.fits[0]!.detail = "Ran it on Terraform."
    expect(messages(digest)).toEqual([
      'picks.0.fits.0: claims "Terraform", which the evidence doesn\'t support',
    ])
  })

  it("reviews a scout it scored and didn't pick, and no other", () => {
    const digest = sample()
    const review = (
      fit: number
    ): NonNullable<Digest["scouts"][number]["review"]> => ({
      scores: { fit, odds: 0.4, fitWhy: "covers some", oddsWhy: "remote" },
      gaps: [{ kind: "learnable" as const, text: "Go" }],
      sends: { variant: "qa" as const, template: "classic" as const },
    })
    let n = 0
    const scout = (
      verdict: "agree" | "disagree" | "not-found",
      more: { pickId?: string; rule?: string; fit?: number }
    ): Digest["scouts"][number] => ({
      scoutId: `sc-${String((n += 1))}`,
      suggested: null,
      verdict,
      note: "Why.",
      pickId: more.pickId ?? null,
      rule: more.rule ?? null,
      review: more.fit === undefined ? null : review(more.fit),
    })
    digest.scouts.push(
      scout("agree", { fit: 0.7 }),
      scout("disagree", { fit: 0.3 }),
      scout("disagree", { rule: "phone screens" }),
      scout("not-found", {}),
      scout("agree", { pickId: "nor-0b77" })
    )
    expect(messages(digest)).toEqual([])

    digest.scouts.splice(2)
    digest.scouts.push(
      scout("agree", {}),
      scout("not-found", { fit: 0.7 }),
      scout("agree", { pickId: "nor-0b77", fit: 0.7 }),
      scout("disagree", { fit: 0.7 }),
      scout("agree", { fit: 0.4 }),
      scout("agree", { rule: "senior title" })
    )
    expect(messages(digest)).toEqual([
      "scouts.2.review: a scout the run scored and didn't pick carries its review",
      "scouts.3.review: a scout the run couldn't find has no review",
      "scouts.4.review: a scout that became a pick has no review",
      "scouts.5.verdict: fit 0.7 is an agree; the cutoff is 0.5",
      "scouts.6.verdict: fit 0.4 is a disagree; the cutoff is 0.5",
      "scouts.7.rule: a scout a set-aside rule decided is a disagree and no pick",
    ])
  })

  it("opens a digest written before scouts were reviewed", () => {
    const scout = {
      scoutId: "sc-1",
      verdict: "not-found",
      note: "Gone",
      pickId: null,
    }
    const parsed = parseDigest(JSON.stringify({ ...sample(), scouts: [scout] }))
    expect(parsed.ok && parsed.value.scouts[0]?.review).toBe(null)
  })

  it("finds a scout verdict naming a pick that isn't there", () => {
    const digest = sample()
    digest.scouts.push({
      scoutId: "sc-1234",
      verdict: "agree",
      note: "Good fit",
      pickId: "nope-123",
      rule: null,
      review: null,
      suggested: null,
    })
    expect(messages(digest)).toEqual(["scouts.2.pickId: no pick nope-123"])
  })

  it("drafts every required question the form asks", () => {
    const digest = sample()
    digest.picks[0]!.kit.questions[0]!.draft = null
    digest.picks[0]!.kit.questions[1]!.required = true
    expect(messages(digest)).toEqual([
      "picks.0.kit.questions.0.draft: a required question has no draft",
      "picks.0.kit.questions.1.draft: a required question has no draft",
    ])
  })

  it("lists each question once", () => {
    const digest = sample()
    const { questions } = digest.picks[0]!.kit
    questions.push({ ...questions[0]! })
    expect(messages(digest)).toEqual([
      `picks.0.kit.questions.2.label: "${questions[0]!.label}" is asked twice`,
    ])
  })

  it("holds each draft to its length", () => {
    const digest = sample()
    const { kit } = digest.picks[0]!
    kit.coverLetter = "word ".repeat(251)
    kit.questions[0]!.draft = "word ".repeat(151)
    expect(messages(digest)).toEqual([
      "picks.0.kit.coverLetter: 251 words; the most is 250",
      "picks.0.kit.questions.0.draft: 151 words; the most is 150",
    ])
  })

  it("finds a draft that claims what the evidence or the pick rules out", () => {
    const digest = sample()
    const { kit } = digest.picks[0]!
    kit.coverLetter = "I have run services on Kubernetes."
    kit.questions[0]!.draft = "I kept the .NET services on-call."
    expect(messages(digest)).toEqual([
      'picks.0.kit.coverLetter: claims "Kubernetes", which the evidence doesn\'t support',
      'picks.0.kit.questions.0.draft: claims ".NET", which the evidence doesn\'t support',
    ])
    kit.coverLetter = "Years of managed cloud tenure."
    kit.questions[0]!.draft = null
    kit.questions[0]!.required = false
    expect(messages(digest)).toEqual([
      'picks.0.kit.coverLetter: claims "Managed cloud tenure", which dontClaim rules out',
    ])
  })

  it("leaves my phone number and address to me", () => {
    const digest = sample()
    const { kit } = digest.picks[0]!
    kit.coverLetter = "Call me at (510)-555-0134."
    kit.compensation = { ask: "$110,000", why: "I live at 12 Oak Street." }
    kit.fields.push({ label: "Telephone", value: "on request" })
    kit.answers.push({ label: "Street address", value: "Springfield" })
    for (const label of [
      "Phone ✱",
      "What is your phone number?",
      "Mobile",
      "Address line 1",
      "Address (optional)",
      "What’s your phone number?",
      "Phone # (with country code)",
    ])
      kit.answers.push({ label, value: "Mine" })
    expect(messages(digest)).toEqual([
      "picks.0.kit.coverLetter: a phone number or street address is mine to type",
      "picks.0.kit.compensation.why: a phone number or street address is mine to type",
      'picks.0.kit.fields.4.label: "Telephone" is mine to type',
      'picks.0.kit.answers.2.label: "Street address" is mine to type',
      'picks.0.kit.answers.3.label: "Phone ✱" is mine to type',
      'picks.0.kit.answers.4.label: "What is your phone number?" is mine to type',
      'picks.0.kit.answers.5.label: "Mobile" is mine to type',
      'picks.0.kit.answers.6.label: "Address line 1" is mine to type',
      'picks.0.kit.answers.7.label: "Address (optional)" is mine to type',
      'picks.0.kit.answers.8.label: "What’s your phone number?" is mine to type',
      'picks.0.kit.answers.9.label: "Phone # (with country code)" is mine to type',
    ])
  })

  it("takes a pay range or an email address as neither", () => {
    const digest = sample()
    const { kit } = digest.picks[0]!
    kit.compensation = {
      ask: "$110,000",
      why: "Inside the posted $95,000–$115,000 range, 2026-10-19.",
    }
    kit.fields.push({ label: "Email address", value: "me@example.com" })
    kit.answers.push({ label: "Built mobile apps?", value: "Yes" })
    kit.answers.push({ label: "Website address", value: "https://a.example" })
    expect(messages(digest)).toEqual([])
  })

  it("redrafts only a pick still open, once, under the kit's rules", () => {
    const digest = sample()
    digest.queue = {
      open: [
        {
          day: "2026-10-16",
          pickId: "ash-1a2b",
          track: "software",
          closed: false,
        },
        {
          day: "2026-10-16",
          pickId: "elm-3c4d",
          track: "software",
          closed: true,
        },
      ],
      lapsed: [],
    }
    digest.picks = digest.picks.filter((p) => p.track === "adjacent")
    const redraft = {
      day: "2026-10-16",
      pickId: "ash-1a2b",
      fit: ["ev-9"],
      coverLetter: "I built the pipelines this team runs.",
      questions: [{ label: "Why us?", required: true, draft: null }],
    }
    digest.redrafts = [
      redraft,
      { ...redraft, questions: [] },
      { ...redraft, pickId: "elm-3c4d", questions: [] },
      {
        ...redraft,
        pickId: "oak-5e6f",
        coverLetter: "On Kubernetes.",
        questions: [],
      },
    ]
    expect(messages(digest)).toEqual([
      "redrafts.0.questions.0.draft: a required question has no draft",
      "redrafts.1: 2026-10-16/ash-1a2b is redrafted twice",
      "redrafts.2: 2026-10-16/elm-3c4d is not an open pick in this digest's queue",
      "redrafts.3: 2026-10-16/oak-5e6f is not an open pick in this digest's queue",
      'redrafts.3.coverLetter: claims "Kubernetes", which the evidence doesn\'t support',
    ])
  })

  it("drafts one reply a request, by a kit's rules, or says what it lacks (#4715)", () => {
    const digest = sample()
    const reply = {
      outcomeId: "mail-1",
      from: "ev-1",
      draft: "I have worked with the tools you name for four years.",
      lacks: [],
    }
    digest.replies = [
      reply,
      { ...reply, outcomeId: "mail-2", draft: null, lacks: ["A start date"] },
    ]
    expect(messages(digest)).toEqual([])
    digest.replies = [
      reply,
      { ...reply, from: "ev-2" },
      { ...reply, outcomeId: "mail-2", draft: null },
      { ...reply, outcomeId: "mail-3", draft: "word ".repeat(401) },
      { ...reply, outcomeId: "mail-4", draft: "I run Kubernetes." },
      { ...reply, outcomeId: "mail-5", draft: "Call me on 415-555-0100." },
      {
        ...reply,
        outcomeId: "mail-6",
        draft: "I run Kubernetes at 12 Elm Street.",
      },
      ...[
        "See https://a.example.",
        "Write to me@a.example.",
        "At PO Box 12.",
        "On 4155550100.",
        "On +44 20 7946 0958.",
        "It is 078-05-1120.",
      ].map((draft, n) => ({
        ...reply,
        outcomeId: `mail-1${String(n)}`,
        draft,
      })),
      {
        ...reply,
        outcomeId: "mail-7",
        lacks: ["415-555-0100", "www.a.example"],
      },
    ]
    expect(messages(digest)).toEqual([
      "replies.1: mail-1 is answered twice",
      "replies.2: with no draft it says what it lacks",
      "replies.3.draft: 401 words; the most is 400",
      'replies.4.draft: claims "Kubernetes", which the evidence doesn\'t support',
      "replies.5.draft: a phone number or street address is mine to type",
      "replies.5.draft: a link, an email or a run of nine digits or more is mine to add",
      'replies.6.draft: claims "Kubernetes", which the evidence doesn\'t support',
      "replies.6.draft: a phone number or street address is mine to type",
      ...[7, 8, 9, 10, 11, 12].map(
        (n) =>
          `replies.${String(n)}.draft: a link, an email or a run of nine digits or more is mine to add`
      ),
      "replies.13.lacks.0: a phone number or street address is mine to type",
      "replies.13.lacks.0: a link, an email or a run of nine digits or more is mine to add",
      "replies.13.lacks.1: a link, an email or a run of nine digits or more is mine to add",
    ])
    // At the cap, and with the days and pay an answer may name.
    digest.replies = [
      { ...reply, draft: "word ".repeat(400).trim() },
      {
        ...reply,
        outcomeId: "mail-2",
        draft: "From 2019-2024, on 2026-10-19, for $110,000 to $115,000.",
      },
      {
        ...reply,
        outcomeId: "mail-3",
        draft:
          "2027-01-12 10:00, or 2027-01-11 - 2027-01-15.\n2019 - 2021\n2022 - 2024",
      },
      { ...reply, outcomeId: "mail-4", lacks: Array(12).fill("x".repeat(200)) },
    ]
    expect(messages(digest)).toEqual([])
    for (const bad of [
      { ...reply, draft: " " },
      { ...reply, lacks: [""] },
      { ...reply, lacks: ["x".repeat(201)] },
      { ...reply, lacks: Array(13).fill("x") },
      { ...reply, lacks: undefined },
      { ...reply, from: "no id!" },
    ])
      expect(
        parseDigest(JSON.stringify({ ...sample(), replies: [bad] })).ok
      ).toBe(false)
    // A digest from before them has none.
    const { replies: _, ...before } = sample()
    const parsed = parseDigest(JSON.stringify(before))
    expect(parsed.ok && (parsed.value.replies ?? null)).toBeNull()
  })

  it("carries each message I read, with what it asks or null, and none in a file before", () => {
    const file = {
      schema: "some-ui.job-decisions/1",
      day: "2027-01-02",
      digestDay: "2027-01-02",
      sharedAt: "2027-01-02T20:00:00Z",
      picks: [],
      notes: {},
      disagreements: [],
      outcomes: [],
    }
    const read = (messages: unknown): unknown => {
      const parsed = parseDecisions(JSON.stringify({ ...file, messages }))
      return parsed.ok && (parsed.value.messages ?? null)
    }
    const message = {
      id: "ev-1",
      outcomeId: "mail-1",
      at: "2027-01-02T19:00:00Z",
      asks: "Tell us more.\nWhen can you start?",
    }
    const none = { ...message, id: "ev-2", asks: null }
    expect(read([message, none])).toEqual([message, none])
    expect(read(undefined)).toBeNull()
    expect(read([{ ...message, at: "today" }])).toBe(false)
    for (const asks of ["", " ", "x".repeat(20_001), undefined])
      expect(read([{ ...message, asks }])).toBe(false)
    expect(read([{ ...message, asks: "x".repeat(20_000) }])).toHaveLength(1)
  })

  it("opens a digest written before the form was read", () => {
    const [first, second, ...rest] = sample().picks
    const digest = {
      ...sample(),
      picks: [
        { ...first, kit: { fields: [], answers: [], why: null } },
        {
          ...second,
          kit: {
            fields: [],
            answers: [],
            why: { prompt: "Why us?", draft: "The booking app." },
          },
        },
        ...rest,
      ],
    }
    const parsed = parseDigest(JSON.stringify(digest))
    if (!parsed.ok) throw new Error(parsed.problem)
    const [old, folded] = parsed.value.picks
    expect(old!.kit).toEqual({
      fields: [],
      answers: [],
      coverLetter: null,
      questions: [],
      compensation: null,
    })
    expect(folded!.kit.questions).toEqual([
      { label: "Why us?", required: false, draft: "The booking app." },
    ])
    // What the phone keeps opens again as it was.
    expect(parseDigest(JSON.stringify(parsed.value))).toEqual(parsed)
  })
})

describe("fingerprint", () => {
  it("ignores case, accents and punctuation", () => {
    expect(
      fingerprint({
        company: "Cobalt Field Systems, Inc",
        title: "Data Analyst - Jr./Mid.",
        location: "Remote",
      })
    ).toBe("cobalt field systems inc|data analyst jr mid|remote")
    expect(
      fingerprint({
        company: "Café  Co.",
        title: "QA",
        location: "Berkeley, CA",
      })
    ).toBe("cafe co|qa|berkeley ca")
  })
})

describe("the files the phone shares back", () => {
  const decisions = {
    schema: "some-ui.job-decisions/1",
    day: "2026-10-18",
    digestDay: "2026-10-18",
    sharedAt: "2026-10-18T22:10:00Z",
    picks: [
      {
        day: "2026-10-18",
        pickId: "tid-7f2a",
        fingerprint: "tidewater analytics|data analyst|remote",
        id: "4f1a2b3c-5d6e-4f70-8a9b-0c1d2e3f4a5b",
        decision: "taken",
        reasons: [],
        note: "",
        voice: [],
        debrief: {
          id: "0b3c9a52-6f1e-4d2a-9a43-8a1f0c7e2b11",
          minutes: 23,
          friction: 3,
          frictionChips: ["company-ats"],
          what: "Indeed sent me to Workday.",
          voice: ["2026-10-18_tid-7f2a_voice-1.webm"],
          result: "submitted",
        },
      },
      {
        day: "2026-10-18",
        pickId: "nor-0b77",
        fingerprint: "northwind avionics|software engineer|remote",
        id: "9e8d7c6b-5a49-4382-a1b0-c9d8e7f6a5b4",
        decision: "passed",
        reasons: ["seniority"],
        note: "Clearance for most contracts",
        voice: [],
        debrief: null,
      },
    ],
    disagreements: [],
    outcomes: [
      {
        id: "7d2e1f40-3b5a-4c8e-b1d9-2e6f8a0c4d53",
        fingerprint: "tidewater analytics|data analyst|remote",
        event: "reply",
        on: "2026-10-20",
        note: "",
      },
    ],
  }

  it("parses a day's decisions, one from before notes had ids included", () => {
    expect(parseDecisions(JSON.stringify(decisions))).toMatchObject({
      ok: true,
      value: { notes: {} },
    })
  })

  it("refuses a note name that isn't a voice file, or an id home wouldn't keep", () => {
    for (const notes of [
      { "notes.txt": "n1" },
      { "x_voice-1.webm": "an id/with a slash" },
      { "x_voice-1.webm": "" },
    ]) {
      expect(parseDecisions(JSON.stringify({ ...decisions, notes })).ok).toBe(
        false
      )
    }
  })

  it("parses a scout and wants at least one", () => {
    const scout = {
      id: "sc-a1b2",
      url: "https://www.indeed.com/viewjob?jk=0123456789abcdef",
      track: "adjacent",
      family: "qa",
      title: "SDET · Second Dinner",
      why: "Game testing",
      postingText: null,
      voice: [],
      addedAt: "2026-10-18T20:00:00Z",
    }
    const file = {
      schema: "some-ui.job-scouts/1",
      sharedAt: "2026-10-18T20:05:00Z",
    }
    expect(parseScouts(JSON.stringify({ ...file, scouts: [scout] })).ok).toBe(
      true
    )
    expect(parseScouts(JSON.stringify({ ...file, scouts: [] })).ok).toBe(false)
  })

  it("reads a scout's place and posted day, a page with none, and neither", () => {
    const scout = {
      id: "sc-a1b2",
      url: "https://jobs.gusto.com/postings/tarpon-health-junior-software-engineer",
      track: "software",
      family: null,
      title: "Junior Software Engineer · Tarpon Health",
      why: "",
      postingText: "Title: Junior Software Engineer",
      voice: [],
      addedAt: "2026-10-24T19:13:46Z",
    }
    const file = (more: Record<string, unknown>): string =>
      JSON.stringify({
        schema: "some-ui.job-scouts/1",
        sharedAt: "2026-10-24T19:14:00Z",
        scouts: [{ ...scout, ...more }],
      })
    const read = (
      more: Record<string, unknown>
    ): Scouts["scouts"][number] | string | undefined => {
      const parsed = parseScouts(file(more))
      return parsed.ok ? parsed.value.scouts[0] : parsed.problem
    }
    expect(read({ location: "Remote", postedOn: "2026-10-20" })).toMatchObject({
      location: "Remote",
      postedOn: "2026-10-20",
    })
    // Undated: the page shows no posted date.
    expect(read({ location: " Remote ", postedOn: null })).toMatchObject({
      location: "Remote",
      postedOn: null,
    })
    // A file from before both, or a scout I gave neither: each stays absent.
    const older = read({})
    expect(older).not.toHaveProperty("location")
    expect(older).not.toHaveProperty("postedOn")
    expect(read({ postedOn: "Oct 20" })).toMatch(
      /^Not a scouts file: scouts\.0\.postedOn/
    )
    expect(read({ location: " " })).toMatch(
      /^Not a scouts file: scouts\.0\.location/
    )
  })
})
