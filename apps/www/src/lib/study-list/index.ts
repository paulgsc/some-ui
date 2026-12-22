/**
 * The phone's study list as a collection (EDGES, #3981): Practice's Study
 * tab, each study session declared once for `@some-ui/shared`'s
 * `Collection`. It orders by when a session last moved or by name, filters
 * by where it stands (in progress, a draft, completed) and by whether it has
 * reflections to read here (C2776), and each session keeps its edges:
 *
 * - **open**: its page, the composer for a draft and the player otherwise
 *   (`StudyPage`, which the host's link opens);
 * - **preview**: its reflections, read here in a sheet (the host's:
 *   `lib/session-reflection/read-here`, LA16);
 * - **acts**: Duplicate and "Let it go", one session at a time, from the
 *   row's menu (the host's, each session its own control, as each row was).
 * - **up / across**: none yet. An activity in a session has no page of its
 *   own to open, and its reflections are read here rather than on a page
 *   (the strip above the list opens all of them).
 *
 * **No many-ready act** (C2661). "Let it go" is a discard site
 * (`docs/discard-sites.md`): on a paired phone home keeps the session first,
 * but on one that is not paired it deletes for good, so it is never run on a
 * selection. A session's status change is not one of `MANY_DOES` either.
 * With none, the list offers no Select.
 *
 * Its words are `./words`'.
 */
import { findActivity, summarizeConfig } from "@some-ui/activity-catalog"
import type { CollectionKind } from "@some-ui/shared"
import { declareKind } from "@some-ui/shared"

import type { SessionRecord, SessionStatus } from "@/lib/tenant"

import { STUDY_LIST } from "./words"

/** The page a session opens: the composer for a draft, the player otherwise. */
export type StudyPage = `edit:${string}` | `play:${string}`

/** Where `page` goes, for the host's link. */
export type StudyTarget = {
  readonly to: "edit" | "play"
  readonly id: string
}

export const studyPage = (session: SessionRecord): StudyPage =>
  session.status === "draft" ? `edit:${session.id}` : `play:${session.id}`

export function targetOf(page: StudyPage): StudyTarget {
  const at = page.indexOf(":")
  return {
    to: page.startsWith("edit:") ? "edit" : "play",
    id: page.slice(at + 1),
  }
}

/** What the list calls in progress: started, and not finished. */
export const IN_PROGRESS: ReadonlyArray<SessionStatus> = [
  "active",
  "paused",
  "scheduled",
]

/**
 * One tag per activity config (summarizeConfig), so two drafts of one
 * activity are told apart. A retired activity has nothing left to summarize.
 * The key is the position: the same activity can repeat within a session.
 */
export function activityTags(
  session: SessionRecord
): ReadonlyArray<{ key: string; name: string; summary: string }> {
  return session.activities.flatMap((sessionActivity, index) => {
    const activity = findActivity(sessionActivity.activityId)
    if (!activity) return []
    return [
      {
        key: `${sessionActivity.activityId}-${index}`,
        name: activity.name,
        summary: summarizeConfig(activity, sessionActivity.config),
      },
    ]
  })
}

/** How a session's status badge looks: in progress loudest. */
export function badgeVariantFor(
  status: SessionStatus
): "default" | "secondary" | "outline" {
  if (status === "active") return "default"
  if (status === "paused" || status === "scheduled") return "secondary"
  return "outline"
}

export type StudyKind = CollectionKind<
  SessionRecord,
  StudyPage,
  "recent" | "oldest" | "name",
  "going" | "drafts" | "finished" | "reflected",
  never
>

const WORDS = STUDY_LIST

/** The study list, where `reflected` names each session with reflections to read here. */
export const studySessions = (reflected: ReadonlySet<string>): StudyKind =>
  declareKind<SessionRecord>()({
    id: (session) => session.id,
    name: (session) => session.name,
    orders: {
      recent: {
        label: WORDS.orders.recent,
        by: (session) => session.updatedAt,
        desc: true,
      },
      oldest: {
        label: WORDS.orders.oldest,
        by: (session) => session.updatedAt,
        desc: false,
      },
      name: {
        label: WORDS.orders.name,
        by: (session) => session.name.toLocaleLowerCase(),
        desc: false,
      },
    },
    order: "recent",
    filters: {
      going: {
        label: WORDS.filters.going,
        keeps: (session) => IN_PROGRESS.includes(session.status),
      },
      drafts: {
        label: WORDS.filters.drafts,
        keeps: (session) => session.status === "draft",
      },
      finished: {
        label: WORDS.filters.finished,
        keeps: (session) => session.status === "completed",
      },
      reflected: {
        label: WORDS.filters.reflected,
        keeps: (session) => reflected.has(session.id),
      },
    },
    edges: { open: studyPage },
    acts: {},
  })
