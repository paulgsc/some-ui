/**
 * What Jobs' Today, a pick and the scout form say, in the person's terms: what
 * is on this phone, what brings the rest, what is ready, what I have done, how
 * a pick went and what a scout needs, never the machinery
 * behind it (`__tests__/words.test.ts` holds it to the list in
 * `lib/home-link/__tests__/machinery.ts`).
 */
import {
  assertNever,
  counted,
  formatDay,
  formatMonth,
  listed,
} from "@some-ui/core-utils"
import type {
  Board,
  NextStepKind,
  Track,
  WaitingOutcome,
} from "@some-ui/job-desk"
import { LAPSE_DAYS } from "@some-ui/job-desk"

import { BRIEF_WORDS } from "./brief-words"
import type { Application, Course, Owed } from "./course"
import { owedOf } from "./course"
import type {
  DebriefResult,
  FrictionChip,
  Outcome,
  PassReason,
  ShareKind,
} from "./model"
import type { NoticeKind, NoticeState } from "./notice"
import type { Pivot, Sort, Stand } from "./record-view"
import { STANDS } from "./record-view"
import type { NoticeView } from "./runtime"
import type { Standing } from "./standing"

/** The digest on show is from an earlier day than today's. */
export const notToday = (day: string): string =>
  `These are ${formatDay(day)}’s picks.`

/** The digest on show is older than one this phone holds. */
export const newerHeld = (day: string): string =>
  `These are ${formatDay(day)}’s picks. Newer ones are on this phone too.`

/**
 * What a pull on a Jobs screen checks again, for "Couldn’t check … just
 * now" (`./pull`); named after home's own name when the run falls short.
 */
export const PULL_CHECKS = "this morning’s picks"
/** The rest of what it checks: the steps written for each job, and the interview week. */
export const PULL_CHECKS_REST = "the rest of Jobs"

/** The file picker, where Drive is a way in (`lib/jobs/morning`). */
export const openFromDrive = "Open picks from Drive"

/** Each kind of file Jobs sends its run, as its card and the status page name it. */
export const FILE_NAMES = {
  decisions: "Today’s decisions",
  scouts: "My scouts",
} as const satisfies Record<ShareKind, string>

/** What I have done in Jobs today, once there is something: never what is left. */
export const doneToday = (count: number): string =>
  `Today: ${count === 1 ? "one thing" : `${count} things`} done.`

export const pickedForYou = "Picked for you"

/** How well a pick fits, in words, from its fit score (0 to 1). */
export const fitWord = (fit: number): string =>
  fit >= 0.75 ? "Strong fit" : fit >= 0.5 ? "Good fit" : "A stretch"

/** What is ready before their form opens. */
export const readyHeading = "Ready for their form"

/** The résumé, once I said I have its PDF. */
export const resumeInHand = (variant: string): string =>
  `Résumé PDF in hand: ${variant}`

/** The résumé, before I have its PDF: built from the pick. */
export const resumeToBuild = (variant: string): string =>
  `Résumé to build from the pick: ${variant}`

export const coverLetterDrafted = "Cover letter drafted"

export const answersDrafted = (count: number): string =>
  count === 1 ? "One answer drafted" : `${count} answers drafted`

export const detailsToPaste = (count: number): string =>
  count === 1 ? "One detail to paste" : `${count} details to paste`

export const openIt = "Open it"

/** Opens a pick on its reading: what they want and where I fit. */
export const readIt = "Read it"

export const sendIt = "Send it"

export const notForMe = "Not for me"

/** Browsing every pick, kept behind the one Today opens on. */
export const seeAll = (shown: boolean): string =>
  shown ? "Hide the other picks" : "See all of these picks"

/** The one disclosure of how the picks came to be. */
export const howPicked = "How these were picked"

/**
 * How many postings `day`'s run read, picked and left out. A digest does
 * not list the rest: ones already decided, scouts it answered apart, those
 * below the cut, and any past the list's cap.
 */
