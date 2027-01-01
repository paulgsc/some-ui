/**
 * What a note said from the phone's menu is about (#4724): the wing, the
 * screen, and the thing its path names, as home is told it (the
 * recording's `ref`, `jobs:brief:<id>`) and as Takes says it. Pure.
 *
 * Every page the phone can show has a subject. The
 * table is total over the route tree's ids under the phone's own gate and the
 * pages it shares with the web, so a route added to either does not compile
 * until it says what a note on it is about. That the shared list is every
 * page the phone shows from outside the gate is
 * `__tests__/subjects.test.ts`'s, over the real tree.
 *
 * What is open without a path of its own, a screen says (`useSpeakAbout`,
 * SAB1); what a page's search picks (Clock's Timesheet) is not told.
 */
import type { FileRoutesById } from "@/routeTree.gen"

import { FRONT_DESK_WORDS } from "@/lib/front-desk"
import type { WingId } from "@/lib/wings"
import { WINGS } from "@/lib/wings"

/** Where a note can be said: the phone's wings, where one is chosen, and the front desk. */
type SpokenWing =
  | Extract<WingId, "practice" | "self" | "studio" | "jobs" | "cast" | "clock">
  | "start"
  | "settings"

/** A subject as home is told it, its wing first. `$name` stands for the address's own. */
type SubjectRef = SpokenWing | `${SpokenWing}:${string}`

type Subject = {
  readonly ref: SubjectRef
  /** What it is, after its wing's name; null for the wing itself. */
  readonly says: string | null
}

/** The phone's own pages, and those it shares with the web. */
export type PhoneScreen = Extract<
  keyof FileRoutesById,
  | `/_dashboard/_apk/${string}`
  | `/_dashboard/practice/${string}`
  | `/_dashboard/sessions/${string}`
  | `/_dashboard/settings/${string}`
>

