import { mentionsWord } from "@some-ui/core-utils"

import { messageOf } from "./ask-id"
import {
  type Digest,
  type Kit,
  type Pick,
  RESUME_VARIANTS,
  SOFTWARE_VARIANTS,
  type SUGGESTION_ENDS,
} from "./digest"
import { fingerprint, role as roleOf } from "./fingerprint"
import {
  EXCLUDED_TITLE,
  FORBIDDEN_TERMS,
  MAX_ANSWER_WORDS,
  MAX_COVER_LETTER_WORDS,
  MAX_REPLY_WORDS,
  MAX_OPEN_PICKS,
  MAX_POSTING_AGE_DAYS,
  PATCH_PRS_PER_RUN,
  PICKS_PER_DAY,
  QUEUE_FROM,
  SCOUT_AGREE_FIT,
  TRACKS,
} from "./policy"
import { freeSlots, hasLapsed, lapsesOn } from "./queue"

/** One way a well-formed digest breaks the routine's rules, by path. */
export type Finding = { path: string; message: string }

const DAY_MS = 24 * 60 * 60 * 1000

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)
}

/**
 * A phone number, written the ways a US one is. A bare run of ten digits is
 * not one: a posting's id in a link is as long.
 */
const PHONE =
  /(?<!\d)(?:\+?1[\s.-]?)?(?:\(\d{3}\)[\s.-]?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?!\d)/

