/**
 * @vitest-environment node
 *
 * KS1 over random orders: takes said, said again, set aside, sent, let go and
 * gone home, one thing begun while another is under way, on a phone with room
 * or full, the app killed at any point with its list as it was at any write
 * since it opened, and the shelf with what it had finished. What the next
 * start shows is what the person last saw, but where KS1's Tolerance says.
 */
import { unitIntervalsBySeed } from "@some-ui/core-utils"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { TakeShelf } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { afterEach, expect, it, vi } from "vitest"

import { letGoNoted } from "@/lib/sound-let-go"

import type { Item, LeavingStore } from "./leaving-store"
import { leavingStore } from "./leaving-store"

const KEY = "test:walk"
const SEEDS = 1_500

afterEach(() => {
  vi.unstubAllGlobals()
})

type Seen = { readonly standing: string; readonly waits: boolean }

const ticks = async (many: number): Promise<void> => {
  for (let tick = 0; tick < many; tick++) await Promise.resolve()
}
const settled = (): Promise<void> => ticks(400)

/** `isFailing`: the shelf refuses one thing in eight, changing nothing. */
async function walk(seed: number, isFailing = false): Promise<void> {
  const draw = unitIntervalsBySeed(seed)
  const pick = (below: number): number => Math.floor(draw() * below)
  const trace: Array<string> = []

  const storage = memoryStorage()
  let most = Number.POSITIVE_INFINITY
  let saves: Array<ReadonlyMap<string, string>> = [new Map()]
  const size = (): number =>
    [...storage.map].reduce((sum, [k, v]) => sum + k.length + v.length, 0)
  let page = { alive: true }
  const shelf = memoryShelf()
  /** The writes the shelf was asked for and hasn't done. */
  let waiting = new Set<{ readonly ids: ReadonlyArray<string> }>()

  /** The page's own view of the phone, dead once it is killed. */
  const open = (): LeavingStore => {
    const mine = page
    vi.stubGlobal("window", {
      localStorage: {
        getItem: storage.getItem,
        setItem: (key: string, value: string): void => {
          if (!mine.alive) throw new Error("the page is gone")
          const was = storage.getItem(key)?.length ?? -key.length
          if (size() - was + value.length > most)
            throw new DOMException("full", "QuotaExceededError")
          storage.setItem(key, value)
          saves.push(new Map(storage.map))
        },
        removeItem: storage.removeItem,
      },
    })
    // One at a time and in order, each a few ticks, as a database's are; what
    // a kill finds unfinished never happened.
    let last: Promise<unknown> = Promise.resolve()
    const inTurn =
      <A extends Array<unknown>, R>(
        act: (...of: A) => Promise<R>,
        writes: (...of: A) => ReadonlyArray<string> = () => []
      ) =>
      (...of: A): Promise<R> => {
        const mineToDo = { ids: writes(...of) }
        waiting.add(mineToDo)
        const run = last.then(async () => {
          await ticks(pick(4))
          if (!mine.alive) return new Promise<R>(() => undefined)
          waiting.delete(mineToDo)
          if (isFailing && pick(8) === 0) throw new Error("idb")
          return act(...of)
        })
        // Ignored: whoever asked hears it; the next only waits for its end.
        last = run.catch(() => undefined)
        return run
      }
    const all = (ids: ReadonlyArray<string>): ReadonlyArray<string> => ids
    const db: TakeShelf = {
      // It looks for room in one turn and writes in another.
      put: async (...of): Promise<void> => {
        const asked = { ids: [of[0]] }
        waiting.add(asked)
        await inTurn(() => Promise.resolve())()
        waiting.delete(asked)
        await inTurn(shelf.put, (id) => [id])(...of)
      },
      get: inTurn(shelf.get),
      remove: inTurn(shelf.remove, all),
      ids: inTurn(shelf.ids),
      note: inTurn(shelf.note, (id) => [id]),
      mark: inTurn(shelf.mark, (id) => [id]),
      leave: inTurn(shelf.leave, all),
      unlisted: inTurn(shelf.unlisted),
      listed: inTurn(shelf.listed),
    }
    const noted = letGoNoted(() => window.localStorage, KEY, db)
    return leavingStore(
      KEY,
      () => noted,
      () => db
    )
  }

  /** Ends the page, its list back as it was at any write since it opened. */
  const kill = (): void => {
    page.alive = false
    page = { alive: true }
    waiting = new Set()
    const back = saves[pick(saves.length)] ?? new Map<string, string>()
    storage.map.clear()
    for (const [key, value] of back) storage.map.set(key, value)
    saves = [new Map(storage.map)]
  }

  const seen = (item: Item): Seen => ({
    standing: item.standing ?? "current",
    waits: item.waits === true,
  })
  /** What a start may show of each take: what was last seen, or more. */
  let may = new Map<string, Array<Seen>>()
  /** Each take as it was seen since the page opened. */
  let trail = new Map<string, Array<Seen>>()
  const gone = new Set<string>()
  /** Let go once home held it, or whose going was cut short: may be back. */
  const maybe = new Set<string>()
  const home = new Set<string>()
  let said = 0

  for (let start = 0; start < 4; start++) {
    const label = (): string => `seed ${String(seed)}: ${trace.join(" · ")}`
    // The app killed as it opens, before its start is done, once or more.
    while (pick(3) === 0) {
      void open()
        .open()
        .catch(() => undefined)
      await ticks(pick(90))
      kill()
      trace.push("KILL in a start")
      // What it had begun ends here, before the next page has the storage.
      await settled()
    }
    const on = open()
    let isRead = false
    while (!isRead)
      isRead = await on.open().then(
        () => true,
        () => false
      )
    await settled()
    const sounds = new Set(await shelf.ids())
    const now = on.read()
    if (isFailing) {
      const shown = new Set(now.map(({ id }) => id))
      for (const id of sounds)
        if (!id.includes(":") && !gone.has(id))
          expect(shown.has(id), `${id} is shown, ${label()}`).toBe(true)
    } else {
      for (const item of now) {
        const { id } = item
        expect(
          gone.has(id) && !maybe.has(id),
          `${id} is back, ${label()}`
        ).toBe(false)
        const allowed = may.get(id)
        // One let go says no more of itself: back, it may be as it once was.
        if (allowed !== undefined && !gone.has(id))
          // Each half of it, since the list and the shelf may each have one.
          for (const half of ["standing", "waits"] as const)
            expect(
              allowed.map((each) => each[half]),
              `${id}'s ${half}, ${label()}`
            ).toContain(seen(item)[half])
        expect(sounds.has(id), `${id} says where it is, ${label()}`).toBe(
          item.onHome !== true
        )
        if (item.onHome === true)
          expect(home.has(id), `${id} is home's, ${label()}`).toBe(true)
      }
      for (const id of may.keys())
        if (!gone.has(id))
          expect(
            now.map((item) => item.id),
            `${id} is shown, ${label()}`
          ).toContain(id)
    }
    may = new Map(now.map((item) => [item.id, [seen(item)]]))
    trail = new Map(now.map((item) => [item.id, [seen(item)]]))
    for (const { id } of now) gone.delete(id)
    maybe.clear()
    trace.push(`START ${now.map((i) => `${i.id}:${seen(i).standing}`).join()}`)

    /** Takes whose entry a start has cleared: a kill may lose what is done. */
    const bare = async (id: string): Promise<boolean> =>
      !(await shelf.unlisted()).some(
        ({ id: at }) =>
          at === id || (at.startsWith("on-home:") && at.endsWith(`:${id}`))
      )
    /** Notes what the screen shows after a change, and what a kill may leave. */
    const after = async (
      before: ReadonlyArray<Item>,
      isLosable: ReadonlySet<string>,
      /** One said over just now, which the later one's entry says. */
      over: string | null
    ): Promise<void> => {
      for (const item of on.read()) {
        const was = before.find(({ id }) => id === item.id)
        const shown = seen(item)
        const old = may.get(item.id) ?? []
        if (was !== undefined && isSame(seen(was), shown)) {
          if (old.length === 0) may.set(item.id, [shown])
          continue
        }
        trail.set(item.id, [...(trail.get(item.id) ?? []), shown])
        const isAtRisk = isLosable.has(item.id) || (await bare(item.id))
        // Its Send, say, but not that it was said over.
        const olds =
          item.id === over
            ? old.map((each) => ({ ...each, standing: shown.standing }))
            : old
        may.set(item.id, isAtRisk ? [...olds, shown] : [shown])
      }
    }

    /** Takes home was just said to hold, whose audio is on its way out. */
    let leaving: ReadonlyArray<string> = []
    const isCut = pick(2) === 0
    for (let n = 0; n < 9; n++) {
      const before = on.read()
      // As often as not, one that is leaving: its two entries are apart then.
      const near = before.filter(({ id }) => leaving.includes(id))
      const among = near.length > 0 && pick(2) === 0 ? near : before
      const one = among.at(pick(Math.max(1, among.length)))
      const losable = new Set<string>()
      let saidOver: string | null = null
      for (const { id } of before) if (await bare(id)) losable.add(id)
      // Half the pages end on a pass and a change to what it takes, with the
      // kill close behind: where the copies of a take differ the most.
      const op =
        isCut && n === 7 ? 6 : isCut && n === 8 ? [2, 5][pick(2)] : pick(9)
      switch (op) {
        case 0:
        case 1: {
          const id = `t${String(said)}`
          const over =
            pick(2) === 0 &&
            one !== undefined &&
            one.standing === undefined &&
            one.waits !== true
              ? one.id
              : null
          const item: Item = {
            id,
            at: said,
            ...(over === null && pick(3) === 0 ? { waits: true } : {}),
          }
          said += 1
          const entry = { item, supersedes: over }
          const isKept = await on.say(entry).then(
            () => true,
            () => false
          )
          if (!isKept) break
          trace.push(`say ${id}${over === null ? "" : ` over ${over}`}`)
          // The later take's entry says it of the one before.
          saidOver = over
          break
        }
        case 2:
        case 3: {
          if (one === undefined) break
          const did = on.update((item) =>
            item.id === one.id && item.standing !== "set-aside"
              ? { ...item, standing: "set-aside" }
              : item
          )
          trace.push(`aside ${one.id} ${String(did)}`)
          break
        }
        case 4: {
          if (one?.waits !== true) break
          const did = on.update(({ waits, ...item }) =>
            item.id === one.id || waits !== true ? item : { ...item, waits }
          )
          trace.push(`send ${one.id} ${String(did)}`)
          break
        }
        case 5: {
          if (one === undefined) break
          const did = on.remove([one.id])
          trace.push(`let go ${one.id} ${String(did)}`)
          if (did) {
            gone.add(one.id)
            // Home has it, so a list saved before this shows it as home's.
            if (home.has(one.id)) maybe.add(one.id)
          }
          break
        }
        case 6: {
          const held = before.filter(() => pick(2) === 0).map(({ id }) => id)
          for (const id of held) home.add(id)
          leaving = held
          // Home holds them, or deleted them for good.
          const why = pick(4) === 0 ? "letGoDeleted" : "letGo"
          void on[why](new Set(held)).catch(() => undefined)
          trace.push(`home has ${held.join()}`)
          break
        }
        case 7: {
          most =
            most === Number.POSITIVE_INFINITY
              ? size() + pick(120)
              : Number.POSITIVE_INFINITY
          trace.push(most === Number.POSITIVE_INFINITY ? "room" : "full")
          break
        }
        case 8: {
          // The same page looks again, as it does when it comes back.
          void on.open().catch(() => undefined)
          trace.push("look again")
          break
        }
        default: {
          throw new Error("pick(9) is below 9")
        }
      }
      await after(before, losable, saidOver)
      if (isCut && n >= 7) await ticks(pick(n === 7 ? 8 : 40))
      else if (pick(3) === 0) await settled()
      else await ticks(pick(30))
    }
    // What was begun has reached the shelf, or the kill cuts it short.
    if (!isCut) await settled()
    page.alive = false
    // KS1's Tolerance: a change is written beside its audio after it is shown.
    // One written there stands, though its mark's own entry is still to be.
    const undone = new Set([...waiting].flatMap(({ ids }) => ids))
    const noted = new Set((await shelf.unlisted()).map(({ id }) => id))
    for (const at of undone) {
      const id = at.slice(at.lastIndexOf(":") + 1)
      if (gone.has(id)) maybe.add(id)
      if (at === id || !noted.has(id) || undone.has(id))
        may.set(id, trail.get(id) ?? [])
    }
    trace.push(`KILL ${isCut ? "cut " : ""}${String(saves.length)}`)
    kill()
    most = Number.POSITIVE_INFINITY
    await settled()
  }
}

const isSame = (a: Seen, b: Seen): boolean =>
  a.standing === b.standing && a.waits === b.waits

it("shows at each start what was last seen, over random orders and kills", async () => {
  for (let seed = 1; seed <= SEEDS; seed++) await walk(seed)
}, 60_000)

it("never hides a take whose audio is here, whatever the shelf refuses", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  for (let seed = 1; seed <= SEEDS / 3; seed++) await walk(seed, true)
}, 60_000)
