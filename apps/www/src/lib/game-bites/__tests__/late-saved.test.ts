/**
 * A bite survives the app killed before the phone saved its record (KS1,
 * #4247; `../runtime`). The shelf is on disk at once; what is written to
 * `localStorage` may be some seconds later, so a kill can put storage back
 * to any moment since the page opened. Over generated orders of everything
 * that is done to a bite, with either store refusing, each reopened so.
 */
import { fakeClock } from "@/test-support/fake-clock"
import { unitIntervalsBySeed } from "@some-ui/core-utils"
import type { KeptBite } from "@some-ui/game-week"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { ShelfFullError } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { describe, expect, it, vi } from "vitest"

import type { GameBites } from "@/lib/game-bites/runtime"
import { createGameBites, RETRY_MS } from "@/lib/game-bites/runtime"

vi.mock("@some-ui/intent-kit", async (actual) => ({
  ...(await actual<object>()),
  reportFailure: vi.fn(),
}))

const T0 = Date.UTC(2026, 11, 23, 21)
const HOLD_MS = 5_000

const settle = async (): Promise<void> => {
  for (let tick = 0; tick < 300; tick++) await Promise.resolve()
}

/** The phone: a shelf saved at once, and storage a kill can put back. */
function phone(): {
  /** Opens the app on screen, its shelf refusing the first `blind` reads. */
  readonly open: (blind?: number) => GameBites
  readonly clock: ReturnType<typeof fakeClock>
  readonly bite: (id: string) => KeptBite
  readonly audio: Map<string, Blob>
  readonly storage: ReturnType<typeof memoryStorage>
  full: { shelf: boolean; storage: boolean }
  /** Kills the page: storage is back as it was `share` of the way through its writes. */
  readonly kill: (share: number) => Promise<void>
} {
  const storage = memoryStorage()
  const audio = new Map<string, Blob>()
  const shelf = memoryShelf({ audio })
  const clock = fakeClock(T0)
  let was = [new Map(storage.map)]
  let alive = { now: true }
  const made: ReturnType<typeof phone> = {
    clock,
    audio,
    storage,
    full: { shelf: false, storage: false },
    bite: (id) => ({
      id,
      gameId: "401772981",
      at: new Date(clock.now()).toISOString(),
      contentType: "audio/webm",
      durationMs: 4_000,
      fields: { how: "said-first" },
      holdUntil: clock.now() + HOLD_MS,
    }),
    open: (blind = 0) => {
      const page = alive
      let refusals = blind
      const held = <T>(run: () => Promise<T>): Promise<T> =>
        page.now ? run() : new Promise<T>(() => undefined)
      return createGameBites({
        storage: {
          getItem: (key) => storage.getItem(key),
          setItem: (key, value): void => {
            if (!page.now) throw new Error("the page is gone")
            if (made.full.storage) throw new Error("full")
            storage.setItem(key, value)
            was.push(new Map(storage.map))
          },
          removeItem: (key): void => storage.removeItem(key),
        },
        shelf: {
          ...shelf,
          put: (...put) =>
            made.full.shelf
              ? Promise.reject(new ShelfFullError())
              : held(() => shelf.put(...put)),
          ids: () => {
            if (refusals === 0) return shelf.ids()
            refusals -= 1
            return Promise.reject(new Error("the shelf won't be read"))
          },
          mark: (...mark) =>
            made.full.shelf
              ? Promise.reject(new ShelfFullError())
              : held(() => shelf.mark(...mark)),
          // Full, it writes nothing in the place of what goes.
          leave: (ids, left) =>
            made.full.shelf && left.length > 0
              ? Promise.reject(new ShelfFullError())
              : held(() => shelf.leave(ids, left)),
          listed: (ids) => held(() => shelf.listed(ids)),
          // Audio that goes makes room.
          remove: (ids) =>
            held(async () => {
              if (ids.some((id) => audio.has(id))) made.full.shelf = false
              await shelf.remove(ids)
            }),
        },
        now: clock.now,
        after: clock.after,
        // On screen as it opens, as `onPageVisibility` says at once.
        onVisibility: (listener): (() => void) => {
          listener(false)
          return () => undefined
        },
      })
    },
    kill: async (share) => {
      alive.now = false
      await settle()
      alive = { now: true }
      const back = was[Math.floor(share * was.length)]
      storage.map.clear()
      for (const [key, value] of back) storage.map.set(key, value)
      was = [new Map(storage.map)]
    },
  }
  return made
}

