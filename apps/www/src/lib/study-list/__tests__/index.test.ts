/**
 * @vitest-environment node
 *
 * The phone's study list as a collection (EDGES, #3981): its orders and
 * filters, each session's page, and no act that runs on many (C2661: "Let it go" can discard, so it stays one at a time).
 */
import { sessionRecord } from "@/test-support/session-record"
import { openingView, shownOf } from "@some-ui/shared"
import { describe, expect, it } from "vitest"

import { studyPage, studySessions, targetOf } from "@/lib/study-list"

const DRAFT = sessionRecord({
  id: "draft",
  name: "Hangul warm-up",
  updatedAt: "2026-12-03T00:00:00.000Z",
})
const GOING = sessionRecord({
  id: "going",
  name: "evening reading",
  status: "paused",
  updatedAt: "2026-12-10T00:00:00.000Z",
})
const DONE = sessionRecord({
  id: "done",
  name: "Bites",
  status: "completed",
  updatedAt: "2026-12-01T00:00:00.000Z",
})
const ALL = [DRAFT, GOING, DONE]

/** The list with reflections on one session. */
const STUDY_SESSIONS = studySessions(new Set(["done"]))

const ids = (order: "recent" | "oldest" | "name"): ReadonlyArray<string> =>
  shownOf(STUDY_SESSIONS, ALL, { order, filter: null }, new Set()).rows.map(
    (row) => row.id
  )

describe("the study list as a collection", () => {
  it("opens on the latest first, and orders by oldest or by name", () => {
    expect(openingView(STUDY_SESSIONS)).toEqual({
      order: "recent",
      filter: null,
    })
    expect(ids("recent")).toEqual(["going", "draft", "done"])
    expect(ids("oldest")).toEqual(["done", "draft", "going"])
    expect(ids("name")).toEqual(["done", "going", "draft"])
  })

  it("filters by where a session stands", () => {
    const shown = shownOf(
      STUDY_SESSIONS,
      ALL,
      { order: "recent", filter: "going" },
      new Set()
    )
    expect(shown.rows.map((row) => row.id)).toEqual(["going"])
    expect(shown.count("drafts")).toBe(1)
    expect(shown.count("finished")).toBe(1)
  })

  it("filters to the sessions with reflections to read here", () => {
    const shown = shownOf(
      STUDY_SESSIONS,
      ALL,
      { order: "recent", filter: "reflected" },
      new Set()
    )
    expect(shown.rows.map((row) => row.id)).toEqual(["done"])
  })

  it("runs nothing on many, so no session can be selected", () => {
    expect(Object.keys(STUDY_SESSIONS.acts)).toEqual([])
    expect(STUDY_SESSIONS.deletes).toBeUndefined()
    const shown = shownOf(
      STUDY_SESSIONS,
      ALL,
      openingView(STUDY_SESSIONS),
      new Set(["going"])
    )
    expect(shown.rows.every((row) => !row.selectable)).toBe(true)
  })

  it("opens a draft in the composer and any other session in the player", () => {
    expect(studyPage(DRAFT)).toBe("edit:draft")
    expect(studyPage(DONE)).toBe("play:done")
    expect(STUDY_SESSIONS.edges.open?.(GOING)).toBe("play:going")
    expect(targetOf("edit:a:b")).toEqual({ to: "edit", id: "a:b" })
    expect(targetOf("play:done")).toEqual({ to: "play", id: "done" })
  })
})
