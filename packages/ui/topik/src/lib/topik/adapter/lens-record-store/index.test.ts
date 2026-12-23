import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { HomeHolds } from "@some-ui/voice-capture"
import { NOT_AT_HOME } from "@topik/lib/topik/adapter/korean-at-home"
import {
  createLensRecordStore,
  LENS_RECORD_KEY,
  LENS_RECORD_MAX,
  lensRecordForExport,
  onLensRecordWritten,
} from "@topik/lib/topik/adapter/lens-record-store"
import type { LensRecordEntry } from "@topik/lib/topik/read-aloud/lens/record"
import { describe, expect, it, vi } from "vitest"

// Not VP1's minute: a setup that costs a write an entry must still fail (LR1).
vi.setConfig({ testTimeout: 5_000 })

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 9, 17)

const entry = (
  closedAt: number,
  overrides: Partial<LensRecordEntry> = {}
): LensRecordEntry => ({
  session: "s1",
  line: "school",
  shownAt: new Date(closedAt - 5000).toISOString(),
  closedAt: new Date(closedAt).toISOString(),
  cue: null,
  shape: "judge-authored",
  answer: "looks right",
  right: true,
  expired: false,
  shown: [],
  chosen: null,
  answerMs: 4000,
  rushed: false,
  racing: false,
  stepDown: null,
  situation: null,
  take: null,
  ...overrides,
})

/**
 * A record already at the bound: one entry 400 days old named `oldest`, then
 * `l1` … `l999`, written once.
 *
 * LR1: the bound tests below fail only on a broken bound, not because the
 * host is slow.
 * - Claim: their setup costs one write, whatever `LENS_RECORD_MAX` is.
 * - Family: host load (shared with EG1 in serving-privacy's egress scans).
 * - Proof: this fixture. Filling the record with a thousand adds rewrote the
 *   whole record each time, quadratic in the bound: 15.7 s on a busy CI host,
 *   past even a raised timeout. Seeded, each test runs a handful of adds, well
 *   inside this file's 5 s.
 */
function atTheBound(oldest: string): ReturnType<typeof memoryStorage> {
  const entries = [
    entry(NOW - 400 * DAY, { line: oldest }),
    ...Array.from({ length: LENS_RECORD_MAX - 1 }, (_, i) =>
      entry(NOW - (i + 1), { line: `l${String(i + 1)}` })
    ),
  ]
  return memoryStorage([
    [LENS_RECORD_KEY, JSON.stringify({ version: 1, entries })],
  ])
}