describe("a bite, the app killed before its record was saved (KS1)", () => {
  it("is there as it was last said, with its sound", async () => {
    const at = phone()
    const store = at.open()
    await store.keep(at.bite("b1"), new Blob(["said"]))
    await store.amend("b1", { how: "picked" }, T0 + HOLD_MS)
    await at.kill(0)
    const again = at.open()
    await settle()
    expect(again.getSnapshot()).toMatchObject([
      { id: "b1", fields: { how: "picked" } },
    ])
    expect(await (await again.audio("b1"))?.text()).toBe("said")
  })

  it.each(["home holds it", "it is undone"])(
    "leaves a phone too full to write that %s, and stays gone",
    async (why) => {
      const at = phone()
      const store = at.open()
      await store.keep(at.bite("b1"), new Blob(["said"]))
      if (why === "home holds it") at.clock.pass(HOLD_MS)
      await settle()
      at.full.shelf = true
      if (why === "home holds it")
        expect(await store.letGo(new Set(["b1"]))).toBe(true)
      else expect(await store.undo("b1")).toBe("undone")
      expect(await store.audio("b1")).toBeNull()
      // The room it left says it, should the record not be saved so.
      await at.kill(0.5)
      const again = at.open()
      await settle()
      expect(again.ready()).toEqual([])
      expect(again.getSnapshot().map(({ homeSince }) => homeSince)).toEqual(
        why === "home holds it" ? [expect.any(Number)] : []
      )
    }
  )

  it("has the answer said last, when the record was saved with the bite and not the answer", async () => {
    const at = phone()
    await at.open().keep(at.bite("b1"), new Blob(["said"]))
    await at.kill(0.99)
    const store = at.open()
    await settle()
    await store.amend("b1", { how: "picked" }, T0 + HOLD_MS)
    await at.kill(0)
    const again = at.open()
    await settle()
    expect(again.getSnapshot()).toMatchObject([{ fields: { how: "picked" } }])
  })

  it.each([false, true])(
    "has the answer said last though its first hold is over as the app opens, its shelf unread at first: %s",
    async (blind) => {
      const at = phone()
      await at.open().keep(at.bite("b1"), new Blob(["said"]))
      await at.kill(0.99)
      const store = at.open()
      await settle()
      await store.amend("b1", { how: "picked" }, T0 + 2 * HOLD_MS)
      await at.kill(0)
      at.clock.pass(HOLD_MS + 1)
      // Refused at launch, and again as the page says it is on screen.
      const again = at.open(blind ? 2 : 0)
      // Nothing is offered until the shelf has said what it knows.
      expect(again.ready()).toEqual([])
      await settle()
      if (blind) expect(again.ready()).toEqual([])
      at.clock.pass(RETRY_MS)
      await settle()
      expect(again.ready()).toMatchObject([{ fields: { how: "picked" } }])
    }
  )

  it.each(["released", "taken by home"] as const)(
    "keeps the answer said last when it is %s before the shelf was read",
    async (what) => {
      const at = phone()
      await at.open().keep(at.bite("b1"), new Blob(["said"]))
      await at.kill(0.99)
      const store = at.open()
      await settle()
      await store.amend("b1", { how: "picked" }, T0 + HOLD_MS)
      await at.kill(0)
      // Its shelf refuses at launch, as the page shows, and as it is asked.
      const again = at.open(3)
      await settle()
      if (what === "released") await again.release("b1")
      else {
        at.clock.pass(HOLD_MS)
        expect(await again.letGo(new Set(["b1"]))).toBe(false)
      }
      at.clock.pass(RETRY_MS)
      await settle()
      expect(again.ready()).toMatchObject([
        { id: "b1", fields: { how: "picked" } },
      ])
      expect(await (await again.audio("b1"))?.text()).toBe("said")
    }
  )

  it.each([
    ["the shelf is read", 1],
    ["its word is noted of one storage has no room for", 2],
  ])(
    "takes no home's word once the phone is paired anew while %s (LG1)",
    async (_, stood) => {
      const at = phone()
      at.full.storage = stood === 2
      await at.open().keep(at.bite("b1"), new Blob(["said"]))
      await at.kill(0.99)
      at.clock.pass(HOLD_MS)
      const store = at.open(stood === 1 ? 1 : 0)
      if (stood === 2) await settle()
      let asked = 0
      const stands = (): boolean => (asked += 1) <= stood
      expect(await store.letGo(new Set(["b1"]), stands)).toBe(false)
      expect(asked).toBe(stood + 1)
      expect(store.ready()).toMatchObject([{ id: "b1" }])
      await at.kill(0.99)
      const next = at.open()
      await settle()
      expect(next.ready()).toMatchObject([{ id: "b1" }])
      expect(await (await next.audio("b1"))?.text()).toBe("said")
    }
  )

  it("can't undo one home took, though the record is behind and the shelf wouldn't say at first", async () => {
    const at = phone()
    await at.open().keep(at.bite("b1"), new Blob(["said"]))
    await at.kill(0.99)
    const store = at.open()
    await settle()
    await store.release("b1")
    expect(await store.letGo(new Set(["b1"]))).toBe(true)
    await at.kill(0)
    const again = at.open(2)
    await settle()
    expect(await again.undo("b1")).toBe("on-its-way")
    expect(again.places()).toMatchObject([{ kind: "home-holds" }])
  })

  it("offers no undone bite as the app opens, though the record names it and its sound is there", async () => {
    const at = phone()
    await at.open().keep(at.bite("b1"), new Blob(["said"]))
    await at.kill(0.99)
    const store = at.open()
    await settle()
    await store.undo("b1")
    at.audio.set("b1", new Blob(["said"]))
    await at.kill(0)
    at.clock.pass(HOLD_MS + 1)
    const again = at.open()
    expect(again.ready()).toEqual([])
    await settle()
    expect(again.places()).toEqual([])
  })

  it("stays undone, when the record was saved with it and not with its Undo", async () => {
    const at = phone()
    await at.open().keep(at.bite("b1"), new Blob(["said"]))
    await at.kill(0.99)
    const store = at.open()
    await settle()
    expect(await store.undo("b1")).toBe("undone")
    await at.kill(0)
    for (const share of [0, 0.99]) {
      const again = at.open()
      await settle()
      expect(again.places()).toEqual([])
      await at.kill(share)
    }
  })

  it("is home's still, its sound gone, when that was not saved", async () => {
    const at = phone()
    const store = at.open()
    await store.keep(at.bite("b1"), new Blob(["said"]))
    at.clock.pass(HOLD_MS)
    expect(await store.letGo(new Set(["b1"]))).toBe(true)
    await at.kill(0)
    const again = at.open()
    await settle()
    expect(again.places()).toMatchObject([
      { kind: "home-holds", audio: "gone" },
    ])
    expect(again.ready()).toEqual([])
  })

  it("keeps one an earlier build had saved or only noted, when what this build made of it was not saved", async () => {
    const at = phone()
    for (const id of ["saved", "noted"]) at.audio.set(id, new Blob([id]))
    at.audio.set("parked:saved", new Blob([JSON.stringify(at.bite("saved"))]))
    at.storage.map.set(
      "some-ui:game-bites.keeping",
      JSON.stringify([at.bite("noted")])
    )
    at.open()
    await settle()
    expect([...at.audio.keys()]).toEqual(["saved", "noted"])
    // The note's clearing saved, and the record it went into not.
    await at.kill(0.99)
    at.storage.map.delete("some-ui:game-bites")
    const again = at.open()
    await settle()
    expect(
      again
        .getSnapshot()
        .map(({ id }) => id)
        .sort()
    ).toEqual(["noted", "saved"])
  })

  it("holds over any order of what is done to it, and any two kills", async () => {
    for (let seed = 1; seed <= 400; seed++) {
      const draw = unitIntervalsBySeed(seed)
      const pick = (below: number): number => Math.floor(draw() * below)
      const at = phone()
      /** What each bite may say: more than one only where the app was killed, or the shelf refused, as it was said. */
      const said = new Map<string, Set<string>>()
      const undone = new Set<string>()
      /** Killed as it was kept or undone, so either may stand. */
      const unsure = new Set<string>()
      const home = new Set<string>()
      const trace: Array<string> = []
      for (let page = 0; page < 3; page++) {
        const isBlind = pick(4) === 0
        const store = at.open(isBlind ? 2 : 0)
        await settle()
        if (isBlind) {
          expect(store.ready()).toEqual(
            store
              .places()
              .flatMap(({ kind, bite }) =>
                kind === "parked" || kind === "unkept" ? [bite] : []
              )
          )
          at.clock.pass(RETRY_MS)
          await settle()
          trace.push("shelf read at the second try")
        }
        const label = `seed ${String(seed)}: ${trace.join(" · ")}`
        const places = store.places()
        const ids = places.map(({ bite: { id } }) => id)
        // Each bite kept is there once, as it was last said; none undone is.
        for (const id of unsure)
          if (ids.includes(id)) undone.delete(id)
          else undone.add(id)
        unsure.clear()
        expect([...ids].sort(), label).toEqual(
          [...said.keys()].filter((id) => !undone.has(id)).sort()
        )
        for (const { bite, kind } of places) {
          const how = bite.fields.how
          expect([...(said.get(bite.id) ?? [])], label).toContain(how)
          said.set(bite.id, new Set([how]))
          // One home took never waits for home without its sound.
          if (kind !== "home-holds")
            expect(at.audio.has(bite.id), label).toBe(true)
          else expect(home.has(bite.id), label).toBe(true)
        }
        for (let n = 0; n < 12; n++) {
          const id = ids[pick(Math.max(1, ids.length))] ?? "none"
          switch (pick(9)) {
            case 0:
            case 1: {
              const made = `b${String(page)}-${String(n)}`
              const kept = await store
                .keep(at.bite(made), new Blob([made]))
                .catch(() => null)
              trace.push(`keep ${made} ${String(kept)}`)
              if (kept !== null) said.set(made, new Set(["said-first"]))
              // In memory alone it goes with the page, as the screen says.
              else await store.undo(made)
              if (kept !== null) ids.push(made)
              break
            }
            case 2:
            case 3: {
              const how = `picked ${String(n)}`
              const came = await store
                .amend(id, { how }, at.clock.now() + HOLD_MS)
                .catch(() => null)
              trace.push(`amend ${id} ${String(came)}`)
              if (came === "noted")
                said.set(
                  id,
                  new Set([
                    how,
                    // The record alone has it (KS1's Tolerance).
                    ...(at.full.shelf ? (said.get(id) ?? []) : []),
                  ])
                )
              break
            }
            case 4: {
              const came = await store.undo(id).catch(() => null)
              trace.push(`undo ${id} ${String(came)}`)
              if (came === "undone") undone.add(id)
              break
            }
            case 5: {
              await store.release(id).catch(() => undefined)
              trace.push(`release ${id}`)
              break
            }
            case 6: {
              at.clock.pass(HOLD_MS)
              await settle()
              trace.push("holds over")
              break
            }
            case 7: {
              const ready = store.ready().map((bite) => bite.id)
              for (const each of ready) home.add(each)
              await store.letGo(new Set(ready))
              trace.push(`home has ${ready.join()}`)
              break
            }
            case 8: {
              const which = pick(2) === 0 ? "shelf" : "storage"
              at.full[which] = !at.full[which]
              trace.push(`${which} ${at.full[which] ? "full" : "room"}`)
              break
            }
            default: {
              throw new Error("pick(9) is below 9")
            }
          }
        }
        // Killed in the middle of one thing more, or of none.
        const id = ids[pick(Math.max(1, ids.length))] ?? "none"
        const last = pick(5)
        if (last === 0) {
          const made = `b${String(page)}-last`
          void store.keep(at.bite(made), new Blob([made])).catch(() => null)
          said.set(made, new Set(["said-first"]))
          unsure.add(made)
        } else if (last === 1 && said.has(id) && !undone.has(id)) {
          void store
            .amend(id, { how: "last" }, at.clock.now() + HOLD_MS)
            .catch(() => null)
          said.get(id)?.add("last")
        } else if (last === 2 && said.has(id) && !undone.has(id)) {
          const undoing = store.undo(id).catch(() => null)
          unsure.add(id)
          // As below: a full phone writes it only once the audio is gone.
          if (at.full.shelf) await undoing
        } else if (last === 3) {
          const ready = store.ready().map((bite) => bite.id)
          for (const each of ready) home.add(each)
          const going = store.letGo(new Set(ready))
          // A full phone writes it only once they are gone (KS1's Tolerance).
          if (at.full.shelf) await going
        }
        for (let ticks = pick(12); ticks > 0; ticks--) await Promise.resolve()
        const share = draw()
        trace.push(`killed at ${share.toFixed(2)}, in ${String(last)} of ${id}`)
        await at.kill(share)
        if (pick(2) === 0) at.clock.pass(HOLD_MS + 1)
        at.full.shelf = false
        at.full.storage = pick(3) === 0
      }
    }
  }, 30_000)
})
