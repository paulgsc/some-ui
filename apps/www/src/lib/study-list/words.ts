/**
 * Every word the phone's study list says of its own (EDGES, #3981): its
 * orders and filters, a session's status and its menu. In the person's terms, never the machinery's
 * (`./__tests__/words.test.ts`). "Let it go"'s words are
 * `lib/home-link/words`' `LET_GO`, and the collection's own are
 * `@some-ui/shared`'s `COLLECTION_WORDS`. A session's reflections, read here,
 * say themselves (`lib/session-reflection/read-here`).
 */
import type { SessionStatus } from "@/lib/tenant"

/** A session's status, as its badge says it, on the phone and the desktop. */
export const STATUS_LABEL: Readonly<Record<SessionStatus, string>> = {
  draft: "Draft",
  scheduled: "Scheduled",
  active: "In progress",
  paused: "Paused",
  completed: "Completed",
}

export const STUDY_LIST = {
  title: "Study",
  new: "New",
  /** Said in place of the list with no session on this phone. */
  empty: "No sessions yet.",
  orders: {
    recent: "Latest",
    oldest: "Oldest",
    name: "A to Z",
  },
  filters: {
    going: "In progress",
    drafts: "Drafts",
    finished: "Completed",
    written: "Written reflections",
  },
  /** The row's way to what is done less often: Duplicate, Let it go. */
  more: "More",
  moreFor: (name: string): string => `More for ${name}`,
  duplicate: "Duplicate",
  /**
   * Said while a copy is under way, named by its session: stopping the wait
   * doesn't stop the copy.
   */
  duplicating: (name: string): string =>
    `Making a copy of ${name}. If you stop waiting, it still shows in your list if it's made.`,
  /** The wait's way out. */
  stopWaiting: "Stop waiting",
  letGo: "Let it go",
  /** "Let it go" where sessions are not this phone's own record. */
  plain: {
    title: "Let this session go?",
    question: (name: string): string =>
      `"${name}" leaves this phone, and can't be brought back.`,
    confirm: "Let it go",
  },
} as const
