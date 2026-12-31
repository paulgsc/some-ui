import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type { Quickfire } from "@/lib/quickfire/runtime"
import {
  createQuickfire,
  isAnswered,
  pickedOf,
  pickOn,
  setsAsked,
  setsToAsk,
} from "@/lib/quickfire/runtime"
import type { QuickfireStore } from "@/lib/quickfire/store"
import { quickfireStore } from "@/lib/quickfire/store"
import { NO_HOME, NOW, REACT, TYPESCRIPT } from "./fixture"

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
  return {
    store,
    quickfire: createQuickfire({ ...NO_HOME, store, write, now: () => now }),
  }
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
      ...NO_HOME,
      store: { ...store, sets: () => [TYPESCRIPT], pick: () => false },
      write: () => Promise.resolve(),
      now: () => NOW,
    })
    quickfire.pick(SET, "q1", "A")
    expect(quickfire.getSnapshot().notKept).toBe(true)
    expect(pickedOf(quickfire.getSnapshot().picks, SET, "q1")).toBeNull()
  })
})

describe("Quickfire's week", () => {
  it("takes no pick once it ends, though the page stayed open", () => {
    let now = Date.parse("2027-01-18T07:58:00Z")
    const store = quickfireStore(inMemoryStorage())
    store.hold(TYPESCRIPT)
    const quickfire = createQuickfire({
      ...NO_HOME,
      store,
      write: () => Promise.resolve(),
      now: () => now,
    })
    quickfire.pick(SET, "q1", "A")
    now = Date.parse("2027-01-18T08:00:00Z")
    quickfire.pick(SET, "q1", "B")
    expect(store.picks().map(({ choice }) => choice)).toEqual(["A"])
    expect(quickfire.getSnapshot().sets).toEqual([])
  })

  it("no longer asks to pick again once no set is left to pick in", () => {
    let now = NOW
    const quickfire = createQuickfire({
      ...NO_HOME,
      store: {
        ...quickfireStore(null),
        sets: () => [TYPESCRIPT],
        pick: () => false,
      },
      write: () => Promise.resolve(),
      now: () => now,
    })
    quickfire.pick(SET, "q1", "A")
    quickfire.refresh()
    expect(quickfire.getSnapshot().notKept).toBe(true)
    now = Date.parse("2027-01-18T08:00:00Z")
    quickfire.refresh()
    expect(quickfire.getSnapshot().notKept).toBe(false)
  })

  it("shows a set that came while the page is open, once it looks again", () => {
    const { store, quickfire } = onAPhone()
    const later = { ...REACT, id: "2027-w02-rust", topic: "rust" as const }
    const cards = REACT.cards.map((card) => ({
      ...card,
      subject: "rust" as const,
    }))
    expect(store.hold({ ...later, cards })).toBe(true)
    quickfire.refresh()
    expect(quickfire.getSnapshot().sets.map(({ id }) => id)).toContain(later.id)
  })
})

describe("Quickfire's sets", () => {
  it("offers only those open now", () => {
    expect(onAPhone().quickfire.getSnapshot().sets).toEqual([TYPESCRIPT, REACT])
    const later = onAPhone({ now: Date.parse("2027-01-18T09:00:00Z") })
    expect(later.quickfire.getSnapshot().sets).toEqual([])
  })

  it("is answered once every card has a pick, whatever was said", () => {
    const { quickfire } = onAPhone()
    const answered = (): boolean =>
      isAnswered(TYPESCRIPT, quickfire.getSnapshot().picks)
    expect(answered()).toBe(false)
    quickfire.pick(SET, "q1", "A")
    expect(answered()).toBe(false)
    quickfire.pick(SET, "q2", "B")
    expect(answered()).toBe(true)
  })

  it("asks home for each round not answered and each topic's newest, never every one", () => {
    const round = (n: number): typeof REACT => ({
      ...REACT,
      id: `${REACT.id}-${n}`,
    })
    const pick = (set: string): Parameters<typeof setsToAsk>[1][number] => ({
      set,
      card: "q1",
      choice: "A",
      at: "2027-01-12T18:00:00Z",
    })
    const open = [REACT, round(2), round(3), TYPESCRIPT]
    const ids = (picks: ReadonlyArray<string>): Array<string> =>
      setsToAsk(open, picks.map(pick)).map(({ id }) => id)
    expect(ids([])).toEqual(open.map(({ id }) => id))
    expect(ids([REACT.id, round(3).id])).toEqual([
      round(2).id,
      round(3).id,
      TYPESCRIPT.id,
    ])
    // Another topic's later round makes this one no older.
    expect(
      setsToAsk(
        [REACT, { ...TYPESCRIPT, id: `${TYPESCRIPT.id}-2` }],
        [pick(REACT.id)]
      )
    ).toContain(REACT)
  })

  it("counts this phone's unsent picks, and asks for no set whose week is over", () => {
    const { store, quickfire } = onAPhone()
    store.hold({ ...REACT, id: `${REACT.id}-2` })
    const asked = (now: number): ReadonlyArray<string> =>
      setsAsked(store, [], now)
    expect(asked(NOW)).toContain(REACT.id)
    quickfire.pick(REACT.id, "q1", "A")
    expect(asked(NOW)).not.toContain(REACT.id)
    expect(asked(Date.parse("2027-01-18T09:00:00Z"))).toEqual([])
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

  it("carries a reason only when it was said for the pick that stands", async () => {
    let now = NOW
    const copied: Array<string> = []
    const store = quickfireStore(inMemoryStorage())
    store.hold(TYPESCRIPT)
    const quickfire = createQuickfire({
      ...NO_HOME,
      hear: () => Promise.resolve("It checks and keeps."),
      store,
      write: (text) => {
        copied.push(text)
        return Promise.resolve()
      },
      now: () => now,
    })
    quickfire.pick(SET, "q2", "A")
    const words = "It checks and keeps."
    const said = pickOn(quickfire.getSnapshot().picks, `${SET}:q2`)
    if (said === null) throw new Error("nothing is picked")
    store.begin(said)
    store.tie("t1")
    quickfire.refresh()
    // Not heard yet: the copy goes without it.
    quickfire.copy(SET, "q2", "t1")
    quickfire.hear("t1")
    await Promise.resolve()
    await Promise.resolve()
    quickfire.copy(SET, "q2", "t1")
    now = NOW + 2000
    quickfire.pick(SET, "q2", "B")
    quickfire.copy(SET, "q2", "t1")
    // Picked again after it was said, it is a new pick.
    quickfire.pick(SET, "q2", "A")
    quickfire.copy(SET, "q2", "t1")
    await Promise.resolve()
    expect(copied.map((text) => text.includes(words))).toEqual([
      false,
      true,
      false,
      false,
    ])
  })

  it("lets go of a copy once its card's pick changes", async () => {
    const { quickfire } = onAPhone({
      write: () => Promise.reject(new Error("no")),
    })
    quickfire.pick(SET, "q2", "A")
    quickfire.copy(SET, "q2")
    // Under way or refused, it names the pick before.
    quickfire.pick(SET, "q2", "B")
    await Promise.resolve()
    await Promise.resolve()
    expect(quickfire.getSnapshot().copy).toMatchObject({
      kind: "idle",
      what: null,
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
