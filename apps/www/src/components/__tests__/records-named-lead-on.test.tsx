/**
 * @vitest-environment jsdom
 *
 * Records other screens name lead to their own page (EDGES, #3981, #4159's
 * sweep): a note on an episode to that episode at its moment, a call under
 * My data to its page in Studio, and a session in Let go to the session,
 * where it still exists.
 */
import type { JSX } from "react"
import { MemoryRouted } from "@/test-support/memory-routed"
import { fakeQueryResult, withQueryClient } from "@/test-support/query-client"
import { sessionRecord } from "@/test-support/session-record"
import { createRootRoute } from "@tanstack/react-router"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { Note } from "@/lib/episode-feedback"
import { CATEGORIES } from "@/lib/episode-feedback/model"
import { phoneCallDeleting } from "@/lib/my-data"
import { reflections } from "@/lib/session-reflection"
import type * as TenantModule from "@/lib/tenant"
import { HandOff } from "@/components/reflection/hand-off"
import { EpisodeRow } from "@/components/settings/device-my-data-calls"
import { FeedbackList } from "@/components/studio/episode-feedback"

vi.mock("@/lib/build-profile", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasAudience: (audience: string): boolean => audience === "apk",
}))

vi.mock(
  "@/lib/tenant",
  async (importOriginal): Promise<typeof TenantModule> => {
    const actual = await importOriginal<typeof TenantModule>()
    return {
      ...actual,
      useSessions: () =>
        fakeQueryResult({
          data: [
            sessionRecord({
              id: "s1",
              name: "Evening reading",
              status: "completed",
            }),
          ],
          isError: false,
        }),
    }
  }
)

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const show = (screenOf: () => JSX.Element): void => {
  render(
    withQueryClient(
      <MemoryRouted
        initialTree={() => createRootRoute({ component: screenOf })}
        initialPath="/"
      />
    )
  )
}

const NOTE: Note = {
  id: "n1",
  feed: "call",
  episode: "2026-11-06",
  atMs: 192_000,
  categories: [...CATEGORIES].slice(0, 1),
  writtenAt: "2026-11-07T10:00:00.000Z",
}

describe("a record another screen names", () => {
  it("a note opens its episode at its moment", async () => {
    show(() => <FeedbackList notes={[NOTE]} place={() => "On home"} />)
    const card = await screen.findByRole("link")
    expect(card.getAttribute("href")).toBe(
      "/journal/episodes/call/2026-11-06?at=192000"
    )
  })

  it("a call under My data opens its page in Studio", async () => {
    show(() => (
      <EpisodeRow
        feed="call"
        episode={{
          key: "2026-11-06",
          videoBytes: 1_000,
          restBytes: 10,
          link: null,
          receipts: [],
        }}
        deleting={phoneCallDeleting()}
      />
    ))
    const name = await screen.findByRole("link")
    expect(name.getAttribute("href")).toBe("/journal/episodes/call/2026-11-06")
  })

  it("a session in Let go opens, and a deleted one is plain", async () => {
    for (const [id, sessionId] of [
      ["r1", "s1"],
      ["r2", "gone"],
    ] as const)
      reflections.keep({
        id,
        sessionId,
        createdAt: new Date().toISOString(),
        atMs: null,
        body: { kind: "text", text: "Particles again." },
      })
    show(() => <HandOff />)
    const name = await screen.findByRole("link", { name: "Evening reading" })
    expect(name.getAttribute("href")).toBe("/sessions/s1")
    expect(screen.getByText("A deleted session").closest("a")).toBeNull()
  })
})