export const pickedFrom = (
  day: string,
  today: string,
  seen: number,
  picked: number,
  leftOut: number
): string => {
  const unlisted = seen - picked - leftOut
  const when = day === today ? "This morning" : `On ${formatDay(day)}`
  return `${when} the run read ${counted(seen, "posting")}: ${picked} picked, ${leftOut} left out${unlisted > 0 ? `, and ${unlisted} not listed` : ""}.`
}

/** What a pick left unfinished holds, and until when. */
export const holdsPlace = `A pick holds its place until you pass on it, or send it and say how it went, and the morning’s picking has heard so. One left untouched for ${LAPSE_DAYS} days lapses and frees its place. New picks fill only the places that are free.`

/** Earlier days' picks the morning's picking found had lapsed. */
export const lapsedEarlier = (count: number): string =>
  `${counted(count, "pick")} from earlier days lapsed, untouched for ${LAPSE_DAYS} days, so ${count === 1 ? "its place is" : "their places are"} free.`

/**
 * Picks I took here that the morning's picking lapsed anyway, since my
 * decision had not reached it yet.
 */
export const lapsedBeforeHeard = (count: number): string =>
  `${counted(count, "pick")} you took lapsed before the morning’s picking heard so; ${count === 1 ? "it holds its" : "they hold their"} place again once it does.`

/** Earlier days' lapsed picks, behind their own toggle. */
export const lapsedList = (shown: boolean, count: number): string =>
  `${shown ? "Hide" : "Show"} the picks that lapsed (${count})`

/** A pick that lapsed: since when, and that deciding it still counts. */
export const lapsedOn = (on: string): string =>
  `Lapsed on ${formatDay(on)}, untouched for ${LAPSE_DAYS} days, so it no longer holds a place. Taking or passing it now replaces that.`

const TRACK_ROLES: Readonly<Record<Track, string>> = {
  software: "software roles",
  adjacent: "software-adjacent roles",
}

/** How many of a track's places open picks hold. */
export const openOfTrack = (
  track: Track,
  open: number,
  places: number
): string => `${open} of ${places} ${TRACK_ROLES[track]}`

/** The places open picks hold, track by track. */
export const stillOpen = (parts: ReadonlyArray<string>): string =>
  `Still open on this phone: ${parts.join(" · ")}.`

/** The postings left out, behind their own toggle. */
export const leftOut = (shown: boolean, count: number): string =>
  `${shown ? "Hide" : "Show"} the postings left out (${count})`

export const trackHeading: Readonly<Record<Track, string>> = {
  software: "Software engineering",
  adjacent: "Software-adjacent",
}

/** Where a pick stands, in a word or two. */
export function pickState(progress: Standing): string {
  switch (progress.kind) {
    case "passed": {
      return "Passed"
    }
    case "archived": {
      return "Let go"
    }
    case "lapsed": {
      return "Lapsed"
    }
    case "done": {
      return progress.result === "submitted" ? "Applied" : "Done"
    }
    case "open": {
      return progress.step === 0 ? "New" : "In progress"
    }
    default: {
      return assertNever(progress)
    }
  }
}

/** The list on show breaks some of the rules its picks are chosen by. */
export const breaksRules = (count: number, first: string): string =>
  `This list breaks ${count === 1 ? "one" : count} of the rules its picks are chosen by (first: ${first}). Its picks still open.`

/** Earlier days' picks still open when these were chosen. */
export const heldOver = (count: number, full: boolean): string =>
  `${counted(count, "pick")} from earlier days ${count === 1 ? "was" : "were"} still open${full ? ", so no new ones came" : ""}.`

/** A posting left out that I would have picked. */
export const wouldHavePicked = "I’d have picked this"

export const saidWouldHavePicked =
  "You’d have picked this. Tomorrow’s picks take it into account."

export const whyItFits = "Why it fits"

export const keepWhy = "Keep it"

/** A pick's steps, as its step bar names them. */
export const steps = ["Read", "Decide", "Résumé", "Apply", "Ending"] as const

export const whatTheyWant = "What they want"