export const SUBJECTS: Readonly<Record<PhoneScreen, Subject>> = {
  "/_dashboard/_apk/foyer": { ref: "start", says: null },
  "/_dashboard/_apk/practice/": { ref: "practice", says: null },
  "/_dashboard/_apk/quickfire": {
    ref: "practice:quickfire",
    says: "Quickfire",
  },
  "/_dashboard/_apk/rust-rounds": {
    ref: "practice:rust-rounds",
    says: "Rust Rounds",
  },
  "/_dashboard/_apk/aph": { ref: "self", says: null },
  "/_dashboard/_apk/aph/": { ref: "self", says: null },
  "/_dashboard/_apk/aph/history": { ref: "self:history", says: "History" },
  "/_dashboard/_apk/aph/settings": { ref: "self:settings", says: "settings" },
  "/_dashboard/_apk/aph/trend": { ref: "self:trend", says: "Trend" },
  "/_dashboard/_apk/journal": { ref: "studio", says: null },
  "/_dashboard/_apk/journal/": { ref: "studio", says: null },
  "/_dashboard/_apk/journal/cards/$key": {
    ref: "studio:cards:$key",
    says: "a cards essay",
  },
  "/_dashboard/_apk/journal/clips/": { ref: "studio:clips", says: "Clips" },
  "/_dashboard/_apk/journal/clips/$clip": {
    ref: "studio:clips:$clip",
    says: "a clip",
  },
  "/_dashboard/_apk/journal/episodes/": {
    ref: "studio:episodes",
    says: "Episodes",
  },
  "/_dashboard/_apk/journal/episodes/making": {
    ref: "studio:episodes-making",
    says: "how episodes are made",
  },
  "/_dashboard/_apk/journal/episodes/$feed/$key": {
    ref: "studio:episodes:$feed:$key",
    says: "an episode",
  },
  "/_dashboard/_apk/journal/feedback": {
    ref: "studio:feedback",
    says: "Feedback",
  },
  "/_dashboard/_apk/journal/feeds/": {
    ref: "studio:feeds",
    says: "the series",
  },
  "/_dashboard/_apk/journal/feeds/$feed": {
    ref: "studio:feeds:$feed",
    says: "a series",
  },
  "/_dashboard/_apk/journal/idea": {
    ref: "studio:new-idea",
    says: "a new idea",
  },
  "/_dashboard/_apk/journal/ideas": { ref: "studio:ideas", says: "Ideas" },
  "/_dashboard/_apk/journal/intuitions": {
    ref: "studio:intuitions",
    says: "Intuitions",
  },
  "/_dashboard/_apk/journal/previews": {
    ref: "studio:previews",
    says: "Previews",
  },
  "/_dashboard/_apk/journal/renders/": {
    ref: "studio:renders",
    says: "Renders",
  },
  "/_dashboard/_apk/journal/renders/$feed/$key": {
    ref: "studio:renders:$feed:$key",
    says: "a render",
  },
  "/_dashboard/_apk/journal/spoken/": { ref: "studio:spoken", says: "Spoken" },
  "/_dashboard/_apk/journal/spoken/paste": {
    ref: "studio:spoken-paste",
    says: "pasting a spoken card",
  },
  "/_dashboard/_apk/journal/spoken/$card/": {
    ref: "studio:spoken:$card",
    says: "a spoken card",
  },
  "/_dashboard/_apk/journal/spoken/$card/$part": {
    ref: "studio:spoken:$card:$part",
    says: "a part of a spoken card",
  },
  "/_dashboard/_apk/journal/takes/": { ref: "studio:takes", says: "Takes" },
  "/_dashboard/_apk/journal/takes/$kind": {
    ref: "studio:takes:$kind",
    says: "Takes",
  },
  "/_dashboard/_apk/journal/takes/attention": {
    ref: "studio:takes-attention",
    says: "takes that need attention",
  },
  "/_dashboard/_apk/journal/takes/conveyor": {
    ref: "studio:takes-conveyor",
    says: "sorting takes",
  },
  "/_dashboard/_apk/journal/templates/": {
    ref: "studio:templates",
    says: "Templates",
  },
  "/_dashboard/_apk/journal/templates/$template": {
    ref: "studio:templates:$template",
    says: "a template",
  },
  "/_dashboard/_apk/journal/templates/release-promo": {
    ref: "studio:templates:release-promo",
    says: "a template",
  },
  "/_dashboard/_apk/journal/video-notes": {
    ref: "studio:video-notes",
    says: "notes on a video",
  },
  "/_dashboard/_apk/game-week": { ref: "studio:game-week", says: "Game day" },
  "/_dashboard/_apk/jobs": { ref: "jobs", says: null },
  "/_dashboard/_apk/jobs/": { ref: "jobs", says: null },
  // One company's requests, by the ask it is opened from: never its name.
  "/_dashboard/_apk/jobs/company/$askId": {
    ref: "jobs:company:$askId",
    says: "one company's requests",
  },
  "/_dashboard/_apk/jobs/brief/$outcomeId": {
    ref: "jobs:brief:$outcomeId",
    says: "a request",
  },
  "/_dashboard/_apk/jobs/pick/$day/$pickId": {
    ref: "jobs:pick:$day:$pickId",
    says: "a pick",
  },
  "/_dashboard/_apk/jobs/record": { ref: "jobs:record", says: "the record" },
  "/_dashboard/_apk/jobs/scout": {
    ref: "jobs:scout",
    says: "a find of my own",
  },
  "/_dashboard/_apk/jobs/interview": {
    ref: "jobs:interview",
    says: "Interview",
  },
  "/_dashboard/_apk/jobs/interview/": {
    ref: "jobs:interview",
    says: "Interview",
  },
  "/_dashboard/_apk/jobs/interview/how": {
    ref: "jobs:interview-how",
    says: "how Interview works",
  },
  "/_dashboard/_apk/jobs/interview/past": {
    ref: "jobs:interview-past",
    says: "past weeks",
  },
  "/_dashboard/_apk/jobs/interview/questions": {
    ref: "jobs:interview-questions",
    says: "the questions",
  },
  "/_dashboard/_apk/jobs/interview/q/$question/": {
    ref: "jobs:interview-question:$question",
    says: "an interview question",
  },
  "/_dashboard/_apk/jobs/interview/q/$question/aloud": {
    ref: "jobs:interview-question:$question:aloud",
    says: "an interview question",
  },
  "/_dashboard/_apk/jobs/interview/q/$question/say": {
    ref: "jobs:interview-question:$question:say",
    says: "an interview question",
  },
  "/_dashboard/_apk/jobs/interview/q/$question/study": {
    ref: "jobs:interview-question:$question:study",
    says: "an interview question",
  },
  "/_dashboard/_apk/jobs/interview/reads/": {
    ref: "jobs:interview-reads",
    says: "cards to read aloud",
  },
  "/_dashboard/_apk/jobs/interview/reads/$card": {
    ref: "jobs:interview-reads:$card",
    says: "a card to read aloud",
  },
  "/_dashboard/_apk/cast/": { ref: "cast", says: null },
  "/_dashboard/_apk/cast/look": { ref: "cast:look", says: "a look" },
  "/_dashboard/_apk/clock/": { ref: "clock", says: null },
  "/_dashboard/_apk/clock-week/": { ref: "clock:week", says: "Week" },
  "/_dashboard/_apk/clock-facts/": { ref: "clock:facts", says: "Facts" },
  "/_dashboard/_apk/clock-over-time/": {
    ref: "clock:over-time",
    says: "Over time",
  },
  "/_dashboard/_apk/clock-modes/": { ref: "clock:modes", says: "modes" },
  "/_dashboard/_apk/settings/home": { ref: "settings:home", says: "Home" },
  "/_dashboard/_apk/settings/phone": {
    ref: "settings:phone",
    says: "This phone",
  },
  "/_dashboard/_apk/settings/permissions": {
    ref: "settings:permissions",
    says: "Permissions",
  },
  "/_dashboard/_apk/settings/status": {
    ref: "settings:status",
    says: "how it's running",
  },
  "/_dashboard/_apk/settings/data/": { ref: "settings:data", says: "My data" },
  "/_dashboard/_apk/settings/data/$kind": {
    ref: "settings:data:$kind",
    says: "My data",
  },
  "/_dashboard/_apk/settings/data/calls": {
    ref: "settings:data-calls",
    says: "My data",
  },
  "/_dashboard/_apk/settings/data/deleted": {
    ref: "settings:data-deleted",
    says: "My data",
  },
  "/_dashboard/_apk/settings/data/phone": {
    ref: "settings:data-phone",
    says: "what fills this phone",
  },
  "/_dashboard/_apk/settings/data/word-sets": {
    ref: "settings:data-word-sets",
    says: "My data",
  },
  "/_dashboard/practice/settings": {
    ref: "practice:settings",
    says: "settings",
  },
  "/_dashboard/sessions/": { ref: "practice:sessions", says: "Study" },
  "/_dashboard/sessions/new": {
    ref: "practice:new-session",
    says: "a new session",
  },
  "/_dashboard/sessions/$sessionId": {
    ref: "practice:session:$sessionId",
    says: "a session",
  },
  "/_dashboard/settings/": { ref: "settings", says: null },
  "/_dashboard/settings/account": { ref: "settings:account", says: "Account" },
  "/_dashboard/settings/appearance": {
    ref: "settings:appearance",
    says: "Appearance",
  },
}

