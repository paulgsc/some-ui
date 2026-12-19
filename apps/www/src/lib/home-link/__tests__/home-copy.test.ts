/**
 * Home's copy of a kind (HOME-STATE HS1, #4050): only what this phone lacks,
 * grow-only by id, within its bytes, and one read at a time.
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import type { Copy, Held, HomeCopy } from "@/lib/home-link/home-copy"
import {
  EMPTY_COPY,
  homeCopy,
  isHeld,
  withPage,
} from "@/lib/home-link/home-copy"
import type { Pairing } from "@/lib/home-link/model"
import type { Asked } from "@/lib/home-link/while-busy"

const rec = (id: string, at = 0, pad = ""): Held => ({ id, at, pad })

const SPEC = {
  takes: (r: Held): boolean => r.id !== "stays",
  own: (): ReadonlySet<string> => new Set(["mine"]),
  order: (r: Held): number => (typeof r.at === "number" ? r.at : 0),
  maxBytes: 10_000,
}

const ids = (c: Copy<number>): ReadonlyArray<string> => c.held.map((r) => r.id)

describe("withPage", () => {
  it("keeps only what this phone lacks and another phone's copy takes, once each", () => {
    const once = withPage(
      EMPTY_COPY,
      [rec("a"), rec("mine"), rec("stays"), rec("a")],
      1,
      SPEC
    )
    expect(ids(once)).toEqual(["a"])
    expect(once.through).toBe(1)
    expect(once.pairing).toBeNull()
  })

  it("never lets go of what it kept for a later answer that lacks it, in either order", () => {
    const x = [rec("x")]
    const y = [rec("y")]
    const xy = withPage(withPage(EMPTY_COPY, x, 1, SPEC), y, 2, SPEC)
    const yx = withPage(withPage(EMPTY_COPY, y, 2, SPEC), x, 1, SPEC)
    expect([...ids(xy)].sort()).toEqual(["x", "y"])
    expect([...ids(yx)].sort()).toEqual(["x", "y"])
    expect(withPage(xy, [], 2, SPEC)).toBe(xy)
  })

  it("lets go of what the phone came to hold itself", () => {
    const kept = withPage(EMPTY_COPY, [rec("a"), rec("b")], 1, SPEC)
    const own = { ...SPEC, own: (): ReadonlySet<string> => new Set(["a"]) }
    expect(ids(withPage(kept, [], 1, own))).toEqual(["b"])
  })

  it("lets the oldest go past its bytes, quickly, keeping the order of the rest", () => {
    const many = Array.from({ length: 20_000 }, (_, i) =>
      rec(`r${String(i)}`, i % 2 === 0 ? i : 40_000 - i, "x".repeat(40))
    )
    const started = performance.now()
    const kept = withPage(EMPTY_COPY, many, 1, { ...SPEC, maxBytes: 100_000 })
    expect(performance.now() - started).toBeLessThan(500)
    const bytes = kept.held.reduce(
      (n, r) => n + JSON.stringify(r).length + 1,
      0
    )
    expect(bytes).toBeLessThanOrEqual(100_000)
    const ats = kept.held.map((r) => Number(r.at))
    expect(Math.min(...ats)).toBeGreaterThan(
      Math.min(...many.map((r) => Number(r.at)))
    )
    // The rest stay in the order they came.
    const place = new Map(many.map((r, i) => [r.id, i]))
    const places = kept.held.map((r) => place.get(r.id) ?? -1)
    expect(places).toEqual([...places].sort((a, b) => a - b))
  })
})

describe("homeCopy", () => {
  /** Whether the app is in front, as the copy asks it. */
  const front = { now: true }
  /** The pairing the copy is under, and who listens for it to change. */
  const paired: { now: Pairing; listeners: Set<() => void> } = {
    now: { kind: "paired", id: "p1" },
    listeners: new Set(),
  }
  const pairAs = (now: Pairing): void => {
    paired.now = now
    for (const listener of [...paired.listeners]) listener()
  }
  /** A home answering each page from `pages`, held until `release`. */
  function slowHome(pages: ReadonlyArray<ReadonlyArray<Held>>): {
    ask: (page: number) => Promise<Asked>
    asked: Array<number>
    release: () => void
  } {
    const asked: Array<number> = []
    const waiting: Array<() => void> = []
    return {
      asked,
      ask: (page): Promise<Asked> => {
        asked.push(page)
        return new Promise((resolve) => {
          waiting.push(() =>
            resolve({
              kind: "answered",
              answer: {
                status: 200,
                body: JSON.stringify({ records: pages[page] ?? [] }),
              },
            })
          )
        })
      },
      release: (): void => {
        for (const go of waiting.splice(0)) go()
      },
    }
  }

  const copyOver = (
    home: ReturnType<typeof slowHome>,
    storage = inMemoryStorage()
  ): HomeCopy =>
    homeCopy<number, number>({
      ...SPEC,
      key: "copy",
      storage: () => storage,
      pages: (through) => (through === null ? [0, 1] : [1]),
      ask: home.ask,
      through: (page) => page,
      answer: z
        .object({ records: z.array(z.unknown()) })
        .transform((b): ReadonlyArray<Held> => b.records.filter(isHeld)),
      inFront: () => front.now,
      pairing: () => paired.now,
      watchPairing: (listener): (() => void) => {
        paired.listeners.add(listener)
        return (): void => {
          paired.listeners.delete(listener)
        }
      },
      readThrough: (v) => (typeof v === "number" ? v : null),
    })

  it("reads once for many asks at once, and once more after, page by page from where it left off", async () => {
    const home = slowHome([[rec("a")], [rec("b")]])
    const copy = copyOver(home)
    const done = Promise.all([copy.refresh(), copy.refresh(), copy.refresh()])
    for (let i = 0; i < 4; i += 1) {
      await Promise.resolve()
      home.release()
      await new Promise((r) => setTimeout(r, 0))
    }
    home.release()
    await done
    expect(home.asked).toEqual([0, 1, 1])
    expect(copy.held().map((r) => r.id)).toEqual(["a", "b"])
  })

  it("asks nothing with the app in the background, and stops a read before its next ask once the app goes there", async () => {
    const home = slowHome([[rec("a")], [rec("b")]])
    const copy = copyOver(home)
    front.now = false
    await copy.refresh()
    expect(home.asked).toEqual([])
    front.now = true
    const read = copy.refresh()
    await Promise.resolve()
    front.now = false
    home.release()
    await read
    expect(home.asked).toEqual([0])
    expect(copy.held().map((r) => r.id)).toEqual(["a"])
    front.now = true
  })

  it("waits for the pairing a read is asked before, and reads once it is known", async () => {
    pairAs({ kind: "reading" })
    const home = slowHome([[rec("a")], []])
    const copy = copyOver(home)
    const read = copy.refresh()
    await Promise.resolve()
    expect(home.asked).toEqual([])
    pairAs({ kind: "paired", id: "p1" })
    for (let i = 0; i < 3; i += 1) {
      await new Promise((r) => setTimeout(r, 0))
      home.release()
    }
    await read
    expect(copy.held().map((r) => r.id)).toEqual(["a"])
  })

  it("drops an answer heard after the pairing changed, and tells its readers of the change", async () => {
    pairAs({ kind: "paired", id: "p1" })
    const home = slowHome([[rec("a")], [rec("b")]])
    const copy = copyOver(home)
    let told = 0
    const stop = copy.subscribe(() => {
      told += 1
    })
    const read = copy.refresh()
    await new Promise((r) => setTimeout(r, 0))
    const before = told
    pairAs({ kind: "paired", id: "p2" })
    expect(told).toBeGreaterThan(before)
    home.release()
    await read
    stop()
    // Nothing of what came back was kept under the pairing it was asked by.
    pairAs({ kind: "paired", id: "p1" })
    expect(copy.held()).toEqual([])
  })

  it("keeps what it read for the next start", async () => {
    const storage = inMemoryStorage()
    const home = slowHome([[rec("a")], []])
    const read = copyOver(home, storage).refresh()
    for (let i = 0; i < 3; i += 1) {
      home.release()
      await new Promise((r) => setTimeout(r, 0))
    }
    await read
    expect(
      copyOver(slowHome([]), storage)
        .held()
        .map((r) => r.id)
    ).toEqual(["a"])
  })
})