/** A street address: a house number, a name, and a street word. */
const STREET =
  /\b\d{1,6}\s+(?:[A-Z][\w'-]*\s+){1,3}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Way|Dr|Drive|Ln|Lane|Ct|Court|Pl|Place|Ter|Terrace)\b/

/** A detail I type myself, as a form labels the row for it. */
const TYPED_BY_ME =
  /^(?:(?:mobile|cell|home|work|contact|preferred|primary)\s+)?(?:(?:tele)?phone(?:\s+(?:number|no|#))?|number)$|^(?:mobile|cell)$|^(?:(?:street|mailing|home|postal|current|residential)\s+)?address\s*(?:line\s*)?\d?$/

/**
 * Whether a kit row's label asks for a phone number or address. A form
 * dresses a label ("What’s your phone number?", "Phone ✱", "Address
 * (optional)"), so that is taken off before the label is matched whole: a
 * question that only mentions one ("Built mobile apps?") is not a row for it.
 */
function typedByMe(label: string): boolean {
  const bare = label
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[\s*✱:?.]+$/u, "")
    .replace(/^\s*(?:what(?: is|['’]s) )?(?:your\s+)?/u, "")
    .trim()
  return TYPED_BY_ME.test(bare)
}

/** `text` claiming a term the evidence or the pick rules out, if it does. */
function claimFinding(
  path: string,
  text: string,
  dontClaim: ReadonlyArray<string>
): Finding | null {
  const term = [...FORBIDDEN_TERMS, ...dontClaim].find((t) =>
    mentionsWord(text, t)
  )
  if (!term) return null
  const why = FORBIDDEN_TERMS.includes(term)
    ? "the evidence doesn't support"
    : "dontClaim rules out"
  return { path, message: `claims "${term}", which ${why}` }
}

function wordCount(draft: string): number {
  return draft.split(/\s+/).filter(Boolean).length
}

/** One draft: within its cap, claiming nothing ruled out, with no contact detail. */
function textFindings(
  path: string,
  draft: string,
  cap: number,
  dontClaim: ReadonlyArray<string>
): ReadonlyArray<Finding> {
  const words = wordCount(draft)
  return [
    words > cap
      ? { path, message: `${words} words; the most is ${cap}` }
      : null,
    claimFinding(path, draft, dontClaim),
    contactFinding(path, draft),
  ].filter((found) => found !== null)
}

/** What a run drafts for a form: a pick's kit, or an earlier pick's redraft. */
type Drafts = {
  coverLetter: string | null
  questions: Kit["questions"]
  compensation?: Kit["compensation"]
}

/**
 * Drafts within their caps, each question once, every required one answered,
 * and nothing I never let a run write: a term the evidence doesn't support,
 * one the pick says not to claim, or a phone number or street address
 * (ROUTINE.md §7). `at` is the drafts' own path.
 */
function draftFindings(
  drafts: Drafts,
  dontClaim: ReadonlyArray<string>,
  at: string
): Array<Finding> {
  const found: Array<Finding> = []
  const texts: Array<[path: string, draft: string, cap: number]> = []
  if (drafts.coverLetter !== null)
    texts.push(["coverLetter", drafts.coverLetter, MAX_COVER_LETTER_WORDS])
  const asked = new Set<string>()
  drafts.questions.forEach((question, i) => {
    if (asked.has(question.label))
      found.push({
        path: `${at}.questions.${i}.label`,
        message: `"${question.label}" is asked twice`,
      })
    asked.add(question.label)
    if (question.draft !== null)
      texts.push([`questions.${i}.draft`, question.draft, MAX_ANSWER_WORDS])
    else if (question.required)
      found.push({
        path: `${at}.questions.${i}.draft`,
        message: "a required question has no draft",
      })
  })
  if (drafts.compensation)
    texts.push(["compensation.why", drafts.compensation.why, MAX_ANSWER_WORDS])

  for (const [path, draft, cap] of texts)
    found.push(...textFindings(`${at}.${path}`, draft, cap, dontClaim))
  if (drafts.compensation) {
    const contact = contactFinding(
      `${at}.compensation.ask`,
      drafts.compensation.ask
    )
    if (contact) found.push(contact)
  }
  return found
}

function contactFinding(path: string, text: string): Finding | null {
  return PHONE.test(text) || STREET.test(text)
    ? { path, message: "a phone number or street address is mine to type" }
    : null
}

/** A pick's kit: its drafts, and no row for a detail I type myself. */
function kitFindings(pick: Pick, at: string): ReadonlyArray<Finding> {
  const { kit } = pick
  const found = draftFindings(kit, pick.dontClaim, `${at}.kit`)
  for (const [kind, rows] of Object.entries({
    fields: kit.fields,
    answers: kit.answers,
  })) {
    rows.forEach((row, i) => {
      if (typedByMe(row.label))
        found.push({
          path: `${at}.kit.${kind}.${i}.label`,
          message: `"${row.label}" is mine to type`,
        })
      const contact = contactFinding(`${at}.kit.${kind}.${i}`, row.value)
      if (contact) found.push(contact)
    })
  }
  return found
}

/**
 * Each redraft rewrites a pick still open in the queue, from an earlier
 * digest, at most once, held to the same rules as a kit's drafts. The
 * pick's own `dontClaim` is in its digest, which the run reads (§2).
 */
function redraftFindings(digest: Digest): ReadonlyArray<Finding> {
  const found: Array<Finding> = []
  const open = new Set(
    (digest.queue?.open ?? [])
      .filter((held) => !held.closed)
      .map((held) => `${held.day}/${held.pickId}`)
  )
  const seen = new Set<string>()
  digest.redrafts.forEach((redraft, i) => {
    const at = `redrafts.${i}`
    const key = `${redraft.day}/${redraft.pickId}`
    if (!open.has(key))
      found.push({
        path: at,
        message: `${key} is not an open pick in this digest's queue`,
      })
    if (seen.has(key))
      found.push({ path: at, message: `${key} is redrafted twice` })
    seen.add(key)
    found.push(...draftFindings(redraft, [], at))
  })
  return found
}

type Answer = Digest["scouts"][number]

/** The `rule` of a suggested job that was closed, and of one I had (ROUTINE.md §8). */
const CLOSED_RULE = "no longer open"
const HAD_RULE = "already yours"
/** What a poor one's rule never is: each says something else became of it. */
const NOT_POOR: ReadonlySet<string> = new Set([
  CLOSED_RULE,
  HAD_RULE,
  "already decided",
])

/** What each end of a suggested job is as a scout's answer (ROUTINE.md §3). */
const END_AS: Readonly<
  Record<
    (typeof SUGGESTION_ENDS)[number],
    {
      readonly verdict: Answer["verdict"]
      /** Whether it names the page it was read on. */
      readonly isRead: boolean
      readonly says: (answer: Answer) => boolean
    }
  >
> = {
  picked: { verdict: "agree", isRead: true, says: (a) => a.pickId !== null },
  waits: { verdict: "agree", isRead: true, says: (a) => a.pickId === null },
  poor: {
    verdict: "disagree",
    isRead: true,
    says: (a) =>
      a.review !== null || (a.rule !== null && !NOT_POOR.has(a.rule)),
  },
  unread: { verdict: "not-found", isRead: false, says: () => true },
  closed: {
    verdict: "disagree",
    isRead: false,
    says: (a) => a.rule === CLOSED_RULE,
  },
  had: { verdict: "disagree", isRead: false, says: (a) => a.rule === HAD_RULE },
}

/** What is wrong with the answer to a suggested job, or with one that says it is none. */
function suggestedFindings(answer: Answer, at: string): Array<Finding> {
  const isSuggested = messageOf(answer.scoutId) !== null
  if (answer.suggested === null) {
    return isSuggested
      ? [{ path: `${at}.suggested`, message: "a suggested job says its end" }]
      : []
  }
  if (!isSuggested) {
    return [
      { path: `${at}.suggested`, message: "only a suggested job has an end" },
    ]
  }
  const { end, read } = answer.suggested
  const as = END_AS[end]
  return [
    ...(answer.verdict === as.verdict && as.says(answer)
      ? []
      : [
          {
            path: `${at}.suggested.end`,
            message: `${end} doesn't go with its verdict, pick or rule`,
          },
        ]),
    ...((read !== null) === as.isRead
      ? []
      : [
          {
            path: `${at}.suggested.read`,
            message: as.isRead
              ? `${end} names the page it was read on`
              : `${end} names no page`,
          },
        ]),
  ]
}

/**
 * What a pasted message may have put in an answer to it: a link, an email, a
 * postbox, or a number long enough to be a phone's or an account's, however
 * it is written.
 */
const ECHOED =
  /https?:|www\.|\S@\S|\bp\.?\s*o\.?\s*box\b|\+?\d(?:[ \t().-]*\d){8,}/i

/** A year or a day, which an answer may list: no part of a phone number. */
const YEAR_OR_DAY = /\b(?:19|20)\d{2}(?:-\d{2}){0,2}\b/g

const echoFindings = (path: string, text: string): ReadonlyArray<Finding> =>
  ECHOED.test(text.replace(YEAR_OR_DAY, "day"))
    ? [
        {
          path,
          message:
            "a link, an email or a run of nine digits or more is mine to add",
        },
      ]
    : []

/**
 * Each drafted answer to a message I pasted: one a request, a draft or what
 * it lacks, short, and held to a kit's rules on claims and contact details.
 */
function replyFindings(digest: Digest): ReadonlyArray<Finding> {
  const seen = new Set<string>()
  return (digest.replies ?? []).flatMap((reply, i): ReadonlyArray<Finding> => {
    const at = `replies.${i}`
    const isAgain = seen.has(reply.outcomeId)
    seen.add(reply.outcomeId)
    const again = { path: at, message: `${reply.outcomeId} is answered twice` }
    const empty = {
      path: at,
      message: "with no draft it says what it lacks",
    }
    return [
      ...(isAgain ? [again] : []),
      ...(reply.draft === null
        ? reply.lacks.length === 0
          ? [empty]
          : []
        : [
            ...textFindings(`${at}.draft`, reply.draft, MAX_REPLY_WORDS, []),
            ...echoFindings(`${at}.draft`, reply.draft),
          ]),
      ...reply.lacks.flatMap((line, n) =>
        [contactFinding(`${at}.lacks.${n}`, line)]
          .filter((found) => found !== null)
          .concat(echoFindings(`${at}.lacks.${n}`, line))
      ),
    ]
  })
}

/**
 * What the schema cannot say about a digest: the policy's limits, the
 * queue's room, one fingerprint per posting, an undated pick only from a
 * scout, no fit that claims what the evidence or the same pick rules out,
 * each kit's drafts (`kitFindings`), each redraft (`redraftFindings`) and each
 * answer to a message (`replyFindings`). An
 * empty list is what a run uploads.
 */
export function digestFindings(digest: Digest): ReadonlyArray<Finding> {
  const found: Array<Finding> = []
  const ids = new Set<string>()
  const prints = new Map<string, string>()
  const roles = new Map<string, string>()
  const fromScouts = new Set(digest.scouts.map((s) => s.pickId))
  const fromSuggestions = new Set(
    digest.scouts.flatMap((s) => (s.suggested === null ? [] : [s.pickId]))
  )

  for (const track of TRACKS) {
    const count = digest.picks.filter((p) => p.track === track).length
    if (count > PICKS_PER_DAY[track]) {
      found.push({
        path: "picks",
        message: `${count} ${track} picks; the most is ${PICKS_PER_DAY[track]}`,
      })
    }
  }

  for (const list of ["took", "standing"] as const) {
    const notes = (digest.spoken?.[list] ?? []).map(({ note }) => note)
    notes.forEach((note, i) => {
      if (notes.indexOf(note) < i)
        found.push({
          path: `spoken.${list}.${i}.note`,
          message: `${note} is listed twice`,
        })
    })
  }

  if (digest.queue === null && digest.day >= QUEUE_FROM) {
    found.push({
      path: "queue",
      message: `a digest from ${QUEUE_FROM} on records its queue (ROUTINE.md §2)`,
    })
  }
  if (digest.queue !== null) {
    const { open, lapsed } = digest.queue
    const free = freeSlots(open)
    const queued = new Set<string>()
    open.forEach((held, i) => {
      const key = `${held.day}/${held.pickId}`
      if (held.day >= digest.day) {
        found.push({
          path: `queue.open.${i}.day`,
          message: `an open pick comes from a digest before ${digest.day}`,
        })
      }
      if (queued.has(key)) {
        found.push({
          path: `queue.open.${i}`,
          message: `${key} is listed twice`,
        })
      }
      queued.add(key)
    })
    lapsed.forEach((gone, i) => {
      const key = `${gone.day}/${gone.pickId}`
      if (!hasLapsed(gone.day, digest.day)) {
        found.push({
          path: `queue.lapsed.${i}.day`,
          message: `${key} lapses only on ${lapsesOn(gone.day)}`,
        })
      }
      if (queued.has(key)) {
        found.push({
          path: `queue.lapsed.${i}`,
          message: `${key} is listed twice`,
        })
      }
      queued.add(key)
    })
    for (const track of TRACKS) {
      const count = digest.picks.filter((p) => p.track === track).length
      if (count > free[track]) {
        found.push({
          path: "picks",
          message: `${count} ${track} picks, but ${MAX_OPEN_PICKS[track] - free[track]} of ${MAX_OPEN_PICKS[track]} slots are still open; room for ${free[track]}`,
        })
      }
    }
  }

  // Each résumé PR the digest links, and the composition it changes.
  const prs = new Map<number, string>()
  digest.picks.forEach(({ resume }, i) => {
    if (resume.kind !== "patch" || resume.pr === null) return
    const changes = prs.get(resume.pr)
    if (changes !== undefined && changes !== resume.variant) {
      found.push({
        path: `picks.${i}.resume.pr`,
        message: `PR #${resume.pr} changes ${changes}, not ${resume.variant}`,
      })
    }
    prs.set(resume.pr, changes ?? resume.variant)
  })
  if (prs.size > PATCH_PRS_PER_RUN) {
    found.push({
      path: "picks",
      message: `links ${prs.size} résumé PRs; the most is ${PATCH_PRS_PER_RUN}`,
    })
  }

  const listed = digest.picks.length + digest.setAside.length
  if (digest.seen < listed) {
    found.push({
      path: "seen",
      message: `${digest.seen} is fewer than the ${listed} postings picked or set aside`,
    })
  }

  digest.picks.forEach((pick, i) => {
    const at = `picks.${i}`
    const { resume } = pick
    if (fromSuggestions.has(pick.id) && pick.kit.coverLetter === null) {
      found.push({
        path: `${at}.kit.coverLetter`,
        message: "a suggested job's pick has a cover letter",
      })
    }
    if (resume.kind === "build" && resume.ref !== digest.evidence.someUi) {
      found.push({
        path: `${at}.resume.ref`,
        message: `builds at ${resume.ref}, but the fits were checked at ${digest.evidence.someUi}`,
      })
    }
    if (
      resume.kind === "patch" &&
      pick.family !== null &&
      resume.variant !== pick.family
    ) {
      found.push({
        path: `${at}.resume.variant`,
        message: `a ${pick.family} pick's patch is the ${pick.family} composition`,
      })
    }
    if (
      resume.kind === "patch" &&
      resume.pr !== null &&
      !RESUME_VARIANTS.some((v) => v === resume.variant)
    ) {
      found.push({
        path: `${at}.resume.pr`,
        message: `a run's PR changes an existing composition, not a new ${resume.variant}`,
      })
    }
    const [sends, field] =
      resume.kind === "build"
        ? [resume.variant, "variant"]
        : [resume.fallback, "fallback"]
    const fitsTrack =
      pick.family === null
        ? SOFTWARE_VARIANTS.some((v) => v === sends)
        : sends === pick.family
    if (!fitsTrack) {
      found.push({
        path: `${at}.resume.${field}`,
        message:
          pick.family === null
            ? `a software pick sends one of ${SOFTWARE_VARIANTS.join(", ")}`
            : `a ${pick.family} pick sends the ${pick.family} composition`,
      })
    }
    if (ids.has(pick.id)) {
      found.push({ path: `${at}.id`, message: `${pick.id} is used twice` })
    }
    ids.add(pick.id)

    const expected = fingerprint(pick.posting)
    if (pick.fingerprint !== expected) {
      found.push({
        path: `${at}.fingerprint`,
        message: `should be "${expected}"`,
      })
    }
    const twin = prints.get(pick.fingerprint)
    if (twin) {
      found.push({
        path: `${at}.fingerprint`,
        message: `same posting as ${twin}`,
      })
    }
    prints.set(pick.fingerprint, at)

    const role = roleOf(pick.posting)
    const sameRole = roles.get(role)
    if (sameRole && !twin) {
      found.push({
        path: `${at}.fingerprint`,
        message: `same role as ${sameRole}, in another place`,
      })
    }
    roles.set(role, at)
    if (EXCLUDED_TITLE.test(pick.posting.title)) {
      found.push({
        path: `${at}.posting.title`,
        message: "customer-facing or phone roles are never picked",
      })
    }
    const posted = pick.posting.postedOn
    // Only a scout's page can show no posted date (SC3, owner, 2026-10-31):
    // every source the run searches dates its postings (ROUTINE.md §3).
    if (posted === null && !fromScouts.has(pick.id)) {
      found.push({
        path: `${at}.posting.postedOn`,
        message: "only a scout's pick may be undated",
      })
    }
    const age = posted ? daysBetween(posted, digest.day) : 0
    // A suggested job's age counts from its email, so its posting may be older.
    const isStale = age > MAX_POSTING_AGE_DAYS && !fromSuggestions.has(pick.id)
    if (isStale || age < 0) {
      found.push({
        path: `${at}.posting.postedOn`,
        message:
          age < 0
            ? `after the digest's day, ${digest.day}`
            : `older than ${MAX_POSTING_AGE_DAYS} days on ${digest.day}`,
      })
    }
    found.push(...kitFindings(pick, at))
    pick.fits.forEach((fit, j) => {
      const claim = claimFinding(
        `${at}.fits.${j}`,
        `${fit.title} ${fit.detail}`,
        pick.dontClaim
      )
      if (claim) found.push(claim)
    })
  })

  digest.setAside.forEach((aside, i) => {
    const at = `setAside.${i}`
    const twin = prints.get(aside.fingerprint)
    if (twin) {
      found.push({
        path: `${at}.fingerprint`,
        message: twin.startsWith("picks.")
          ? `also picked as ${twin}`
          : `same posting as ${twin}`,
      })
    }
    const role = roleOf(aside)
    if (!aside.fingerprint.startsWith(`${role}|`)) {
      found.push({
        path: `${at}.fingerprint`,
        message: `should start "${role}|", from its company and title`,
      })
    }
    const sameRole = roles.get(role)
    if (sameRole && !twin) {
      found.push({
        path: `${at}.fingerprint`,
        message: `same role as ${sameRole}, in another place`,
      })
    }
    prints.set(aside.fingerprint, at)
    roles.set(role, at)
  })

  const answered = new Set<string>()
  digest.scouts.forEach((scout, i) => {
    const at = `scouts.${i}`
    if (answered.has(scout.scoutId)) {
      found.push({ path: `${at}.scoutId`, message: "answered twice" })
    }
    answered.add(scout.scoutId)
    found.push(...suggestedFindings(scout, at))
    const unscored =
      scout.verdict === "not-found"
        ? "a scout the run couldn't find"
        : scout.pickId !== null
          ? "a scout that became a pick"
          : scout.rule !== null
            ? "a scout a set-aside rule decided"
            : null
    if (
      scout.rule !== null &&
      (scout.verdict !== "disagree" || scout.pickId !== null)
    ) {
      found.push({
        path: `${at}.rule`,
        message: "a scout a set-aside rule decided is a disagree and no pick",
      })
    }
    if (unscored !== null && scout.review !== null) {
      found.push({ path: `${at}.review`, message: `${unscored} has no review` })
    }
    if (unscored === null && scout.review === null) {
      found.push({
        path: `${at}.review`,
        message: "a scout the run scored and didn't pick carries its review",
      })
    }
    // `sends` can't be held to the scout's track: its entry here carries none.
    if (unscored === null && scout.review !== null) {
      const agrees = scout.review.scores.fit >= SCOUT_AGREE_FIT
      if (agrees !== (scout.verdict === "agree")) {
        found.push({
          path: `${at}.verdict`,
          message: `fit ${scout.review.scores.fit} is ${agrees ? "an agree" : "a disagree"}; the cutoff is ${SCOUT_AGREE_FIT}`,
        })
      }
    }
    if (scout.pickId === null) return
    if (scout.verdict !== "agree") {
      found.push({
        path: `scouts.${i}.pickId`,
        message: `a scout the run did not agree with became no pick`,
      })
    } else if (!ids.has(scout.pickId)) {
      found.push({
        path: `scouts.${i}.pickId`,
        message: `no pick ${scout.pickId}`,
      })
    }
  })

  found.push(...redraftFindings(digest), ...replyFindings(digest))
  return found
}