export const whereIFit = "Where I fit"

export const dontClaim = "Don’t claim"

/** Leaves the reading for the decision; it records nothing. */
export const onToDecide = "On to deciding"

/** Why I passed, from the run's list. */
export const passLabels: Readonly<Record<PassReason, string>> = {
  role: "Role",
  "customer-facing": "Customer-facing",
  seniority: "Seniority",
  pay: "Pay",
  location: "Location",
  company: "Company",
  closed: "Posting closed",
  other: "Other",
}

export const passedIt =
  "Not for you. That goes out with today’s decisions, with any reason you gave."

export const sendAfterAll = "Send it after all"

/** A pick let go with its digest before picks lapsed. */
export const archivedIt =
  "Let go with its digest, unread. Sending it or passing on it now replaces that."

/** What the two choices do, before either is made. */
export const decideHint =
  "Sending it moves on to the résumé. Not for me tells tomorrow’s picking, so it sends fewer like it. A reason helps but isn’t needed."

/** Opens the reasons behind "Not for me". */
export const sayWhyNot = "Not for me, and say why"

export const whyNot = "Why not?"

export const inAFewWords = "In a few words"

export const sayWhyAloud = "Or say why, up to a minute"

/** Passes on a pick with the reasons given. */
export const notForMeWithWhy = "Not for me, with this"

/** How applying ended, one tap each. */
export const endingLabels: Readonly<Record<DebriefResult, string>> = {
  submitted: "Sent",
  "gave-up": "Stopped partway",
  closed: "Couldn’t: posting closed",
}

export const howDidItEnd = "How did it end?"

/** Opens what else I can say about applying; none of it is needed. */
export const addHowItWent = "Add how it went"

export const howItWentHint =
  "All of this is optional, and goes with the ending you tap above."

export const howLong = "How long it took, in minutes"

/** The minutes typed don't fit; `most` is the longest, in minutes. */
export const minutesRange = (most: number): string =>
  `Whole minutes, up to ${most / 60} hours, or leave it empty.`

export const frictionHeading = "Friction"

export const frictionScale = "1 smooth · 5 nearly gave up"

export const whatGotInTheWay = "What got in the way"

/** What got in the way, from the run's list. */
export const frictionLabels: Readonly<Record<FrictionChip, string>> = {
  "account-wall": "Account wall",
  "company-ats": "Sent to company ATS",
  "retyped-resume": "Re-typed my résumé",
  assessment: "Assessment",
  "cover-letter": "Cover letter",
  "long-questionnaire": "Long questionnaire",
  "form-broke": "Form broke",
}

export const whatHappened = "What happened"

export const sayItAloud = "Or say it, up to a minute"

/** Under the scout form's voice notes: where they go. */
export const voiceGoesHome = "Each goes home with what you add it to."

/** Under a pick's: one not added leaves the form too (`abandonedVoice`). */
export const pickVoiceGoesHome = `${voiceGoesHome} One you don't add goes home on its own, and leaves this form, once the pick has lapsed or closed and you haven't used the form for ${String(LAPSE_DAYS)} days.`

export const endedAs = (result: DebriefResult): string =>
  `Ended: ${endingLabels[result]}. Add replies and interviews under Record as they come.`

/** What has happened to an application since it was sent, one tap each. */
export const outcomeLabels: Readonly<Record<Outcome, string>> = {
  viewed: "Viewed",
  reply: "Reply",
  screen: "Screen",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
  "no-reply-30d": "No reply in 30 days",
}

/** An outcome as its card lists it: "Rejected Oct 30". */
export const outcomeOn = (event: Outcome, on: string): string =>
  `${outcomeLabels[event]} ${formatDay(on)}`

/** The outcomes a card lists, each tappable to take back. */
export const recordedOutcomes = "What I recorded"

/** Asked before taking back an outcome, named as `outcomeOn` says it. */
export const takeBackAsk = (outcome: string): string =>
  `Take back “${outcome}”?`

export const takeBackWhy =
  "Do this if it was a mistake or no longer holds. It stays in the record and no longer counts."