describe("the lens record store", () => {
  it("keeps every entry however old, and none past the bound while home holds none", () => {
    const storage = atTheBound("old")
    const store = createLensRecordStore(storage)
    expect(store.noRoom()).toBe("untilHome")
    store.add(entry(NOW, { line: "refused" }))
    // A rewrite of an item already kept still lands.
    store.add(entry(NOW - 1, { line: "l1", right: false }))
    const { entries } = lensRecordForExport(storage)
    expect(entries).toHaveLength(LENS_RECORD_MAX)
    expect(entries[0]?.line).toBe("old")
    expect(entries.some((e) => e.line === "refused")).toBe(false)
    expect(entries.find((e) => e.line === "l1")?.right).toBe(false)
  })

  it("makes room at the bound with the earliest entry home holds, and only one it holds (HF5)", () => {
    const storage = atTheBound("oldest")
    const store = createLensRecordStore(storage, {
      ...NOT_AT_HOME,
      lens:
        () =>
        (e): HomeHolds =>
          e.line === "l5" || e.line === "l9" ? "held" : "notHeld",
    })
    expect(store.noRoom()).toBeNull()
    store.add(entry(NOW, { line: "new" }))
    const lines = lensRecordForExport(storage).entries.map((e) => e.line)
    expect(lines).toHaveLength(LENS_RECORD_MAX)
    expect(lines).toContain("new")
    expect(lines).toContain("oldest")
    expect(lines).not.toContain("l9")
    expect(lines).toContain("l5")
  })

  it("says it is checking while it isn't known what home holds, and lets none go (PO1, #4198)", () => {
    const storage = atTheBound("oldest")
    let holds: HomeHolds = "unread"
    const store = createLensRecordStore(storage, {
      ...NOT_AT_HOME,
      lens: () => (): HomeHolds => holds,
    })
    expect(store.noRoom()).toBe("checking")
    store.add(entry(NOW, { line: "new" }))
    const lines = lensRecordForExport(storage).entries.map((e) => e.line)
    expect(lines).toContain("oldest")
    expect(lines).not.toContain("new")
    holds = "held"
    expect(store.noRoom()).toBeNull()
    holds = "notHeld"
    expect(store.noRoom()).toBe("untilHome")
  })

  it("replaces an entry written again for the same item", () => {
    const storage = memoryStorage()
    const store = createLensRecordStore(storage)
    store.add(entry(NOW - 1000, { situation: null }))
    store.add(entry(NOW - 1000, { line: "other" }))
    const chosen = { chosen: "a", intended: true }
    store.add({
      ...entry(NOW - 1000),
      closedAt: new Date(NOW - 500).toISOString(),
      situation: chosen,
    })
    expect(lensRecordForExport(storage).entries).toMatchObject([
      { line: "other" },
      { line: "school", situation: chosen },
    ])
  })

  it("tells its listeners of each write it keeps, and of none it refuses (HF5)", () => {
    const storage = memoryStorage()
    const store = createLensRecordStore(storage)
    let told = 0
    const stop = onLensRecordWritten(() => {
      told += 1
    })
    store.add(entry(NOW))
    // The same item seen further is a write too: home keeps each version.
    store.add(entry(NOW, { right: false }))
    expect(told).toBe(2)
    storage.full = true
    store.add(entry(NOW, { line: "refused" }))
    expect(told).toBe(2)
    storage.full = false
    stop()
    store.add(entry(NOW, { line: "unheard" }))
    expect(told).toBe(2)
  })

  it("flags a session racing once any of its entries was", () => {
    const storage = memoryStorage()
    const store = createLensRecordStore(storage)
    store.add(entry(NOW, { line: "a" }))
    store.add(entry(NOW, { line: "b", racing: true }))
    store.add(entry(NOW, { session: "s2" }))
    expect(lensRecordForExport(storage).sessions).toEqual([
      { session: "s1", racing: true },
      { session: "s2", racing: false },
    ])
  })

  it("says it keeps nothing new over a record it cannot read and cannot copy aside, or after a refused write", () => {
    const storage = memoryStorage()
    storage.map.set(LENS_RECORD_KEY, '{"version":2,"entries":[]}')
    storage.full = true
    expect(createLensRecordStore(storage).noRoom()).toBe("notKept")
    storage.full = false
    expect(createLensRecordStore(storage).noRoom()).toBeNull()
    // Not full only because the copy aside landed.
    expect(storage.map.get(`${LENS_RECORD_KEY}:unreadable:1`)).toBe(
      '{"version":2,"entries":[]}'
    )
    storage.map.clear()
    const store = createLensRecordStore(storage)
    expect(store.noRoom()).toBeNull()
    storage.full = true
    store.add(entry(NOW))
    expect(store.noRoom()).toBe("notKept")
  })

  it("exports no entry with a field it does not know", () => {
    const storage = memoryStorage()
    const newer = { ...entry(NOW), mood: "calm" }
    const nested = {
      ...entry(NOW, { line: "nested" }),
      take: { count: 1, lastMs: 2_000, heardFirst: false, pitch: 3 },
    }
    storage.map.set(
      LENS_RECORD_KEY,
      JSON.stringify({ version: 1, entries: [newer, nested] })
    )
    expect(lensRecordForExport(storage).entries).toEqual([])
  })

  // Copying an unreadable record aside is KR1's (lib/__tests__/kept-records.test.ts).
  it("keeps the entries it cannot parse, and starts over from a record it cannot read", () => {
    const storage = memoryStorage()
    const unknown = { ...entry(NOW), shown: ["no-such-mistake"] }
    storage.map.set(
      LENS_RECORD_KEY,
      JSON.stringify({ version: 1, entries: [entry(NOW), unknown] })
    )
    expect(lensRecordForExport(storage).entries).toHaveLength(1)
    createLensRecordStore(storage).add(entry(NOW, { line: "next" }))
    expect(JSON.parse(storage.map.get(LENS_RECORD_KEY) ?? "null")).toEqual({
      version: 1,
      entries: [entry(NOW), unknown, entry(NOW, { line: "next" })],
    })
    for (const unreadable of ["{not json", '{"version":2,"entries":[]}']) {
      storage.map.set(LENS_RECORD_KEY, unreadable)
      expect(lensRecordForExport(storage).entries).toEqual([])
      createLensRecordStore(storage).add(entry(NOW))
      expect(lensRecordForExport(storage).entries).toEqual([entry(NOW)])
    }
  })
})
