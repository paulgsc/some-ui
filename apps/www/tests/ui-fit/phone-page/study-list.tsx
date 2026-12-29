/**
 * The phone's study list (EDGES, #3981) as Practice's Study tab draws it, for
 * `../study-list-fit.spec.ts`: sessions of every status with long names and
 * two activities each, some with reflections to read here, and the list
 * with none. Each is mounted under a router of its own, since its rows are
 * route links; the reflections are kept in this page's store first.
 */
import type { JSX } from "react"
import { MemoryRouted } from "@/test-support/memory-routed"
import { sessionRecord } from "@/test-support/session-record"
import { getActivity } from "@some-ui/activity-catalog"
import { createRootRoute } from "@tanstack/react-router"

import { reflections } from "@/lib/session-reflection"
import type { SessionRecord, SessionStatus } from "@/lib/tenant"
import { PhoneStudyList } from "@/components/sessions/phone-study-list"

const STATUSES: ReadonlyArray<SessionStatus> = [
  "active",
  "paused",
  "scheduled",
  "draft",
  "completed",
]

const SESSIONS: ReadonlyArray<SessionRecord> = Array.from(
  { length: 10 },
  (_, i) =>
    sessionRecord({
      id: `study-${i}`,
      name:
        i % 3 === 0
          ? "An evening of reading the whole of the third chapter again, slowly"
          : `Morning drill ${i}`,
      status: STATUSES[i % STATUSES.length],
      updatedAt: new Date(
        Date.UTC(2026, 11, 20, 9) - i * 3_600_000
      ).toISOString(),
      activities: [
        { activityId: "leetype", config: getActivity("leetype").defaultConfig },
        { activityId: "topik", config: getActivity("topik").defaultConfig },
      ],
    })
)

/** Another phone's, finished: "Morning drill 4". */
const FROM_HOME: ReadonlySet<string> = new Set(["study-4"])

/** Whether this page kept them yet: once per page, never on a render. */
let kept = false

/** Kept once, when the page first draws a list that reads them. */
function keepReflections(): void {
  if (kept) return
  kept = true
  const at = "2026-12-20T09:00:00.000Z"
  reflections.keep({
    id: "fit-answers",
    sessionId: "study-0",
    createdAt: at,
    atMs: null,
    body: {
      kind: "answers",
      answers: {
        worthwhile: "somewhat",
        difficulty: "too-hard",
        enthusiasm: "drained",
      },
    },
  })
  reflections.keep({
    id: "fit-text",
    sessionId: "study-0",
    createdAt: at,
    atMs: 60_000,
    body: {
      kind: "text",
      text: "The particles in the second passage kept tripping me, and I read every sentence twice before it landed.",
    },
  })
  // Typed on another phone, on a session this one doesn't have.
  const held = [
    "The shop scene went well. I ordered without looking anything up, and she understood me the first time.",
    "Too fast tonight.",
  ].map((text, n) => ({
    id: `fit-elsewhere-${String(n)}`,
    sessionId: "another-phone",
    createdAt: `2026-12-1${String(8 - n)}T09:00:00.000Z`,
    atMs: null,
    body: { kind: "text", text },
  }))
  const nothing = (): void => undefined
  reflections.fromHome({
    answers: () => [],
    heldAnswers: () => (): boolean => false,
    held: () => held,
    subscribe: () => nothing,
    watch: () => nothing,
    sweep: () => true,
    mayHoldAnswers: () => false,
  })
}

const routed = (Screen: () => JSX.Element): (() => JSX.Element) => {
  const Routed = (): JSX.Element => (
    <MemoryRouted
      initialTree={() => createRootRoute({ component: Screen })}
      initialPath="/sessions"
    />
  )
  return Routed
}

export const STUDY_LIST_FIXTURES = {
  "study-list": routed(() => {
    keepReflections()
    return (
      <PhoneStudyList
        sessions={SESSIONS}
        fromHome={FROM_HOME}
        left={new Set()}
        missing={
          new Map([
            [
              "study-old",
              {
                id: "study-old",
                homeId: "study-old",
                createdAt: "2026-12-20T09:00:00.000Z",
                completedAt: "2026-12-20T09:10:00.000Z",
                updatedAt: "2026-12-20T09:10:00.000Z",
                pairing: "p1",
                scope: null,
                listed: true,
                letGo: false,
              },
            ],
          ])
        }
        past={false}
      />
    )
  }),
  "study-list-empty": routed(() => (
    <PhoneStudyList
      sessions={[]}
      fromHome={new Set()}
      left={new Set()}
      missing={new Map()}
      past={false}
    />
  )),
} satisfies Record<string, () => JSX.Element>

export type StudyListId = keyof typeof STUDY_LIST_FIXTURES
