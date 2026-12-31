import { addDays, pacificDay } from "@some-ui/core-utils"

import { companyName, oneLine, textOf, type PagePosting } from "./boards"

/**
 * A posting read from a page that carries no structured data: a site that
 * republishes postings and names the job only in its title, "Title at Company"
 * (#4721). What its first lines say is told by their shape, and the rest is
 * the posting as the page shows it, its footer included.
 */

type Named = { title: string; company: string }

/** The job a page's `<title>` or `og:title` names, "Title at Company" or "Title @ Company". */
function namedIn(html: string): (Named & { said: string }) | null {
  const [head = ""] = html.split(/<\/head/i, 1)
  const og = head
    .split(/<meta\b/i)
    .slice(1)
    .map((tag) => tag.slice(0, 1000))
    .find((tag) => /property\s*=\s*["']og:title["']/i.test(tag))
  const [, content] = /content\s*=\s*"([^"]*)"/i.exec(og ?? "") ?? []
  const title = head.split(/<title\b[^>]{0,200}>/i)[1]?.split("<", 1)[0]
  for (const raw of [content, title]) {
    const said = oneLine(textOf((raw ?? "").slice(0, 300)))
    const [first = ""] = said.replace(/^\[[^\]]*\]\s*/, "").split(" | ")
    const [, role, company] = /^(.+)\s(?:at|@)\s(.+)$/i.exec(first) ?? []
    if (role && company) return { title: role, company, said }
  }
  return null
}

/** Lines a page puts beside a posting's place, which are none. */
const NOT_A_PLACE =
  /^(?:(?:full|part)[- ]?time|contract(?:or)?|temporary|permanent|internship|freelance|(?:entry|junior|mid|senior|lead|staff)(?:[- ]level)?|posted\b.*|apply\b.*|.*\bago)$|\$|\d{3}/i

const DAYS = { minute: 1, hour: 1, day: 1, week: 7, month: 31 } as const

/** The earliest day "Posted 2 weeks ago" can mean, or null when it says none. */
function postedSince(text: string, now: Date): string | null {
  const [, count, unit] =
    /\bposted\s+(\d+|an?)\s+(minute|hour|day|week|month)s?\s+ago\b/i.exec(
      text
    ) ?? []
  if (!count || !unit) return null
  const units = /^an?$/i.test(count) ? 1 : Number(count)
  // "1 week ago" is said until the second is up.
  const days = Object.entries(DAYS).find(([u]) => u === unit.toLowerCase())
  const most = ["minute", "hour"].includes(unit.toLowerCase())
    ? 1
    : (units + 1) * (days?.[1] ?? 31)
  return addDays(pacificDay(now), -most)
}

const ENDED =
  /\b(?:job|listing|posting|position|role)\b[^.\n]{0,40}\b(?:expired|been filled|closed|no longer (?:available|open))\b|\bno longer accepting\b/i

/** How many lines after a posting's title may say where it is, and since when. */
const HEAD_LINES = 12
/** How many may say that it has ended: past them the words are the posting's own. */
const NOTICE_LINES = 25

export type TextReading = {
  readonly posting: PagePosting
  readonly ended: boolean
}

/** The one posting a page is of, by its own words; null when its title names none. */
export function postingInText(
  html: string,
  url: string,
  now: Date
): TextReading | null {
  const named = namedIn(html)
  if (named === null) return null
  const [, ...body] = html.split(/<\/head[^>]{0,20}>/i)
  const lines = textOf(body.join(""))
    .replace(/ ?\[[^\]\s]{1,2000}\]/g, "")
    .split("\n")
    .map((l) => l.trimEnd())
  const title = oneLine(named.title).toLowerCase()
  const at = lines.findIndex((l) => oneLine(l).toLowerCase() === title)
  if (at === -1) return null
  const after = lines.slice(at + 1)
  const shown = after.map(oneLine).filter(Boolean)
  const head = shown.slice(0, HEAD_LINES)
  const until = head.findIndex((l) => /^posted\b/i.test(l))
  const facts = (until === -1 ? head : head.slice(0, until)).filter(
    (l) => l.length <= 60
  )
  const places = facts.filter(
    (l) =>
      l.toLowerCase() !== named.company.toLowerCase() && !NOT_A_PLACE.test(l)
  )
  return {
    ended: ENDED.test(shown.slice(0, NOTICE_LINES).join("\n")),
    posting: {
      source: "page",
      title: named.title,
      company: companyName(named.company),
      description: after
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim(),
      places,
      remote: /\bremote\b/i.test([named.said, ...facts].join("\n")),
      jobType:
        facts.find((l) => /^(?:full|part)[- ]?time$|^contract/i.test(l)) ??
        null,
      pay: null,
      postedAt: null,
      postedOn: null,
      postedSince: postedSince(head.join("\n"), now),
      applyUrl: url,
    },
  }
}
