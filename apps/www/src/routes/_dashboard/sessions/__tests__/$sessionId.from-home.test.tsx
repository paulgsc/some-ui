/**
 * @vitest-environment jsdom
 *
 * A session another phone finished opens on its own page from home's copy
 * (HS3), with nothing here to edit; this phone's own is never replaced by it.
 */
import type { JSX } from "react"
import { cachedQueryResult, withQueryClient } from "@/test-support/query-client"
import { sessionRecord } from "@/test-support/session-record"
import type * as ReactRouterModule from "@tanstack/react-router"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import type * as StudySessionsModule from "@/lib/study-sessions"
import { OLDER } from "@/lib/study-sessions/words"
import type * as TenantModule from "@/lib/tenant"
import type { SessionRecord } from "@/lib/tenant"

vi.mock("@/components/player/live-player", () => ({
  LivePlayer: ({
    session,
    readOnly,
  }: {
    session: SessionRecord
    readOnly: boolean
  }): JSX.Element => <p>{`${session.name}, read only: ${String(readOnly)}`}</p>,
}))

vi.mock(
  "@tanstack/react-router",
  async (importOriginal): Promise<typeof ReactRouterModule> => {
    const { withPlainLink } = await import("@/test-support/router-stubs")
    return withPlainLink(await importOriginal<typeof ReactRouterModule>())
  }
)

let own: SessionRecord | null = null
let home: ReturnType<typeof StudySessionsModule.useHomeStudySession> = null
vi.mock(
  "@/lib/tenant",
  async (importOriginal): Promise<typeof TenantModule> => ({
    ...(await importOriginal<typeof TenantModule>()),
    useSession: () => cachedQueryResult(own, false, { refetch: vi.fn() }),
  })
)
vi.mock(
  "@/lib/study-sessions",
  async (importOriginal): Promise<typeof StudySessionsModule> => ({
    ...(await importOriginal<typeof StudySessionsModule>()),
    useHomeStudySession: () => home,
  })
)

const { SessionPlayer } =
  await import("@/routes/_dashboard/sessions/$sessionId")

beforeEach(() => {
  own = null
})
afterEach(cleanup)

it("opens home's where this phone holds none, and this phone's where it does", () => {
  home = {
    kind: "whole",
    session: sessionRecord({ name: "Home's", status: "completed" }),
  }
  render(withQueryClient(<SessionPlayer sessionId="session-1" />))
  expect(screen.getByText("Home's, read only: true")).toBeTruthy()
  cleanup()
  own = sessionRecord({ name: "Mine", status: "completed" })
  render(withQueryClient(<SessionPlayer sessionId="session-1" />))
  expect(screen.getByText("Mine, read only: false")).toBeTruthy()
})

it("says an older one is on home while home doesn't give it, and asks again on a tap", () => {
  const again = vi.fn()
  home = { kind: "not-given", name: "Evening reading", isOnHome: true, again }
  render(withQueryClient(<SessionPlayer sessionId="session-1" />))
  expect(screen.getByText(OLDER.title(true))).toBeTruthy()
  expect(screen.getByText(OLDER.why("Evening reading"))).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: OLDER.again }))
  expect(again).toHaveBeenCalledTimes(1)
  // Never read as one deleted, whether it is being asked for or not given.
  expect(screen.queryByText("Session not found")).toBeNull()
  cleanup()
  home = { kind: "not-given", name: null, isOnHome: true, again: null }
  render(withQueryClient(<SessionPlayer sessionId="session-1" />))
  expect(screen.getByText(OLDER.unpaired)).toBeTruthy()
  expect(screen.queryByRole("button", { name: OLDER.again })).toBeNull()
  cleanup()
  home = { kind: "not-given", name: null, isOnHome: true, again }
  render(withQueryClient(<SessionPlayer sessionId="session-1" />))
  expect(screen.getByText(OLDER.left)).toBeTruthy()
  cleanup()
  // One the list has no room for: it may be on home, which is all that's known.
  home = { kind: "not-given", name: null, isOnHome: false, again }
  render(withQueryClient(<SessionPlayer sessionId="session-1" />))
  expect(screen.getByText(OLDER.title(false))).toBeTruthy()
  expect(screen.getByText(OLDER.why(null))).toBeTruthy()
  expect(screen.queryByText("Session not found")).toBeNull()
  cleanup()
  home = { kind: "asking" }
  render(withQueryClient(<SessionPlayer sessionId="session-1" />))
  expect(screen.queryByText("Session not found")).toBeNull()
  cleanup()
  home = null
  render(withQueryClient(<SessionPlayer sessionId="session-1" />))
  expect(screen.getByText("Session not found")).toBeTruthy()
  expect(screen.queryByText(/deleted/)).toBeNull()
})

it("shows this phone's own whatever home says of it", () => {
  own = sessionRecord({ name: "Mine", status: "completed" })
  for (const other of [
    { kind: "asking" },
    { kind: "not-given", name: "Mine", isOnHome: true, again: vi.fn() },
  ] as const) {
    home = other
    render(withQueryClient(<SessionPlayer sessionId="session-1" />))
    expect(screen.getByText("Mine, read only: false")).toBeTruthy()
    cleanup()
  }
})