export const takeBack = "Take it back"

/** Where an application read from a confirmation email was sent. */
export const boardLabels: Readonly<Record<Board, string>> = {
  indeed: "Indeed",
  linkedin: "LinkedIn",
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  workday: "Workday",
  other: "a careers page",
}

/**
 * The line under an application's title: its company and day, and for one
 * read from a confirmation email, where it was sent ("Acme · Dec 7 · sent
 * through Indeed, recorded from its email").
 */
export function applicationLine(a: Application): string {
  const where =
    a.via === "mail"
      ? ` · sent through ${boardLabels[a.board]}, recorded from its email`
      : ""
  return `${a.company} · ${a.day}${where}`
}

/** A reply that is a board's message notice (C2235): the board, as its badge says it. */
export const boardNoticeBadge = (board: Board): string => boardLabels[board]

/** What a board's message notice means, beside its badge. */
export const boardNoticeSays = (board: Board): string =>
  `A message on ${boardLabels[board]}. Open it there: what it says isn’t known here.`

/** Why a reply that waits names only a company: it matched no job here. */
export const inboxWaitsWhy =
  "It named no job I could match. The email is still in your inbox."

/**
 * One reply that waits: "Acme asked for an interview, Dec 7". Its step's one
 * kind when a deck says it; before then, what the reply was read as, which
 * names no kind it can't tell (JOBMAIL-ACT).
 */
export const inboxWaitSays = (
  company: string,
  event: WaitingOutcome,
  on: string,
  kind: NextStepKind | null
): string =>
  `${company} ${kind === null ? inboxWaitAsks[event] : BRIEF_WORDS.step[kind].asked}, ${formatDay(on)}`

const inboxWaitAsks: Readonly<Record<WaitingOutcome, string>> = {
  reply: "wrote back",
  screen: "asked for a next step",
  interview: "asked for an interview",
  offer: "made an offer",
}

/**
 * That this phone lacks some of the record home holds (`home.recordLacks`),
 * and, on one that has never had it all, that what I say here waits.
 */
export function recordLacking(lacks: number, hadAll: boolean): string | null {
  if (lacks === 0) return null
  const missing =
    "Part of your Jobs record on home can’t be read yet, so what you see here is incomplete."
  return hadAll
    ? missing
    : `${missing} What you decide here is kept, but doesn’t reach the morning run until it can be read.`
}

/** Says I did my part on what an application waits on me for (`answered`). */
export const didMyPart = "I’ve done my part"

export const didMyPartAsk = (company: string): string =>
  `Done your part for ${company}?`

export const didMyPartWhy = "It leaves Waits on you. It stays in the record."

/** Today's first section while any application waits on me (JOBMAIL-FIRST). */
export const waitsOnYouHeading = "Waits on you"

/** "1 job", "2 replies", "1 job and 1 reply": what waits, named truly. */
function waitingOnes(jobs: number, replies: number): string {
  return listed([
    ...(jobs > 0 ? [counted(jobs, "job")] : []),
    ...(replies > 0 ? [counted(replies, "reply", "replies")] : []),
  ])
}

const waits = (n: number): string => (n === 1 ? "waits" : "wait")

export const waitsOnYouFirst = (jobs: number, replies: number): string =>
  `${waitingOnes(jobs, replies)} ${waits(jobs + replies)} on you. Answer ${jobs + replies === 1 ? "it" : "them"} before picking new jobs.`

/** Said over Today when something waits on me that wasn't when it opened (C1961). */
export const waitsOnYouNow = (jobs: number, replies: number): string =>
  `${waitingOnes(jobs, replies)} now ${waits(jobs + replies)} on you.`

export const showWaiting = (n: number): string =>
  n === 1 ? "Show it" : "Show them"

/** Opens, or closes, today's picks behind what waits on me. */
export const onToNewPicks = (open: boolean): string =>
  open ? "Hide new picks" : "Go on to new picks"

