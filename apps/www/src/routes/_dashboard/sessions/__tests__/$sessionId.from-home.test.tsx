/**
 * @vitest-environment jsdom
 *
 * A session another phone finished opens on its own page from home's copy
 * (HS3), with nothing here to edit; this phone's own is never replaced by it.
 */
import type { JSX } from "react"
import { cachedQueryResult, withQueryClient } from "@/test-support/query-client"
import { sessionRecord } from "@/test-support/session-record"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import type * as StudySessionsModule from "@/lib/study-sessions"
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

let own: SessionRecord | null = null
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
    useHomeStudySession: () =>
      sessionRecord({ name: "Home's", status: "completed" }),
  })
)

const { SessionPlayer } =
  await import("@/routes/_dashboard/sessions/$sessionId")

afterEach(cleanup)

it("opens home's where this phone holds none, and this phone's where it does", () => {
  render(withQueryClient(<SessionPlayer sessionId="session-1" />))
  expect(screen.getByText("Home's, read only: true")).toBeTruthy()
  cleanup()
  own = sessionRecord({ name: "Mine", status: "completed" })
  render(withQueryClient(<SessionPlayer sessionId="session-1" />))
  expect(screen.getByText("Mine, read only: false")).toBeTruthy()
})
