/**
 * Where a game bite is (`../lifecycle`, GWB19 #3718): every bite on the
 * phone reads as one place, and the store moves a bite only as the table
 * allows, over a generated walk of keeps, storage that refuses, Undo, a
 * hold running out, the clock stepping back, home's word, readers that
 * throw and timers that can't be set (#3733), and a kill up to nine ticks
 * into any call, even mid-keep.
 * A kill is a new store over the same storage and shelf, the old one's
 * writes stopped where they stood.
 *
 * GB2 (promise): every bite said is on this phone or on home, across any
 * kill or reload.
 * - Family: a kill at any tick of any call × storage and shelf refusing ×
 *   home's word × what the record or the keeping notes hold (an entry a
 *   newer build wrote) × a reader that throws when told, or a timer (the
 *   store's wake, its retry) that can't be set (GWB27, #3733) × the
 *   device's clock going back (GWB25, #3726) × a record an earlier build
 *   set aside whole (GWB26, #3731) × what a saved copy on the shelf holds
 *   beside a live note: that bite, another or none (another build's), or
 *   what the shelf won't read now (GWB29, #3769).
 * - Proof: this walk, whose table allows a loss only with its page, and
 *   only as `MOVES` documents it, with a newer build's entry read at a
 *   relaunch and checked copied aside and counted; `./late-saved.test.ts`,
 *   where the kill loses what storage had not saved (KS1); `./store.test.ts`'s
 *   "GB2", which holds the keeping notes too (copied aside, counted, and
 *   never written over when storage is too full to copy them, and a live
 *   note kept or brought back beside a saved copy that isn't its bite's or
 *   won't read, GWB29); KR1's harness over the store
 *   (`lib/__tests__/kept-records.test.ts`).
 * - Tolerance: a bite in memory only (queued for its keep's turn, or
 *   refused by the shelf, which the screen says closing the app loses), or
 *   in an earlier build's note whose audio never reached the shelf, is lost
 *   with its page; one storage refused is on the shelf and is not
 *   (GWB20, #3719); a bite noted on its way while storage refused the
 *   note, or killed before it saved it, is read off the clock again by a
 *   launch (GWB25); an answer given to a bite home already has, where a
 *   kill lost that and the shelf wouldn't be read since, is noted here and
 *   changes nothing there; a bite in a copy an earlier build set aside whole comes back
 *   only with its audio on the shelf, or once home holds it, so one undone
 *   with no mark of it anywhere (before Undo left one, C1826, or a bite
 *   held in memory, whose Undo writes none, still in a keeping notes copy)
 *   whose audio's removal was refused may come back (GWB26, #3731); a bite
 *   saved on the shelf that the record doesn't name and no copy set aside
 *   brings back shows on no screen while the shelf won't read its saved
 *   copy or audio (said to the log), its copy, audio and any set-aside
 *   note of it kept, and a live note too while the shelf won't read the
 *   copy at launch; or while this build can't read the copy as
 *   that bite and no note of it brings it back (another build's, say: said
 *   nowhere), its copy and audio kept (GWB29, #3769); keeping notes left
 *   as found at launch (they can't be read whole and copied aside, or the
 *   record can't be) keep their bites `keeping`, on the phone and not
 *   counted on screen, until a launch with room. A copy that is no list at
 *   all (a write cut short) keeps its bites in the copy, unread, and is
 *   said as part of the record that can't be read. An undone bite's audio
 *   may stay on the phone, named by nothing (the shelf refused it, said to
 *   the log; a kill before it went; a bite held in memory only), though
 *   the screen says nothing was kept.
 */