/** The badge on an application's card under Record: where it stands. */
export function courseBadge(course: Course): string {
  switch (course.kind) {
    case "applying": {
      return "In progress"
    }
    case "unsent": {
      return course.result === "gave-up"
        ? endingLabels["gave-up"]
        : "Posting closed"
    }
    case "waiting": {
      return course.reached ? outcomeLabels[course.reached] : "Waiting"
    }
    case "ended": {
      return outcomeLabels[course.by]
    }
    default: {
      return assertNever(course)
    }
  }
}

/** What an ask waits on its owner for, before a deck says its kind. */
const waitsOnYouSays: Readonly<Record<Owed["event"], string>> = {
  reply: "They wrote back, and the next step is yours.",
  screen: "A next step waits on you.",
  interview: "An interview waits on you.",
  offer: "An offer waits on your answer.",
}

/**
 * One ask of an application that waits on me, by its step's one kind when a
 * deck says it (`kind`), and the day it came, which tells two apart.
 */
export function askSays(
  event: Owed["event"],
  on: string,
  kind: NextStepKind | null = null
): string {
  const waits =
    kind === null
      ? waitsOnYouSays[event]
      : `${BRIEF_WORDS.step[kind].name} waits on you.`
  return `${formatDay(on)}: ${waits}`
}

/**
 * The line on an application's card: when it was sent, and what it waits on
 * when none of its asks waits on me (those say so themselves, `askSays`).
 */
export function courseSays(course: Course): string | null {
  if (
    course.kind !== "applying" &&
    course.kind !== "unsent" &&
    owedOf(course).length > 0
  ) {
    return `Sent ${formatDay(course.since)}.`
  }
  switch (course.kind) {
    case "applying": {
      return null
    }
    case "unsent": {
      return "Never sent, so nothing to wait for."
    }
    case "waiting": {
      // A stage past `viewed` that still waits on you is said above.
      return `Sent ${formatDay(course.since)}. Waiting to hear.`
    }
    case "ended": {
      return "Nothing more to wait for."
    }
    default: {
      return assertNever(course)
    }
  }
}

/** Opens, or closes, what an ended application can still record. */
export const heardSince = (open: boolean): string =>
  open ? "Leave it as it is" : "Heard something since?"

/** How an application stands, as Record's filter, chart and table name it. */
export const standLabels: Readonly<Record<Stand, string>> = {
  waiting: "Waiting",
  heard: "Heard back",
  offer: "Offer",
  rejected: "Rejected",
  silent: "No reply",
  applying: "In progress",
  unsent: "Not sent",
}

/**
 * The switch between what is still ahead and the whole record, rejections
 * included (C1896). It says no count: a rejection is never announced.
 */
export const outlookSwitch = (every: boolean): string =>
  every ? "Show only what’s ahead" : "Show every outcome"

/** The filter chip that shows every application. */
export const allStands = "All"

export const standFilter = "Show"

export const sortHeading = "Sort"

export const sortLabels: Readonly<Record<Sort, string>> = {
  newest: "Newest",
  oldest: "Oldest",
  waiting: "Waiting longest",
  company: "Company",
}

export const pivotHeading = "How they stand"

export const pivotLabels: Readonly<Record<Pivot, string>> = {
  week: "By week",
  month: "By month",
  company: "By company",
}

/** A pivot group's name: a week by its Monday, a month, a company, or the rest. */
export function pivotKey(pivot: Pivot, key: string | null): string {
  if (key === null) {
    return pivot === "company"
      ? "Other companies"
      : pivot === "week"
        ? "Earlier weeks"
        : "Earlier months"
  }
  switch (pivot) {
    case "week": {
      return `Week of ${formatDay(key)}`
    }
    case "month": {
      return formatMonth(key)
    }
    case "company": {
      return key
    }
    default: {
      return assertNever(pivot)
    }
  }
}

/** What one bar of the chart holds, said when it is tapped. */
export const pivotSays = (
  group: string,
  counts: Readonly<Record<Stand, number>>
): string =>
  `${group}: ${STANDS.filter((s) => counts[s] > 0)
    .map((s) => `${standLabels[s]} ${counts[s]}`)
    .join(" · ")}`

