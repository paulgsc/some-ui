/**
 * @vitest-environment jsdom
 *
 * WOR1 (`./aph-counts.test.tsx`) for what of Korean's record is in more than
 * one place: a kept lesson, on the phone's own shelf, on home, or cached of
 * home's (HS8), and what read aloud keeps, whose paces and tally rows a run
 * holds back until home's are joined (KPT1). Each count is Practice's lane's
 * and the phone's report's, over the phone's own database and storage.
 */
import { openNodeSqlite } from "@/test-support/node-sqlite-driver"
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { openDeviceBackend } from "@/lib/device-backend/backend"
import { everyCached, shelfCache } from "@/lib/device-backend/shelf-cache"
import { koreanGoing, shelfOnPhone } from "@/lib/home-link/going"
import type * as HomeLinkModule from "@/lib/home-link/index"
import { joinKorean, koreanJoinAgain } from "@/lib/home-link/korean-record"
import { emptyLogReport } from "@/lib/home-link/leetype-log"
import { practiceLane } from "@/lib/home-link/practice"
import { practiceRead } from "@/lib/home-link/practice-reads"
import { runningCounts } from "@/lib/home-link/running-counts"
import { readSent, rememberSent } from "@/lib/home-link/sent"

const PAIRED = { kind: "paired", id: "p" } as const

const opened = vi.hoisted(
  (): {
    /** The phone's database, or why it doesn't open. */
    backend: unknown
    asked: number
    /** Who hears the link move, as each run moves it. */
    link: Set<() => void>
  } => ({ backend: null, asked: 0, link: new Set() })
)
vi.mock("@/lib/device-backend/boot", () => ({
  deviceBackend: (): Promise<unknown> => {
    opened.asked += 1
    return opened.backend instanceof Error
      ? Promise.reject(opened.backend)
      : Promise.resolve(opened.backend)
  },
}))
vi.mock("@/lib/device-backend/native-http", () => ({
  homeRequest: (): never => {
    throw new Error("a count asks home nothing")
  },
}))
vi.mock("@/lib/tenant", async (original): Promise<object> => ({
  ...(await original<object>()),
  useSessions: (): unknown => ({ data: [] }),
}))
vi.mock("@/lib/tenant/queries", async (original): Promise<object> => ({
  ...(await original<object>()),
  sessionsRepository: { list: () => Promise.resolve([]) },
}))
vi.mock("@/lib/home-link/index", async (original): Promise<object> => {
  const real = await original<typeof HomeLinkModule>()
  return {
    ...real,
    homeLink: (): unknown => ({
      ...real.homeLink(),
      subscribe: (listener: () => void): (() => void) => {
        opened.link.add(listener)
        return (): void => {
          opened.link.delete(listener)
        }
      },
    }),
    pairing: (): unknown => PAIRED,
    usePairing: (): unknown => PAIRED,
  }
})

let backend: Awaited<ReturnType<typeof openDeviceBackend>>
let stop: () => void

beforeEach(async () => {
  localStorage.clear()
  koreanJoinAgain()
  backend = await openDeviceBackend(openNodeSqlite(), () => 0)
  opened.backend = backend
  stop = practiceLane.subscribe(() => undefined)
  // Each store has been read once, so what moves a count after is heard.
  await vi.waitFor(() => {
    expect(practiceRead.getSnapshot().shelf).toEqual({})
    expect(practiceRead.getSnapshot().korean).not.toBeNull()
  })
})
afterEach(() => {
  stop()
})

type Count = { readonly waiting: number; readonly refused: number }

/** The lane's count of `kind`, which the phone's report must give too. */
async function counted(kind: "shelf" | "korean"): Promise<Count> {
  const { result, unmount } = renderHook(() => practiceLane.useCounts())
  const { waiting, refused } = result.current
  unmount()
  const lane = {
    waiting: waiting[kind],
    refused: kind === "shelf" ? (refused.shelf ?? 0) : 0,
  }
  const report = await runningCounts(PAIRED)
  expect({
    waiting: report.waiting[kind],
    refused: report.refused[kind],
  }).toEqual(lane)
  return lane
}

