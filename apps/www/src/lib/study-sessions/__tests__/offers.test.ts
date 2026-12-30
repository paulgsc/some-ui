import { sessionRecord } from "@/test-support/session-record"
/**
 * @vitest-environment jsdom
 *
 * The app's own read of home's sessions offers a finish home lost (SCF2,
 * `lib/home-link/offer-again`), over the phone's own store, receipt and link.
 */
import { expect, it, vi } from "vitest"

import {
  offeredIn,
  readSent,
  rememberSent,
  sessionsHeld,
} from "@/lib/home-link/sent"
import { copyHome } from "@/lib/home-link/sessions"
import { homeSessionsReads } from "@/lib/study-sessions/home"
import type { SessionRecord } from "@/lib/tenant"
import { RECEIPT_KEY } from "@/lib/tenant/copy-receipt"

const phone = vi.hoisted(
  (): {
    own: Array<SessionRecord>
    home: Array<SessionRecord>
  } => ({ own: [], home: [] })
)

vi.mock("@/lib/home-link/index", () => ({
  pairing: (): unknown => ({ kind: "paired", id: "p1" }),
  homeLink: (): unknown => ({ subscribe: () => (): void => undefined }),
}))
vi.mock("@/lib/home-link/sessions-read", () => ({
  askStudySessions: (): Promise<unknown> =>
    Promise.resolve({
      kind: "answered",
      answer: { status: 200, body: JSON.stringify(phone.home) },
    }),
}))
// None has left this phone on its own.
vi.mock("@/lib/study-sessions/left", () => ({
  sessionsLeft: {
    every: (): Promise<Array<never>> => Promise.resolve([]),
    heard: (): Promise<void> => Promise.resolve(),
  },
}))
vi.mock("@/lib/tenant/queries", () => ({
  sessionsKey: ["tenant", "sessions"],
  sessionsRepository: {
    list: (): Promise<Array<SessionRecord>> => Promise.resolve(phone.own),
  },
}))

it("marks the session whose finish home lists otherwise, and its copy asks home before sending it", async () => {
  const mine = sessionRecord({
    id: "session-mine",
    status: "completed",
    createdAt: "2026-12-23T09:00:00.000Z",
    completedAt: "2026-12-23T09:11:00.000Z",
  })
  phone.own = [mine]
  phone.home = [
    { ...mine, id: "home-copy", completedAt: "2026-12-23T09:22:00.000Z" },
  ]
  localStorage.setItem(
    RECEIPT_KEY,
    JSON.stringify({ [mine.id]: [{ remoteId: "home-copy", complete: true }] })
  )
  rememberSent(localStorage, readSent(localStorage, "p1"), {
    sessions: sessionsHeld([mine]),
  })
  await homeSessionsReads.refresh()
  expect([...offeredIn([mine], readSent(localStorage, "p1"))]).toEqual([
    mine.id,
  ])
  // Deleted on home before the run: the phone's copy asks, and sends nothing.
  const asked: Array<string> = []
  await copyHome(
    (method, path) => {
      asked.push(`${method} ${path}`)
      return Promise.resolve({ status: 404, body: "" })
    },
    [mine],
    new Set([mine.id])
  )
  expect(asked).toEqual(["GET /sessions/home-copy"])
})