import { fakeClock } from "@/test-support/fake-clock"
import type { KeyedStorage } from "@some-ui/core-utils"
import { unitIntervalsBySeed } from "@some-ui/core-utils"
import type { KeptBite } from "@some-ui/game-week"
import { FOREIGN_FAILURE_TAG } from "@some-ui/intent-kit"
import type { MemoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import { memoryStorage } from "@some-ui/vite-config/vitest/memory-storage"
import type { TakeShelf } from "@some-ui/voice-capture"
import { ShelfFullError } from "@some-ui/voice-capture"
import { memoryShelf } from "@some-ui/voice-capture/testing"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { BitePlace } from "@/lib/game-bites/lifecycle"
import {
  forbiddenMoves,
  mayMove,
  MOVES,
  placesOf,
} from "@/lib/game-bites/lifecycle"
import { isReady } from "@/lib/game-bites/model"
import type { GameBites } from "@/lib/game-bites/runtime"
import { createGameBites } from "@/lib/game-bites/runtime"

const T0 = Date.UTC(2026, 11, 7, 21)
/** Where the store keeps its record (`../runtime`). */
const RECORD = "some-ui:game-bites"
/** Where it notes a bite whose audio is being written (`../runtime`). */
const NOTES = "some-ui:game-bites.keeping"
const HOLD_MS = 5_000
/** How long a bite may be held back: over already, or past the next try. */
const HOLDS = [0, HOLD_MS, 2 * HOLD_MS, 12 * HOLD_MS]

const bite = (id: string, holdUntil: number): KeptBite => ({
  id,
  gameId: "401772981",
  at: new Date(T0).toISOString(),
  contentType: "audio/webm",
  durationMs: 4_000,
  fields: { how: "said-first", strip: "", watching: "1" },
  holdUntil,
})

/** Lets a new page read its stores: the device's shelf answers within a tick. */
async function settle(): Promise<void> {
  for (let tick = 0; tick < 200; tick++) await Promise.resolve()
}

/** A whole number below `n`, seeded, so a failing walk can be run again. */
function random(seed: number): (n: number) => number {
  const draw = unitIntervalsBySeed(seed)
  return (n) => Math.floor(draw() * n)
}

type PagePorts = {
  readonly storage: KeyedStorage
  readonly shelf: TakeShelf
  readonly kill: () => void
}

/** The device: storage and a shelf that outlive a page, and can refuse a write. */
function device(): {
  readonly storage: MemoryStorage
  readonly audio: Map<string, Blob>
  /** What sits beside each on the shelf (KS1). */
  readonly entries: Map<string, object>
  shelfFull: boolean
  /** Every key the shelf refused for want of room, while its page lived. */
  readonly refused: Set<string>
  /** Room for a keeping note, none for the record (a write the size of it). */
  recordRefused: boolean
  /** The ports of one page load, dead once `kill` is called on them. */
  readonly page: () => PagePorts
} {
  const storage = memoryStorage()
  const audio = new Map<string, Blob>()
  const entries = new Map<string, object>()
  const onShelf = memoryShelf({ audio, entries })
  const phone = {
    storage,
    audio,
    entries,
    shelfFull: false,
    refused: new Set<string>(),
    recordRefused: false,
    page: (): PagePorts => {
      let alive = true
      // A dead page's call never comes back: its process is gone.
      const hang = <T>(): Promise<T> => new Promise<T>(() => undefined)
      return {
        kill: (): void => {
          alive = false
        },
        storage: {
          getItem: (key) => storage.getItem(key),
          setItem(key, value): void {
            if (!alive) throw new Error("the page is gone")
            if (phone.recordRefused && key === RECORD)
              throw new DOMException("full", "QuotaExceededError")
            storage.setItem(key, value)
          },
          removeItem(key): void {
            if (alive) storage.removeItem(key)
          },
        },
        shelf: {
          ...onShelf,
          put(id, ...put): Promise<void> {
            if (!alive) return hang()
            if (phone.shelfFull) {
              phone.refused.add(id)
              return Promise.reject(new ShelfFullError())
            }
            return onShelf.put(id, ...put)
          },
          // As full, it takes no note either.
          mark: (...mark) =>
            !alive
              ? hang()
              : phone.shelfFull
                ? Promise.reject(new ShelfFullError())
                : onShelf.mark(...mark),
          leave: (ids, left) =>
            !alive
              ? hang()
              : phone.shelfFull && left.length > 0
                ? Promise.reject(new ShelfFullError())
                : onShelf.leave(ids, left),
          listed: (ids) => (alive ? onShelf.listed(ids) : hang()),
          remove: (ids) => (alive ? onShelf.remove(ids) : hang()),
        },
      }
    },
  }
  return phone
}

type Walk = {
  readonly trace: Array<string>
  readonly problems: Array<string>
  /** Every move a bite made, as `from → to`. */
  readonly moves: ReadonlySet<string>
  /** Every move of a held bite's audio. */
  readonly audioMoves: ReadonlySet<string>
}

async function walk(seed: number, steps: number): Promise<Walk> {
  const pick = random(seed)
  const clock = fakeClock(T0)
  const phone = device()
  const trace: Array<string> = []
  const problems: Array<string> = []
  const moves = new Set<string>()
  const audioMoves = new Set<string>()
  const audioGone = new Set<string>()
  /** Every bite the walk said, and those gone from every store for good. */
  const said = new Set<string>()
  const gone = new Set<string>()
  const undone = new Set<string>()
  let count = 0
  /** The id of an entry a newer build just wrote, until the relaunch reads it. */
  let malformed: string | null = null
  /** Which key that entry was written into. */
  let malformedIn = RECORD
  /** The bite noted beside it in the notes, whose audio is on the shelf. */
  let noted: string | null = null
  /** What the store counted as unread before that entry was written. */
  let unreadBefore = 0
  /** An earlier build just set the record aside whole, until the relaunch reads it. */
  let setAside = false

  /** Whether the store's readers throw when told, and its timers can't be set. */
  let readersThrow = false
  let wakeThrows = false

  type Page = { store: GameBites; kill: () => void; shown: () => void }
  const open = (): Page => {
    const { storage, shelf, kill } = phone.page()
    let visible: (hidden: boolean) => void = () => undefined
    const store = createGameBites({
      storage,
      shelf,
      now: clock.now,
      after: (ms, run): (() => void) => {
        if (wakeThrows) throw new Error("no timer to be had")
        return clock.after(ms, run)
      },
      onVisibility: (listener): (() => void) => {
        visible = listener
        return () => undefined
      },
    })
    // A reader that throws when told, as a screen's can (#3733).
    store.subscribe(() => {
      if (readersThrow) throw new Error("a reader failed")
    })
    return {
      store,
      kill,
      shown: (): void => {
        visible(false)
      },
    }
  }
  let page = open()

  /** Checks each move since `before`, and returns where every bite is now. */
  const check = (
    before: ReadonlyArray<BitePlace>,
    step: string,
    relaunch = false
  ): ReadonlyArray<BitePlace> => {
    const after = page.store.places()
    const goneAs = (id: string): "undone" | "lost" =>
      undone.has(id) ? "undone" : "lost"
    for (const move of forbiddenMoves(before, after, goneAs, relaunch))
      problems.push(`${step}: ${move}`)
    // A note is dropped only when its audio never reached the shelf.
    const placed = new Set(after.map(({ bite: { id } }) => id))
    for (const place of before)
      if (
        place.kind === "keeping" &&
        !placed.has(place.bite.id) &&
        phone.audio.has(place.bite.id)
      )
        problems.push(
          `${step}: ${place.bite.id} lost with its audio on the shelf`
        )
    // Every bite said is somewhere until it leaves for good, and never
    // comes back once it has.
    // Reaches what `forbiddenMoves` can't: a bite said and never placed.
    for (const id of said)
      if (!placed.has(id) && !gone.has(id)) {
        if (!relaunch && !undone.has(id))
          problems.push(`${step}: ${id} is in no store`)
        gone.add(id)
      } else if (placed.has(id) && gone.has(id))
        problems.push(`${step}: ${id} came back`)
    // What the store offers is the union read straight from its stores:
    // those on their way, and those held whose Undo is over (GWB30).
    const ready = page.store
      .ready()
      .map(({ id }) => id)
      .sort()
    const going = after
      .flatMap(({ kind, bite: each }) =>
        kind === "on-its-way" ||
        (["unkept", "parked", "keeping"].includes(kind) && isReady(each))
          ? [each.id]
          : []
      )
      .sort()
    if (ready.join() !== going.join())
      problems.push(
        `${step}: ready ${ready.join()} ≠ on its way ${going.join()}`
      )
    const count = (kind: BitePlace["kind"]): number =>
      after.filter((place) => place.kind === kind).length
    const keeping = count("keeping")
    // Held bites read unkept or parked, or keeping while a try writes them.
    for (const [kind, held] of [
      ["unkept", page.store.unkept()],
      ["parked", page.store.parked()],
    ] as const)
      if (held > count(kind) + keeping)
        problems.push(
          `${step}: ${String(held)} held as ${kind}, ${String(count(kind))} ${kind}, ${String(keeping)} keeping`
        )
    // A parked bite is on the shelf, its audio beside it (GWB20).
    for (const place of after)
      if (
        place.kind === "parked" &&
        !(
          phone.audio.has(place.bite.id) &&
          (phone.entries.has(place.bite.id) ||
            phone.audio.has(`parked:${place.bite.id}`))
        )
      )
        problems.push(`${step}: ${place.bite.id} is parked off the shelf`)
    const now = new Map(after.map((place) => [place.bite.id, place]))
    for (const place of before) {
      const next = now.get(place.bite.id)
      const to = next?.kind ?? goneAs(place.bite.id)
      if (to !== place.kind) moves.add(`${place.kind} → ${to}`)
      else if (
        place.kind === "home-holds" &&
        next?.kind === "home-holds" &&
        place.audio !== next.audio
      )
        audioMoves.add(`${place.audio} → ${next.audio}`)
    }
    // Audio let go never comes back, across any number of relaunches.
    for (const place of after)
      if (place.kind === "home-holds" && place.audio === "gone")
        audioGone.add(place.bite.id)
      else if (place.kind === "home-holds" && place.audio === "here")
        if (audioGone.has(place.bite.id))
          problems.push(`${step}: ${place.bite.id}'s audio came back`)
    // Kept and not yet held by home: its audio is on the shelf.
    for (const place of after)
      if (
        (place.kind === "held-back" || place.kind === "on-its-way") &&
        !phone.audio.has(place.bite.id)
      )
        problems.push(
          `${step}: ${place.bite.id} is ${place.kind} with no audio`
        )
    return after
  }

  /** Watches every tick for `ticks`, so a move inside one call is seen as it happens. */
  const watch = async (
    from: ReadonlyArray<BitePlace>,
    ticks: number,
    step: string,
    relaunch = false
  ): Promise<ReadonlyArray<BitePlace>> => {
    let was = from
    for (let tick = 0; tick < ticks; tick++) {
      await Promise.resolve()
      was = check(was, `${step} (tick ${String(tick)})`, relaunch)
    }
    return was
  }

  for (let n = 0; n < steps; n++) {
    const before = page.store.places()
    const ids = before.map(({ bite: { id } }) => id)
    const some = (): string | undefined =>
      ids.length === 0 ? undefined : ids[pick(ids.length)]
    let step: string
    switch (pick(15)) {
      case 0:
      case 1: {
        // One bite, or two said back to back, the second queued behind the
        // first's keep.
        const ids = Array.from({ length: 1 + pick(2) }, () => {
          count += 1
          return `b${String(count)}`
        })
        step = `keep ${ids.join(", ")}`
        for (const id of ids) {
          // Handed over: queued at once, so somewhere from here on.
          said.add(id)
          const keptOn = page
          keptOn.store
            .keep(
              bite(id, clock.now() + (HOLDS[pick(HOLDS.length)] ?? HOLD_MS)),
              new Blob([id])
            )
            .catch(() => {
              // A keep refused saves the bite on the shelf when it can, so
              // it fails only when the shelf refused it room: never because
              // a reader or a timer threw after its record was written (#3733).
              if (keptOn === page && !phone.refused.has(id))
                problems.push(
                  `${step}: ${id}'s keep failed with room on the shelf`
                )
            })
        }
        break
      }
      case 2: {
        const id = some()
        step = `undo ${String(id)}`
        // Asked for now: the record may drop it a tick before the call
        // returns. A refused Undo leaves the bite where it was.
        if (id !== undefined) {
          undone.add(id)
          page.store.undo(id).then(
            (outcome) => {
              if (outcome !== "on-its-way") return
              undone.delete(id)
              // Answered too late: still placed, never let go.
              if (gone.has(id))
                problems.push(`${step}: ${id} answered on its way, but gone`)
            },
            () => {
              undone.delete(id)
            }
          )
        }
        break
      }
      case 3: {
        const id = some()
        step = `release ${String(id)}`
        if (id !== undefined) page.store.release(id).catch(() => undefined)
        break
      }
      case 4: {
        // Past a hold, and sometimes past the store's next try (30 s).
        const ms = [HOLD_MS, 2 * HOLD_MS, 35_000][pick(3)] ?? 0
        step = `${String(ms)} ms pass`
        clock.pass(ms)
        break
      }
      case 5: {
        const ready = page.store.ready().map(({ id }) => id)
        const holds = new Set(ready.filter(() => pick(2) === 0))
        step = `home holds ${[...holds].join(",")}`
        void page.store.letGo(holds)
        break
      }
      case 6: {
        phone.storage.full = !phone.storage.full
        step = `storage ${phone.storage.full ? "full" : "room"}`
        break
      }
      case 7: {
        phone.shelfFull = !phone.shelfFull
        step = `shelf ${phone.shelfFull ? "full" : "room"}`
        break
      }
      case 8: {
        step = "the page comes back"
        page.shown()
        break
      }
      case 9: {
        // The device's clock steps back, as a phone's can.
        step = "the clock goes back"
        clock.pass(-2 * HOLD_MS)
        break
      }
      case 10: {
        // A newer build wrote an entry this one can't read, in the record
        // or in the keeping notes, and this build opens next: a relaunch,
        // below. In the notes it sits beside a bite noted with its audio on
        // the shelf, which recovery must not lose.
        const into = pick(2) === 0 ? RECORD : NOTES
        const raw = phone.storage.map.get(into)
        const entries: unknown = raw === undefined ? [] : JSON.parse(raw)
        if (Array.isArray(entries)) {
          unreadBefore = page.store.unread().bites
          malformed = `bad${String(n)}`
          malformedIn = into
          const beside: Array<unknown> = []
          if (into === NOTES) {
            count += 1
            const id = `b${String(count)}`
            said.add(id)
            beside.push(bite(id, clock.now() + HOLD_MS))
            // Or its audio never got there, and the note names nothing.
            if (pick(4) > 0) {
              noted = id
              phone.audio.set(id, new Blob([id]))
            }
          }
          phone.storage.map.set(
            into,
            JSON.stringify([...entries, ...beside, { id: malformed }])
          )
        }
        step = `a newer build's entry in the ${into === RECORD ? "record" : "notes"}`
        break
      }
      case 11: {
        phone.recordRefused = !phone.recordRefused
        step = `the record ${phone.recordRefused ? "refused" : "taken"}`
        break
      }
      case 12: {
        readersThrow = !readersThrow
        step = `readers ${readersThrow ? "throw" : "listen"}`
        break
      }
      case 13: {
        wakeThrows = !wakeThrows
        step = `timers ${wakeThrows ? "can't be set" : "can be set"}`
        break
      }
      case 14: {
        // An earlier build (before GWB21) set the whole record aside and
        // started empty, and this build opens next: a relaunch, below. Its
        // bites come back, and none it marked undone (GWB26, #3731).
        const raw = phone.storage.map.get(RECORD)
        if (raw !== undefined) {
          let slot = 1
          while (phone.storage.map.has(`${RECORD}.unreadable.${String(slot)}`))
            slot += 1
          phone.storage.map.set(`${RECORD}.unreadable.${String(slot)}`, raw)
          phone.storage.map.delete(RECORD)
          setAside = true
        }
        step = "an earlier build set the record aside whole"
        break
      }
      default: {
        throw new Error("pick(15) is below 15")
      }
    }
    const label = `${String(n)} ${step}`
    // A third of the time the page dies before the call is done.
    if (malformed !== null || setAside || pick(3) === 0) {
      // Straight to the new page when storage was changed under the old one.
      const ticks = malformed === null && !setAside ? pick(10) : 0
      setAside = false
      const watched = await watch(before, ticks, `${label}, before a kill`)
      // The page ran on while the watch returned: seen at the kill itself.
      // Not when a newer build's entry was just written: the old page's
      // read would copy it aside, which is the new page's work to do.
      let mid = watched
      if (malformed === null) {
        check(watched, `${label}, at the kill`)
        mid = page.store.places()
      }
      trace.push(`${step}, killed after ${String(ticks)} ticks`)
      page.kill()
      page = open()
      if (malformed !== null && pick(2) === 0) {
        // Killed again partway through the new page's recovery of it,
        // before it has settled, and another opened.
        const again = pick(10)
        for (let tick = 0; tick < again; tick++) await Promise.resolve()
        trace.push(`killed again after ${String(again)} ticks of recovery`)
        page.kill()
        page = open()
      }
      // The new page reads what was saved on the shelf before it says where
      // each bite is (the device's shelf answers within a tick); a bite
      // saved there was never gone.
      await settle()
      check(mid, `${label} (relaunch)`, true)
      // The new page's recovery is the kill's too: a note whose audio never
      // reached the shelf is dropped there.
      await watch(page.store.places(), 20, `${label} (after the kill)`, true)
      // The bite noted beside a newer build's entry is somewhere once the
      // new page has recovered: never lost while its audio is on the shelf.
      if (noted !== null) {
        const id = noted
        if (!page.store.places().some(({ bite: { id: at } }) => at === id))
          problems.push(`${label}: ${id}, noted with its audio, is lost`)
        noted = null
      }
      if (malformed !== null) {
        // Copied aside whole and counted; or, with storage full, left where
        // it was written, untouched. Never dropped.
        const id = malformed
        const copied = [...phone.storage.map].some(
          ([key, value]) =>
            key.startsWith(`${malformedIn}.unreadable.`) && value.includes(id)
        )
        // Left only when storage takes nothing new, and so can't copy it.
        const left =
          phone.storage.full &&
          phone.storage.map.get(malformedIn)?.includes(id) === true
        // Counted: one more than before it was written.
        if (!(copied || left) || page.store.unread().bites <= unreadBefore)
          problems.push(`${label}: ${id} is dropped, or not counted`)
        malformed = null
      }
    } else {
      trace.push(step)
      await watch(before, 20, label)
    }
  }
  return { trace, problems, moves, audioMoves }
}

describe("where a game bite is", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("is one place for each bite, the record's first", () => {
    const kept = { ...bite("b1", T0), wentAt: T0 }
    const places = placesOf({
      record: [kept, { ...bite("b2", T0), homeSince: T0 }],
      keeping: [kept, bite("b3", T0)],
      parked: [bite("b4", T0), bite("b6", T0)],
      unkept: [bite("b3", T0), bite("b4", T0)],
      queued: [bite("b4", T0), bite("b5", T0)],
      shelved: new Set(["b1", "b3"]),
    })
    expect(places.map(({ kind, bite: { id } }) => `${id} ${kind}`)).toEqual([
      "b1 on-its-way",
      "b2 home-holds",
      "b3 keeping",
      "b4 parked",
      "b6 parked",
      "b5 queued",
    ])
  })

  it("says where a bite home holds has its audio, once the shelf is read", () => {
    const held = { ...bite("b1", T0), homeSince: T0 }
    const at = (shelved: ReadonlySet<string> | null): string | undefined => {
      const place = placesOf({
        record: [held],
        keeping: [],
        parked: [],
        unkept: [],
        queued: [],
        shelved,
      }).at(0)
      return place?.kind === "home-holds" ? place.audio : place?.kind
    }
    expect(at(null)).toBe("unread")
    expect(at(new Set(["b1"]))).toBe("here")
    expect(at(new Set())).toBe("gone")
  })

  it("never moves a bite on its way back, whatever the clock does, and loses one only with its page", () => {
    // Noted on its way, it stays so (GWB25, #3726); only a note storage
    // refused, its page gone, is read off the clock again.
    expect(mayMove("on-its-way", "held-back")).toBe(false)
    expect(mayMove("on-its-way", "held-back", true)).toBe(true)
    // A bite is lost only with its page, never on a live one, and never
    // once it is saved on the shelf (GWB20).
    expect(mayMove("unkept", "lost")).toBe(false)
    expect(mayMove("unkept", "lost", true)).toBe(true)
    expect(mayMove("parked", "lost", true)).toBe(false)
    // One home holds stays so while the page lives (GWB30).
    expect(mayMove("home-holds", "parked")).toBe(false)
    expect(mayMove("home-holds", "lost")).toBe(false)
  })

  it("moves every bite only as the table allows, over every walk", async () => {
    // The walk's own refusals are reported some 11,000 times: read here, since
    // printing them took about as long as walking (#4002). Any other line, or
    // cause, fails.
    const refusals = new Set([
      "a reader failed",
      "no timer to be had",
      "game bite not changed: storage would not keep it",
      new ShelfFullError().message,
    ])
    const unexpected: Array<unknown> = []
    vi.spyOn(console, "error").mockImplementation((tag, said, cause) => {
      const ours = cause instanceof Error && refusals.has(cause.message)
      if (tag !== FOREIGN_FAILURE_TAG || !ours)
        unexpected.push([tag, said, cause])
    })
    const seen = new Set<string>()
    const seenAudio = new Set<string>()
    for (let seed = 1; seed <= 300; seed++) {
      const { trace, problems, moves, audioMoves } = await walk(seed, 40)
      expect(problems, `seed ${String(seed)}: ${trace.join(" · ")}`).toEqual([])
      for (const move of moves) seen.add(move)
      for (const move of audioMoves) seenAudio.add(move)
    }
    // The walks reach every move the table allows, so none passes unread.
    const allowed = Object.entries(MOVES).flatMap(([from, tos]) =>
      tos.map((to) => `${from} → ${to}`)
    )
    // Needs the clock back too: about one walk in two thousand reaches it.
    seen.add("home-holds → held-back")
    expect(allowed.filter((move) => !seen.has(move))).toEqual([])
    // The shelf is read as the page opens, before the walk looks.
    expect([...seenAudio]).toEqual(["here → gone"])
    expect(unexpected).toEqual([])
  })
})