/** The outcomes a card still offers. */
export const whatHappenedSince = "What happened since"

export const showAs = (table: boolean): string =>
  table ? "Show as chart" : "Show as table"

export const findApplication = "Find a company or role"

export const noneMatch = "No application matches."

/** Record's list with nothing open in it, before any search. */
export const nothingAhead = "Nothing is open right now."

/** Under a scout's link whose host the morning run can't open (`linkReach`). */
export const cantOpenLink =
  "The run can’t open this link: paste the posting itself"

/** The posting text's label: needed for a link the run can't open. */
export const postingTextLabel = (needed: boolean): string =>
  needed ? "Posting text" : "Posting text, optional"

/** The posting text's placeholder. */
export const postingTextHint =
  "Paste the posting itself, its description word for word"

/**
 * When a posting went up, as a pick or a scout says it: undated when its page
 * shows no posted date, which a scout's pick may be (SC3, owner, 2026-10-31).
 */
export const postedWords = (postedOn: string | null): string =>
  postedOn === null ? "Undated" : `Posted ${formatDay(postedOn)}`

/** The scout form's place and posted date, as its page shows them. */
export const SCOUT_FIELD_WORDS = {
  location: "Location, optional",
  locationHint: "Remote, or the city the posting names",
  posted: "Posted, optional",
  notShown: "Not shown on the page",
} as const

/** Each kind of notice's words: its switch, and what it stands for. */
type NoticeKindWords = {
  readonly label: string
  readonly off: string
  readonly onFiled: string
  readonly onWaiting: string
  /** On, and home doesn't tell of this yet: asked again each time. */
  readonly notOffered: string
}

const ON_WAITING =
  "On. Home starts telling this phone the next time Jobs reaches it on the home Wi‑Fi."

/** The notices' controls (`./notice`, Settings' Jobs row), one per kind. */
export const NOTICE_WORDS: Readonly<Record<NoticeKind, NoticeKindWords>> = {
  run: {
    label: "Tell me when the morning run is in",
    off: "Home sends this phone a notification when the morning run has picked, picked nothing or couldn’t finish. Google carries it, so it says only that.",
    onFiled: "On. Home tells this phone when the morning run is in.",
    onWaiting: ON_WAITING,
    notOffered:
      "On. Home doesn’t tell of the morning run yet. This phone asks again each time Jobs reaches it on the home Wi‑Fi.",
  },
  reply: {
    label: "Tell me when a reply waits on me",
    off: "Home sends this phone a notification when a reply in my job mail waits on my answer. Google carries it, so it says only that a reply waits.",
    onFiled: "On. Home tells this phone when a reply waits on me.",
    onWaiting: ON_WAITING,
    notOffered:
      "On. Home doesn’t tell of replies yet. This phone asks again each time Jobs reaches it on the home Wi‑Fi.",
  },
}

/** What a control says while it asks, or after an ask came to nothing. */
export const NOTICE_ASKED = {
  asking: "Asking Android…",
  notAllowed:
    "Android won’t let Jobs show notifications. Turn them on in the app’s settings, then try again.",
  failed: "That didn’t work. Try again.",
} as const

/**
 * What the control of `kind` says under it, from what the record and the
 * ask hold.
 */
export function noticeSaid(
  kind: NoticeKind,
  notice: NoticeState,
  view: Pick<NoticeView, "asking" | "why">
): string {
  if (view.asking === kind) return NOTICE_ASKED.asking
  if (view.why?.kinds.includes(kind) === true) {
    return view.why.reason === "not-allowed"
      ? NOTICE_ASKED.notAllowed
      : NOTICE_ASKED.failed
  }
  const words = NOTICE_WORDS[kind]
  const { wanted, filed, unoffered } = notice.kinds[kind]
  if (!wanted) return words.off
  if (notice.token !== null && filed === notice.token) return words.onFiled
  return unoffered ? words.notOffered : words.onWaiting
}
