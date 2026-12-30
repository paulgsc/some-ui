/**
 * @vitest-environment jsdom
 *
 * The study-context export of a phone whose older sessions have left it for
 * home (#4363): the same file as while their rows were here, home asked only
 * where the phone's copy of home's lacks one, and any left out said.
 */
import { sessionRecord } from "@/test-support/session-record"
import { beforeEach, expect, it, vi } from "vitest"

import { shareAgentExport } from "@/lib/agent-export"
import type { LeftSession } from "@/lib/device-backend/sessions-left"
import { readSent, rememberSent, sessionsHeld } from "@/lib/home-link/sent"
import { reflections } from "@/lib/session-reflection"
import { storeEffect } from "@/lib/session-stop"
import {
  instant,
  noteLetGo,
  SESSIONS_LET_GO_KEY,
  sessionsLetGo,
} from "@/lib/study-sessions/let-go"
import type { SessionRecord } from "@/lib/tenant"

const phone = vi.hoisted(
  (): {
    own: Array<SessionRecord>
    left: ReadonlyArray<LeftSession>
    home: Array<unknown> | null
    asked: number
    shared: string
    under: string
    during: () => void
  } => ({
    own: [],
    left: [],
    home: [],
    asked: 0,
    shared: "",
    under: "p1",
    during: () => undefined,
  })
)

vi.mock("@/lib/home-link/index", () => ({
  pairing: (): unknown =>
    phone.under === ""
      ? { kind: "unpaired" }
      : { kind: "paired", id: phone.under },
  homeLink: (): unknown => ({
    subscribe: () => (): void => undefined,
    lookAgain: (): void => undefined,
  }),
}))
vi.mock("@/lib/home-link/voice-audio", () => ({
  askAudio: (): Promise<null> => Promise.resolve(null),
  homeHasNoSound: (): boolean => false,
}))
vi.mock("@/lib/home-link/sessions-read", () => ({
  askStudySessions: (): Promise<unknown> => {
    phone.asked += 1
    phone.during()
    return Promise.resolve(
      phone.home === null
        ? { kind: "unreachable" }
        : {
            kind: "answered",
            answer: { status: 200, body: JSON.stringify(phone.home) },
          }
    )
  },
}))
vi.mock("@/lib/study-sessions/left", async () => {
  const { movedBy } = await import("@/lib/device-backend/sessions-left")
  return {
    sessionsLeft: {
      every: (): Promise<ReadonlyArray<LeftSession>> =>
        Promise.resolve(phone.left),
      heard: (
        homeIdOf: (one: LeftSession) => string | null,
        under: string
      ): Promise<void> => {
        const moved = movedBy(phone.left, homeIdOf, {
          pairing: under,
          scope: null,
        })
        phone.left = phone.left.map(
          (row) => moved.find(({ id }) => id === row.id) ?? row
        )
        return Promise.resolve()
      },
    },
  }
})
vi.mock("@/lib/tenant/queries", () => ({
  sessionsKey: ["tenant", "sessions"],
  sessionsRepository: {
    list: (): Promise<Array<SessionRecord>> => Promise.resolve([...phone.own]),
  },
}))
vi.mock("@/lib/share-files", () => ({
  atSheet: (): undefined => undefined,
  shareFiles: (
    _folder: string,
    _title: string,
    files: ReadonlyArray<{ name: string; data: unknown }>
  ): Promise<unknown> => {
    phone.shared = String(files.find((f) => f.name === "context.json")?.data)
    return Promise.resolve({ status: "succeeded", value: "shared" })
  },
}))

const at = (minute: number): string =>
  new Date(Date.UTC(2026, 11, 23, 9, minute)).toISOString()
const done = (name: string, minute: number): SessionRecord =>
  sessionRecord({
    id: `session-${name}`,
    name,
    status: "completed",
    activities: [{ activityId: "topik", config: { level: "2" } }],
    totalDurationMs: 600_000,
    finalElapsedMs: 540_000,
    createdAt: at(minute),
    startedAt: at(minute),
    completedAt: at(minute + 10),
    updatedAt: at(minute + 12),
  })
/** `session` as home gives it: dated by when its copy came. */
const home = (session: SessionRecord, id = session.id): SessionRecord => ({
  ...session,
  id,
  updatedAt: at(600),
})
const [older, newer] = [done("older", 0), done("newer", 20)]

/** `session` leaves the phone on its own, for the home of `p1`. */
const leaves = ({
  id,
  createdAt,
  completedAt,
  updatedAt,
}: SessionRecord): void => {
  phone.own = phone.own.filter((s) => s.id !== id)
  phone.left = [
    {
      id,
      homeId: id,
      createdAt,
      completedAt: completedAt ?? null,
      updatedAt,
      pairing: "p1",
      scope: null,
      listed: true,
      letGo: false,
    },
  ]
}

