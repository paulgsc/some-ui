/**
 * Where each kind kept for good leads from My data (EDGES, #3981, #4159;
 * C2776): the page the app reads its records on, as an `OpenEdge`, or a
 * `NoEdge` saying why there is none yet. One table over `RECORD_KINDS`, so
 * a new kind without a way doesn't compile.
 *
 * A kind home gives this phone no reader for yet (`later` in
 * `lib/home-link/kinds.ts`, #4050) opens the page that shows this phone's
 * own, where there is one, and its line says so. With none, no list of this
 * phone's alone is made here: a screen shows home's record (CLAUDE.md, "Home
 * is the store"), so its line says it can't be opened yet.
 *
 * KW1 (promise):
 * - Claim: no line here or in `./lane-ways` says a page opens only what is on
 *   this phone, where the app reads home's records of that kind back, or
 *   that it opens every one, where the phone keeps a bounded copy of them.
 * - Family: every page a kind opens × how `lib/home-link/kinds` says that kind
 *   is read back (a copy, an exchange, a screen, later, never).
 * - Tolerance: the check knows the words "on this phone", and "any", "all"
 *   and "every". A line saying it otherwise is review's.
 * - Proof: "KW1" in `__tests__/lane-ways.test.ts`.
 *
 * Pure; `components/settings/device-kept-link.tsx` opens each page, and every word
 * is `./words`'.
 */
import type { NoEdge, OpenEdge } from "@some-ui/shared"

import type { RecordKind } from "./record"
import { KEPT_WAY_WORDS as WORDS } from "./words"

/** The pages a kind kept for good opens. */
export type KeptPage =
  | "sessions"
  | "reflections"
  | "ideas"
  | "wordSets"
  | "jobs"
  | "self"
  | "rustCards"
  | "rustWeek"
  | "sittings"
  | "interviewWeek"
  | "episodeNotes"
  | "recordings"

export type KeptWay =
  | (OpenEdge<KeptPage> & {
      /** What of the kind opens there: no page shows all home counts. */
      readonly line: string
    })
  | NoEdge<string>

const opens = (page: KeptPage, line: string): KeptWay => ({
  kind: "open",
  page,
  line,
})
const none = (why: string): KeptWay => ({ kind: "none", why })

export const KEPT_WAYS: Readonly<Record<RecordKind, KeptWay>> = {
  sessions: opens("sessions", WORDS.sessions),
  reflections: opens("reflections", WORDS.reflections),
  ideas: opens("ideas", WORDS.ideas),
  // No phone sends one of these, and home serves no read of them.
  practice: none(WORDS.homeCant),
  korean: opens("wordSets", WORDS.korean),
  jobs: opens("jobs", WORDS.jobs),
  self: opens("self", WORDS.self),
  leetype: none(WORDS.noPage),
  "rust-rounds": opens("rustCards", WORDS.rounds),
  "rust-weeks": opens("rustWeek", WORDS.week),
  "rust-round-log": none(WORDS.noPage),
  "scene-asks": none(WORDS.homeCant),
  "studio-log": opens("sittings", WORDS.sittings),
}