const LESSON = { key: "a", contentHash: "h", savedAt: "t" }
const NONE: Count = { waiting: 0, refused: 0 }
const WAITS: Count = { waiting: 1, refused: 0 }

/** Puts `LESSON` where `sql` says, as an app before this one left it. */
const put = (sql: string, first: ReadonlyArray<string>): Promise<unknown> =>
  backend.context.db.run(sql, [
    ...first,
    LESSON.key,
    LESSON.contentHash,
    LESSON.savedAt,
    "{}",
  ])
const putCached = (pairing: string): Promise<unknown> =>
  put(
    "INSERT INTO device_shelf_copy (pairing, key, content_hash, saved_at, body) VALUES (?, ?, ?, ?, ?)",
    [pairing]
  )

const cache = shelfCache(() => Promise.resolve(backend.context))

/** The lesson, waiting on this phone: back from what another pairing cached. */
async function lessonWaits(): Promise<Record<string, string>> {
  await putCached("before")
  // Cached under an older pairing it isn't the lane's to send yet.
  expect(await counted("shelf")).toEqual(NONE)
  await act(() => cache.adopt(PAIRED.id, () => false))
  await vi.waitFor(async () => {
    expect(await counted("shelf")).toEqual(WAITS)
  })
  return { ...(await shelfOnPhone()) }
}

it("counts a lesson until home answers for it, and never once it is only cached, though home lets it go", async () => {
  const asItIs = await lessonWaits()
  rememberSent(localStorage, readSent(localStorage, PAIRED.id), {
    shelf: asItIs,
  })
  expect(await counted("shelf")).toEqual(NONE)

  // Home's list has it: it moves off the phone's own shelf.
  await act(() => cache.take(PAIRED.id, LESSON))
  expect(await everyCached(backend.context.db)).toEqual(["topik/a"])
  expect(await counted("shelf")).toEqual(NONE)

  // Removed on the other phone: it leaves the cache, and a run forgets it.
  await act(() => cache.drop(PAIRED.id, LESSON.key))
  rememberSent(
    localStorage,
    { ...readSent(localStorage, PAIRED.id), shelf: {} },
    {}
  )
  await vi.waitFor(async () => {
    expect(await counted("shelf")).toEqual(NONE)
  })
})

it("counts a lesson whose first read failed, once the link next moves", async () => {
  await putCached("before")
  await cache.adopt(PAIRED.id, () => false)
  stop()
  // The database doesn't open the first time.
  opened.backend = new Error("not open")
  opened.asked = 0
  stop = practiceLane.subscribe(() => undefined)
  await vi.waitFor(() => {
    expect(opened.asked).toBeGreaterThan(0)
  })
  opened.backend = backend
  await vi.waitFor(async () => {
    act(() => {
      for (const listener of opened.link) listener()
    })
    expect(await counted("shelf")).toEqual(WAITS)
  })
})

it("counts a lesson home refused as refused, not as waiting", async () => {
  const asItIs = await lessonWaits()
  rememberSent(localStorage, readSent(localStorage, PAIRED.id), {
    refused: asItIs,
  })
  expect(await counted("shelf")).toEqual({ waiting: 0, refused: 1 })
})

it("counts a pace a run holds back until home's are read, and not once home holds it joined", async () => {
  localStorage.setItem(
    "topik:read-aloud-paces",
    JSON.stringify({ juda: { factor: 1, seen: 1 } })
  )
  const before = await koreanGoing(PAIRED.id, localStorage)
  expect(before.going).toEqual([])
  expect(await counted("korean")).toEqual(WAITS)

  // Home knows more of it, and nothing is left to send.
  await joinKorean(
    (_, path) =>
      Promise.resolve({
        status: 200,
        body: JSON.stringify({
          entries: path.endsWith("/pace")
            ? [{ body: { wordId: "juda", factor: 1.2, seen: 3 } }]
            : [],
        }),
      }),
    emptyLogReport(),
    localStorage,
    readSent(localStorage, PAIRED.id),
    () => true
  )
  expect(await counted("korean")).toEqual(NONE)
})
