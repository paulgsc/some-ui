import { pacificDay } from "@some-ui/core-utils"
import { z } from "zod"

import { AppliedPartSchema } from "./application"
import { postingRef } from "./boards"
import { nameForms, startsAlike } from "./company-name"
import type { MailEvent } from "./mail"
import { MessageIdSchema, type Seen, verdictsOf } from "./seen"
import { parseWith, type Parsed } from "./shared"
import {
  type JobTies,
  MAX_TIES,
  tiedMessage,
  tiesFileName,
  tiesFindings,
} from "./ties"
import { messageIn } from "./trash"

/**
 * From what the mail check noted of an email to the codes it may keep
 * (`./ties`, MAIL-EVERY.md step 6), so what is cleaned, and how, is code's and
 * never a run's to decide again. The notes stay in the run's own folder.
 *
 * JG3 (promise, Change-Kind: story):
 * - Claim: an email gets a file of ties only once a check has settled it, as
 *   asking me something or with nothing to do, and while another file of it is
 *   kept that tells of my application; none when any kept of it turns a job
 *   down or says it was seen; and one at most. Two links get one code only
 *   when they name one thing, and `meeting` only where the site's own number of
 *   one meeting is known: a person's room, which many meet in, is a `link`.
 * - Family: each kind of file kept of an email, alone, with each other, and of
 *   another email; ties kept already; what the newest list says of it, or none;
 *   each site a link is known by, with its tracking, its letter case and its
 *   spare parts; any other site's link, told apart by its path, its query or
 *   what follows `#`; a link that names nothing; and a note that can't be read.
 * - Tolerance: two codes for one thing, where a site this doesn't know writes
 *   its link two ways, or a tracking link stands for it: those emails are then
 *   told by the rest. A hiring system this doesn't know reads as a company.
 * - Proof: `__tests__/tie-codes.test.ts`.
 */

const LINKS = z.array(z.string())
/** The most links of one kind an email's ties are made from. */
const MAX_LINKS = 5

/** What the check noted of one email, as it is in the email. */
const TieFactsSchema = z.strictObject({
  id: MessageIdSchema,
  /** Its Gmail thread. */
  thread: z.string().regex(/^[0-9a-f]{1,32}$/),
  /** The address it came from, alone. */
  from: z.string(),
  /** The job it names; one that isn't a line of its own is read as none. */
  role: z
    .string()
    .nullable()
    .transform(
      (role) => AppliedPartSchema.safeParse(role?.trim()).data ?? null
    ),
  /** Links that join a meeting, that pick a time, and that open the posting. */
  meeting: LINKS,
  scheduling: LINKS,
  posting: LINKS,
})

export type TieFacts = z.infer<typeof TieFactsSchema>

export function parseTieFacts(raw: string): Parsed<TieFacts> {
  return parseWith(TieFactsSchema, "what an email may share with others", raw)
}

/** Query names that only say how a link was reached; one a site may tell its pages by isn't here. */
const TRACKING =
  /^(?:utm_.*|gclid|fbclid|mc_[ce]id|_hs.*|trk.*|trackingid|gh_src)$/i

