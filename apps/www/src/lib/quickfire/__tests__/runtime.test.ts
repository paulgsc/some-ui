import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type { Quickfire } from "@/lib/quickfire/runtime"
import { createQuickfire, pickedOf } from "@/lib/quickfire/runtime"
import type { QuickfireStore } from "@/lib/quickfire/store"
import { quickfireStore } from "@/lib/quickfire/store"
import { NOW, REACT, TYPESCRIPT } from "./fixture"

const SET = TYPESCRIPT.id

function onAPhone({
  now = NOW,
  write = (): Promise<void> => Promise.resolve(),
}: { now?: number; write?: (text: string) => Promise<void> } = {}): {
  store: QuickfireStore
  quickfire: Quickfire
} {
  const store = quickfireStore(inMemoryStorage())
  store.hold(TYPESCRIPT)
  store.hold(REACT)
  return { store, quickfire: createQuickfire({ store, write, now: () => now }) }
}

describe("Quickfire's picks", () => {
  it("keeps every pick, and the last one stands", () => {
    const { store, quickfire } = onAPhone()
    quickfire.pick(SET, "q1", "A")
    quickfire.pick(SET, "q1", "B")
    quickfire.pick(SET, "q1", "B")
    expect(store.picks().map(({ choice }) => choice)).toEqual(["A", "B"])
    const { picks } = quickfire.getSnapshot()
    expect(pickedOf(picks, SET, "q1")).toBe("B")
    expect(pickedOf(picks, SET, "q2")).toBeNull()
    expect(pickedOf(picks, REACT.id, "q1")).toBeNull()
  })

  it("keeps no pick a card doesn't offer", () => {
    const { store, quickfire } = onAPhone()
    quickfire.pick(SET, "q2", "D")
    quickfire.pick(SET, "q9", "A")
    expect(store.picks()).toEqual([])
  })

  it("says so when this phone can't keep one", () => {
    const store = quickfireStore(null)
    const quickfire = createQuickfire({
      store: { ...store, sets: () => [TYPESCRIPT], pick: () => false },
      write: () => Promise.resolve(),
      now: () => NOW,
    })
    quickfire.pick(SET, "q1", "A")
    expect(quickfire.getSnapshot().notKept).toBe(true)
    expect(pickedOf(quickfire.getSnapshot().picks, SET, "q1")).toBeNull()
  })
})

describe("Quickfire's sets", () => {
  it("offers only those open now", () => {
    expect(onAPhone().quickfire.getSnapshot().sets).toEqual([TYPESCRIPT, REACT])
    const later = onAPhone({ now: Date.parse("2027-01-18T09:00:00Z") })
    expect(later.quickfire.getSnapshot().sets).toEqual([])
  })

  it("keeps the first copy of a set, and refuses one that tells its answer", () => {
    const { store } = onAPhone()
    store.hold({ ...TYPESCRIPT, by: "someone else" })
    expect(store.sets()).toEqual([TYPESCRIPT, REACT])
    const told = { ...REACT, id: "2027-w02-rust", right: "B" }
    expect(store.hold(told)).toBe(false)
    expect(store.sets()).toEqual([TYPESCRIPT, REACT])
  })
})

describe("Quickfire's copy", () => {
  it("copies the card as picked", async () => {
    const copied: Array<string> = []
    const { quickfire } = onAPhone({
      write: (text) => {
        copied.push(text)
        return Promise.resolve()
      },
    })
    quickfire.pick(SET, "q2", "A")
    quickfire.copy(SET, "q2")
    await Promise.resolve()
    expect(copied[0]).toContain("I picked A: satisfies")
    expect(quickfire.getSnapshot().copy).toMatchObject({
      kind: "copied",
      what: `${SET}:q2`,
    })
  })

  it("keeps the text of a copy the phone refused", async () => {
    const { quickfire } = onAPhone({
      write: () => Promise.reject(new Error("no")),
    })
    quickfire.copy(SET, "q2")
    await Promise.resolve()
    await Promise.resolve()
    expect(quickfire.getSnapshot().copy).toMatchObject({ kind: "failed" })
  })
})