/** A route's path as a link names it: its id less its layouts and gates. */
const pathOf = (id: string): string =>
  id.replace(/\/_[^/]+/g, "").replace(/(?<=.)\/$/, "")

const BY_PATH: ReadonlyMap<string, Subject> = new Map(
  Object.entries(SUBJECTS).map(([id, subject]) => [pathOf(id), subject])
)

/** As home takes a `ref`: letters, digits, `.`, `_` and `-`, and never empty. */
const part = (text: string): string => text.replace(/[^\w.-]+/g, "-") || "-"

/** Home's longest `ref` (paulgsc/server `voice_repo::MAX_REF_CHARS`). */
const REF_LONGEST = 200

/**
 * What a note said on route `id` is about: its screen's subject, what its
 * address names, then `item`, what is open on it. Null off the phone's pages.
 */
export function subjectAt(
  id: string,
  params: Readonly<Record<string, string | undefined>>,
  item: string | null = null
): string | null {
  const subject = BY_PATH.get(pathOf(id))
  if (subject === undefined) return null
  const at = subject.ref
    .split(":")
    .map((each) =>
      each.startsWith("$") ? part(params[each.slice(1)] ?? "") : each
    )
  const open = item === null ? [] : item.split(":").map(part)
  return [...at, ...open].join(":").slice(0, REF_LONGEST).replace(/:$/, "")
}