function urlOf(link: string): URL | null {
  let url: URL
  try {
    url = new URL(link.trim())
  } catch {
    return null
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null
  // Google's own link to another: what it leads to.
  const to =
    url.pathname === "/url" && isOn(url, "google.com")
      ? url.searchParams.get("q")
      : null
  return to === null ? url : urlOf(to)
}

const isOn = ({ hostname }: URL, site: string): boolean =>
  hostname === site || hostname.endsWith(`.${site}`)

const partsOf = ({ pathname }: URL): ReadonlyArray<string> =>
  pathname.split("/").filter((part) => part !== "")

/** A link by its site, its path and what else may tell it apart; null for a site's front page. */
function plainly(url: URL): string | null {
  const path = partsOf(url).join("/")
  const query = [...url.searchParams]
    .filter(([name]) => !TRACKING.test(name))
    .map(([name, value]) => `${name}=${value}`)
    .sort()
    .join("&")
  const rest = `${query === "" ? "" : `?${query}`}${url.hash}`
  return path === "" && rest === ""
    ? null
    : `${url.hostname.replace(/^www\./, "")}/${path}${rest}`
}

type Tie = {
  readonly is: JobTies["ties"][number]["is"]
  readonly value: string
}

/** A tie of kind `is`, or none for a link that names nothing. */
const tie = (is: Tie["is"], value: string | null): ReadonlyArray<Tie> =>
  value === null ? [] : [{ is, value }]

/** The number of one meeting where its site is known to give each its own; null for a person's room, or another page. */
function numberOf(url: URL): string | null {
  const [first = "", second] = partsOf(url)
  if (isOn(url, "zoom.us")) {
    // Ten digits are a person's own room.
    const number = partsOf(url).find((part) =>
      /^(?:\d{9}|\d{11,12})$/.test(part)
    )
    return number !== undefined && ["j", "w", "s", "wc"].includes(first)
      ? `zoom/${number}`
      : null
  }
  if (isOn(url, "meet.google.com"))
    return /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(first)
      ? `meet/${first.toLowerCase()}`
      : null
  if (isOn(url, "teams.microsoft.com") || isOn(url, "teams.live.com")) {
    const id =
      /meeting_([^/@%]+)/i.exec(url.pathname)?.[1] ??
      (first === "meet" ? second : undefined)
    return id === undefined ? null : `teams/${id}`
  }
  const webex = isOn(url, "webex.com") ? url.searchParams.get("MTID") : null
  return webex === null ? null : `webex/${webex.toLowerCase()}`
}

/** Whether a page is where anyone joins any meeting, by typing its number, or reads how. */
const isJoinPage = (url: URL): boolean =>
  isOn(url, "aka.ms") ||
  url.hostname.replace(/^www\./, "") === "microsoft.com" ||
  (isOn(url, "zoom.us") && ["join", "test"].includes(partsOf(url).at(0) ?? ""))

function meetingOf(link: string): ReadonlyArray<Tie> {
  const url = urlOf(link)
  if (url === null) return []
  const number = numberOf(url)
  if (number !== null) return tie("meeting", number)
  return isJoinPage(url) ? [] : tie("link", plainly(url))
}

/** A page to pick a time on: where its site is known, without the day it opens at or who it is for. */
function schedulingOf(link: string): ReadonlyArray<Tie> {
  const url = urlOf(link)
  if (url === null) return []
  const parts = partsOf(url).map((part) => part.toLowerCase())
  // Not any other site under these: an organisation has its own people there.
  const site = url.hostname.replace(/^(?:www|app)\./, "")
  if ((site === "calendly.com" || site === "cal.com") && parts.length > 1)
    return tie("link", `${site}/${parts.join("/")}`)
  return tie("link", plainly(url))
}

/** A posting by its board's own number where that is known. */
function postingOf(link: string): ReadonlyArray<Tie> {
  const url = urlOf(link)
  if (url === null) return []
  const ref = postingRef(url.href)
  if (ref !== null)
    return tie(
      "posting",
      Object.values(ref)
        .map((part) => part.toLowerCase())
        .join("/")
    )
  if (isOn(url, "linkedin.com")) {
    // `/jobs/view/123`, with the job's words before its number, or as its emails link it.
    const [jobs, view, named = ""] = partsOf(url).filter((p) => p !== "comm")
    const own =
      jobs === "jobs" && view === "view" ? named.split("-").at(-1) : null
    const id = own ?? url.searchParams.get("currentJobId") ?? ""
    return tie("posting", /^\d{6,}$/.test(id) ? `linkedin/${id}` : null)
  }
  if (isOn(url, "indeed.com")) {
    const id = url.searchParams.get("jk") ?? url.searchParams.get("vjk")
    return tie("posting", id === null ? null : `indeed/${id.toLowerCase()}`)
  }
  // Workday's page in one language or another.
  if (isOn(url, "myworkdayjobs.com"))
    url.pathname = url.pathname.replace(/^\/[a-z]{2}-[A-Z]{2}\//, "/")
  return tie("posting", plainly(url))
}

/** Sites many companies' emails come from: hiring systems, tests, boards, schedulers and free mail. */
const SHARED_SITES: ReadonlySet<string> = new Set(
  `adp.com applytojob.com ashbyhq.com avature.net bamboohr.com brassring.com
  breezy.hr cal.com calendly.com codesignal.com codility.com coderpad.io
  comeet.com comeet.co dayforcehcm.com docusign.net eightfold.ai gem.com
  goodtime.io greenhouse.io greenhouse-mail.io hackerrank.com
  hackerrankforwork.com hirevue.com icims.com jazz.co jazzhr.com jobvite.com
  karat.io lever.co myworkday.com myworkdayjobs.com oraclecloud.com paradox.ai
  paylocity.com personio.com personio.de pinpointhq.com recruitee.com
  rippling.com sapsf.com sapsf.eu smartrecruiters.com successfactors.com
  successfactors.eu taleo.net teamtailor.com teamtailor-mail.com testgorilla.com
  ukg.com ultipro.com workable.com workablemail.com workday.com zohorecruit.com
  zoom.us dice.com glassdoor.com indeed.com indeedemail.com joinhandshake.com
  linkedin.com monster.com otta.com wellfound.com welcometothejungle.com
  ziprecruiter.com fastmail.com google.com hey.com mac.com me.com msn.com pm.me
  proton.me protonmail.com zoho.com`
    .split(/\s+/)
    .filter((site) => site !== "")
)
/** Free mail, in whatever country its site ends. */
const FREE_MAIL: ReadonlySet<string> = new Set(
  "aol gmail googlemail gmx hotmail icloud live outlook yahoo ymail".split(" ")
)

/** What `co.uk` and its like start with: the name is the part before. */
const SECOND =
  /^(?:ac|co|com|edu|go|gob|gouv|gov|ltd|mil|ne|net|nhs|nom|or|org|plc|sch)$/

/** The site an address is on, without what comes before its name; null for one many companies write from, or no site. */
function siteOf(from: string): string | null {
  const host = from.trim().slice(from.trim().lastIndexOf("@") + 1)
  const parts = host.toLowerCase().split(".")
  const last = parts.at(-1) ?? ""
  if (
    !from.includes("@") ||
    parts.length < 2 ||
    !/^[a-z][a-z0-9-]+$/.test(last) ||
    !parts.every((part) => /^[a-z0-9-]+$/.test(part))
  )
    return null
  const isLong = SECOND.test(parts.at(-2) ?? "") && last.length === 2
  const own = parts.slice(isLong ? -3 : -2)
  const site = own.join(".")
  return SHARED_SITES.has(site) || FREE_MAIL.has(own[0] ?? "") ? null : site
}

/** Whether `file`, kept of an email, turns a job down or says it was seen (C1896). */
const isOfAnEnd = (file: MailEvent): boolean =>
  file.schema === "some-ui.job-outcome/1" &&
  (file.outcome === "rejected" || file.outcome === "viewed")

/** Whether `file` tells of an application of mine: not what ties it, nor a job suggested. */
const isOfMine = (file: MailEvent): boolean =>
  file.schema !== "some-ui.job-ties/1" &&
  file.schema !== "some-ui.job-suggestion/1"

/** The files of `mail` that let the email `id` have ties, or null when it may have none. */
function besideTies(
  id: string,
  mail: ReadonlyArray<MailEvent>
): ReadonlyArray<MailEvent> | null {
  const own = mail.filter((e) => messageIn(e)?.message === id)
  const mine = own.filter(isOfMine)
  return mine.length === 0 || own.some(isOfAnEnd) ? null : mine
}

/** What is wrong with putting `event` where `mail` is kept: ties go only beside another file of their email. */
export const aloneFindings = (
  event: MailEvent,
  mail: ReadonlyArray<MailEvent>
): ReadonlyArray<string> =>
  event.schema !== "some-ui.job-ties/1" ||
  besideTies(tiedMessage(event.id) ?? "", mail) !== null
    ? []
    : [
        "Ties go only beside another file of the same email, once that one is kept: put none.",
      ]

/** The company `file`'s email is from, as it or my application names it. */
function companyIn(
  file: MailEvent,
  mail: ReadonlyArray<MailEvent>
): string | null {
  if ("company" in file) return file.company
  if ("fingerprint" in file) return file.fingerprint.split("|")[0] ?? null
  if (file.schema !== "some-ui.job-booking/1") return null
  const asked = mail.find((e) => "id" in e && e.id === file.outcomeId)
  return asked === undefined || asked.schema === "some-ui.job-booking/1"
    ? null
    : companyIn(asked, mail)
}

/** What the mail check has to make ties from. */
export type TiesInput = {
  /** What MAIL-EVERY.md says, its switch among it. */
  readonly text: string
  readonly facts: ReadonlyArray<TieFacts>
  readonly mail: ReadonlyArray<MailEvent>
  /** The lists of settled messages, this run's too. */
  readonly lists: ReadonlyArray<Seen>
  /** SHA-256, in lower-case hex. */
  readonly hash: (value: string) => string
}

/** The ties to put for the emails noted in `facts`: none while the switch is off. */
export function tiesOf({
  text,
  facts,
  mail,
  lists,
  hash,
}: TiesInput): ReadonlyArray<{
  readonly name: string
  readonly file: JobTies
}> {
  if (!isTiesOn(text)) return []
  const code = (value: string): string => hash(value).slice(0, 16)
  const had = new Set(
    mail.flatMap((e) =>
      e.schema === "some-ui.job-ties/1" ? [tiedMessage(e.id)] : []
    )
  )
  // One left unread, or not understood, may turn a job down yet.
  const verdicts = verdictsOf(lists)
  const isSettled = (id: string): boolean => {
    const is = verdicts.get(id)
    return is === "asks" || is === "nothing-to-do"
  }
  return facts.flatMap((fact) => {
    const beside =
      had.has(fact.id) || !isSettled(fact.id) ? null : besideTies(fact.id, mail)
    const sent = beside?.flatMap((e) => ("sent" in e ? [e.sent] : [])).at(0)
    if (beside === null || sent === undefined) return []
    const first = (links: ReadonlyArray<string>): ReadonlyArray<string> =>
      links.slice(0, MAX_LINKS)
    const shared: ReadonlyArray<Tie> = [
      { is: "thread", value: fact.thread },
      ...first(fact.meeting).flatMap(meetingOf),
      ...first(fact.scheduling).flatMap(schedulingOf),
      ...first(fact.posting).flatMap(postingOf),
    ]
    const rank = (one: Tie): number => ORDER.indexOf(one.is)
    const ties = new Map(
      [...shared]
        .sort((a, b) => rank(a) - rank(b))
        .map(({ is, value }) => [`${is} ${value}`, { is, code: code(value) }])
    )
    const site = siteOf(fact.from)
    const id = `ties-${fact.id}`
    const file: JobTies = {
      schema: "some-ui.job-ties/1",
      id,
      on: pacificDay(new Date(sent)),
      sent,
      role: fact.role,
      cleaned: 1,
      sender:
        site === null
          ? null
          : {
              site: code(site),
              isLikeName: beside
                .flatMap((e) => companyIn(e, mail) ?? [])
                .some((name) =>
                  startsAlike(
                    nameForms(site.split(".")[0] ?? ""),
                    nameForms(name)
                  )
                ),
            },
      ties: [...ties.values()].slice(0, MAX_TIES),
    }
    const name = tiesFileName(id)
    return tiesFindings(file, name).length > 0 ? [] : [{ name, file }]
  })
}

/** The surest first, as `./graph` has them: past `MAX_TIES` the least sure go. */
const ORDER: ReadonlyArray<Tie["is"]> = ["meeting", "posting", "thread", "link"]

/** Whether MAIL-EVERY.md has the check keep codes: its line reads exactly so. */
export const isTiesOn = (text: string): boolean =>
  text.split("\n").includes("**Codes that tie emails: on.**")