const exported = async (): Promise<Record<string, unknown>> => {
  await shareAgentExport(
    { list: () => Promise.resolve([]), audio: () => Promise.resolve(null) },
    () => new Date("2026-12-24T00:00:00.000Z")
  )
  const said: Record<string, unknown> = JSON.parse(phone.shared)
  return said
}

/** What the phone's copy of home's holds. */
const copyHolds = async (...held: ReadonlyArray<unknown>): Promise<void> => {
  phone.home = [...held]
  const { homeSessionsReads } = await import("@/lib/study-sessions/home")
  await homeSessionsReads.refresh()
  phone.asked = 0
}

beforeEach(async () => {
  localStorage.clear()
  Object.assign(phone, { left: [], under: "p1", during: () => undefined })
  phone.own = [newer, older]
  rememberSent(localStorage, readSent(localStorage, "p1"), {
    sessions: sessionsHeld(phone.own),
  })
  // The first read fills the record of what was let go, while both are here.
  await copyHolds(home(newer), home(older))
})

it("is the same file once an older session has left, with home not asked", async () => {
  storeEffect({ kind: "count", sessionId: older.id, path: "opens" })
  reflections.keep({
    id: "r1",
    sessionId: older.id,
    createdAt: at(11),
    atMs: null,
    body: { kind: "text", text: "particles" },
  })
  const before = await exported()
  expect(before.sessions).toHaveLength(2)
  leaves(older)
  await copyHolds(home(newer), home(older), home(done("another phone's", 5)))
  expect(await exported()).toEqual(before)
  expect(phone.asked).toBe(0)
})

it("asks home for one its copy lacks, and says how many it goes without where home is away", async () => {
  const before = await exported()
  leaves(older)
  // Home has it unfinished beside, as one let go part-way leaves it: not it.
  const paused = { ...home(older, "home-2"), status: "paused" }
  phone.home = [home(older), paused, home(newer)]
  expect(await exported()).toEqual(before)
  expect(phone.asked).toBe(1)

  phone.home = null
  const without = await exported()
  expect(without.sessionsLacking).toBe(1)
  expect(String(without.about)).toContain("sessionsLacking")
  expect(without.sessions).toHaveLength(1)

  // Deleted on home: gone, and nothing to say.
  phone.home = [home(newer)]
  const deleted = await exported()
  expect(deleted).not.toHaveProperty("sessionsLacking")
  expect(deleted.sessions).toHaveLength(1)
})

it("takes nothing from a home the phone was paired away from while it answered", async () => {
  leaves(older)
  phone.home = [home(newer), home(older)]
  phone.during = (): void => {
    phone.under = "p2"
  }
  expect(await exported()).toMatchObject({
    sessionsLacking: 1,
    sessions: [{ id: newer.id }],
  })
})

it("leaves out one let go by hand, asking nothing of home", async () => {
  phone.own = [newer]
  noteLetGo(localStorage, [older])
  const said = await exported()
  expect(said.sessions).toHaveLength(1)
  expect(said).not.toHaveProperty("sessionsLacking")
  expect(phone.asked).toBe(0)
  // Nor where the app was closed before it was forgotten as one that left.
  leaves(older)
  await copyHolds(home(newer))
  phone.home = [home(newer), home(older)]
  const again = await exported()
  expect(again.sessions).toHaveLength(1)
  expect(again).not.toHaveProperty("sessionsLacking")
})

it("says how many it goes without signed out, and paired with another home since", async () => {
  leaves(older)
  await copyHolds(home(newer), home(older))
  for (const [under, there] of [
    ["", null],
    ["p2", []],
  ] as const) {
    phone.under = under
    phone.home = there === null ? null : [...there]
    expect(await exported()).toMatchObject({
      sessionsLacking: 1,
      sessions: [{ id: newer.id }],
    })
  }
})

it("puts one that left where it was in the list", async () => {
  const oldest = done("oldest", -40)
  phone.own.push(oldest)
  leaves(older)
  expect((await exported()).sessions).toMatchObject([
    { id: newer.id },
    { id: older.id },
    { id: oldest.id },
  ])
})

it("writes down what was let go to one home at the first read of another", async () => {
  localStorage.removeItem(SESSIONS_LET_GO_KEY)
  phone.own = [newer]
  phone.under = "p2"
  await copyHolds()
  expect(sessionsLetGo(localStorage)).toEqual({
    whole: true,
    made: [instant(older.createdAt)],
  })
})

it("writes down none that left on its own as let go", async () => {
  localStorage.removeItem(SESSIONS_LET_GO_KEY)
  leaves(older)
  await copyHolds(home(newer), home(older))
  expect(sessionsLetGo(localStorage)).toEqual({ whole: true, made: [] })
})