/**
 * The wings whose words stay at home unless the note is about the app
 * (C3205). A note begun on another and talked on over one of these was said
 * over it too, so it goes by the stricter: its `ref` starts with that wing,
 * and then says what it is about.
 */
const STAYS_HOME: ReadonlySet<string | undefined> = new Set([
  "self",
  "clock",
  "start",
  "settings",
])
export const staysHome = (ref: string): boolean =>
  STAYS_HOME.has(ref.split(":")[0])
const OVER = /^(?:self|clock|start|settings):over:/

/** `ref` for a note talked on over a screen about `page`, one of those. */
export const talkedOver = (ref: string, page: string): string =>
  staysHome(ref)
    ? ref
    : `${page.split(":")[0] ?? page}:over:${ref}`
        .slice(0, REF_LONGEST)
        .replace(/:$/, "")

/** What a note is about, wherever else it was talked on. */
const aboutOf = (ref: string): string => ref.replace(OVER, "")

/** Whether `said` is `shape` with its `$name`s filled in, and how many parts it took. */
function fits(shape: string, said: ReadonlyArray<string>): number | null {
  const parts = shape.split(":")
  const ok =
    parts.length <= said.length &&
    parts.every((each, at) => each.startsWith("$") || each === said[at])
  return ok ? parts.length : null
}

const WING_NAMES: Readonly<Record<string, string | undefined>> = {
  ...Object.fromEntries(WINGS.map(({ id, name }) => [id, name])),
  start: "the start page",
  settings: FRONT_DESK_WORDS.title,
}

/** The screen a `ref` is about: the subject that takes the most of it. */
function screenOf(ref: string): Subject | null {
  const said = ref.split(":")
  let best: { readonly subject: Subject; readonly took: number } | null = null
  for (const subject of Object.values(SUBJECTS)) {
    const took = fits(subject.ref, said)
    if (took !== null && took > (best?.took ?? 0)) best = { subject, took }
  }
  return best?.subject ?? null
}

/**
 * Whether a note about `ref` was said on the page about `page`: about it, or
 * about something open on it, and not about a page of its own.
 */
export const isOnPage = (said: string, page: string): boolean => {
  const ref = aboutOf(said)
  return (
    ref === page ||
    (ref.startsWith(`${page}:`) && screenOf(ref) === screenOf(page))
  )
}

/** Why there is no studying today, said from the reminder on Practice's Home. */
export const NOT_TODAY = "practice:not-today"

/**
 * What a subject is in the person's words, for Takes ("Jobs, a request");
 * null for a `ref` that is none, as an old soundbite's is (`direct`).
 */
export function subjectSaid(told: string): string | null {
  const ref = aboutOf(told)
  const wing = WING_NAMES[ref.split(":")[0] ?? ""]
  if (wing === undefined) return null
  const says = ref === NOT_TODAY ? "not today" : (screenOf(ref)?.says ?? null)
  return says === null ? wing : `${wing}, ${says}`
}
