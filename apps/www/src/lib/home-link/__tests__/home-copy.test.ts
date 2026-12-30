/**
 * Home's copy of a kind (HOME-STATE HS1, #4050): only what this phone lacks,
 * grow-only by id, within its bytes, and one read at a time.
 */
import { inMemoryStorage } from "@some-ui/core-utils"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"
import { z } from "zod"

import type { Copy, Held, HomeCopy } from "@/lib/home-link/home-copy"
import {
  docView,
  EMPTY_COPY,
  homeCopy,
  isHeld,
  withAnswer,
  withPage,
} from "@/lib/home-link/home-copy"
import type { Pairing } from "@/lib/home-link/model"
import type { Asked } from "@/lib/home-link/while-busy"
import { FRESH_MS } from "@/lib/pull-refresh/policy"

const rec = (id: string, at = 0, pad = ""): Held => ({ id, at, pad })

const SPEC = {
  takes: (r: Held): boolean => r.id !== "stays",
  own: (): ReadonlySet<string> => new Set(["mine"]),
  order: (r: Held): number => (typeof r.at === "number" ? r.at : 0),
  maxBytes: 10_000,
}

const ids = (c: Copy<unknown>): ReadonlyArray<string> => c.held.map((r) => r.id)

describe("a kind that keeps only its newest whole", () => {
  const short = {
    ...SPEC,
    keyOf: (r: Held): string => r.id,
    onPage: (page: string, key: string): boolean => key.startsWith(page),
    same: (): boolean => true,
    shorter: {
      whole: 2,
      line: ({ pad: _pad, ...line }: Held): Held => line,
    },
  }
  const wholeIn = (c: Copy<unknown>): ReadonlyArray<string> =>
    c.held.filter((r) => Object.hasOwn(r, "pad")).map((r) => r.id)

  it("keeps a line of each older one, whichever order they come in, and nothing moves at the same answer", () => {
    const answer = [rec("b", 2), rec("a", 1), rec("d", 4), rec("c", 3)]
    const once = withAnswer(EMPTY_COPY, "", answer, {}, short)
    expect(ids(once)).toEqual(["b", "a", "d", "c"])
    expect(wholeIn(once)).toEqual(["d", "c"])
    expect(withAnswer(once, "", answer, {}, short)).toBe(once)
    // A newer one makes the oldest whole one a line; one gone gives it back.
    const newer = withAnswer(once, "", [...answer, rec("e", 5)], {}, short)
    expect(wholeIn(newer)).toEqual(["d", "e"])
    expect(wholeIn(withAnswer(newer, "", answer, {}, short))).toEqual([
      "d",
      "c",
    ])
  })

  it("says it lacks some only while home gives more than its bytes hold", () => {
    const answer = Array.from({ length: 9 }, (_, i) =>
      rec(`a${String(i)}`, i, "x".repeat(50))
    )
    const small = { ...short, maxBytes: 200 }
    const full = withAnswer(EMPTY_COPY, "a", answer, {}, small)
    expect(full.held.length).toBeLessThan(answer.length)
    expect(full.past).toBe(true)
    expect(
      withAnswer(full, "a", answer.slice(0, 2), {}, small).past
    ).toBeUndefined()
    // Another page's answer doesn't unsay it.
    expect(withAnswer(full, "b", [], {}, small).past).toBe(true)
  })
})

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

/** A doc's copy (HS3): home's answer is its state (C2532). */
describe("withAnswer and docView", () => {
  /** Home's record of `kind/id`, at version `v`. */
  const doc = (id: string, v: string, at = 0): Held => ({ id, v, at })
  const DOC = {
    takes: (r: Held): boolean => r.v !== "stays",
    keyOf: (r: Held): string => r.id,
    onPage: (page: string, key: string): boolean => key.startsWith(page),
    same: (r: Held, asIs: string): boolean => r.v === asIs,
    order: SPEC.order,
    maxBytes: 10_000,
  }
  const mine = (id: string, v: string): { id: string; v: string } => ({ id, v })
  const view = (
    own: ReadonlyArray<{ id: string; v: string }>,
    copy: Copy<null>,
    left: ReadonlyArray<string> = []
  ): ReadonlyArray<string> => {
    const shown = docView(own, copy, {
      keyOf: DOC.keyOf,
      ownKey: (o) => o.id,
      asIs: (o) => o.v,
      left: (r) => left.includes(r.id),
    })
    return [
      ...shown.own.map((o) => `mine:${o.id}@${o.v}`),
      ...shown.home.map((r) => `home:${r.id}@${String(r.v)}`),
    ]
  }

  it("follows home's version of what the phone sent and hasn't changed, and never one of its own edits", () => {
    const copy = withAnswer(
      EMPTY_COPY,
      "a",
      [doc("a1", "2"), doc("a2", "1"), doc("a3", "9")],
      // a3 was edited and not sent when home was asked, so isn't here.
      { a1: "1", a2: "1" },
      DOC
    )
    expect(
      view([mine("a1", "1"), mine("a2", "1"), mine("a3", "8")], copy)
    ).toEqual(["mine:a2@1", "mine:a3@8", "home:a1@2"])
    // Edited since: the phone's own again, until home answers once more.
    expect(view([mine("a1", "3")], copy)).toContain("mine:a1@3")
    expect(view([mine("a1", "3")], copy)).not.toContain("home:a1@2")
  })

  it("lets go of what home no longer holds, page by page", () => {
    const both = withAnswer(
      withAnswer(EMPTY_COPY, "a", [doc("a1", "1")], {}, DOC),
      "b",
      [doc("b1", "1")],
      {},
      DOC
    )
    expect(view([], both)).toEqual(["home:a1@1", "home:b1@1"])
    const gone = withAnswer(both, "a", [], { a2: "1", b2: "1" }, DOC)
    expect(view([mine("a2", "1"), mine("b2", "1")], gone)).toEqual([
      "mine:b2@1",
      "home:b1@1",
    ])
    expect(withAnswer(gone, "a", [], { a2: "1" }, DOC)).toBe(gone)
  })

  it("is the same copy where an answer moves nothing, whichever page it is to", () => {
    const pages = [
      ["a", [doc("a1", "1"), doc("a2", "1")]],
      ["b", [doc("b1", "1")]],
    ] as const
    const read = (from: Copy<null>): Copy<null> =>
      pages.reduce<Copy<null>>(
        (copy, [page, answer]) => withAnswer(copy, page, answer, {}, DOC),
        from
      )
    const once = read(EMPTY_COPY)
    expect(read(once)).toBe(once)
    const moved = withAnswer(once, "a", [doc("a2", "2")], {}, DOC)
    expect(moved.held.map((r) => `${r.id}@${String(r.v)}`)).toEqual([
      "a2@2",
      "b1@1",
    ])
  })

  it("doesn't show again what this phone let go", () => {
    const copy = withAnswer(EMPTY_COPY, "a", [doc("a1", "1")], {}, DOC)
    expect(view([], copy, ["a1"])).toEqual([])
  })

  it("leaves the phone's own showing when home's version isn't taken or finds no room", () => {
    const held = { a1: "1" }
    const own = [mine("a1", "1")]
    const stays = withAnswer(EMPTY_COPY, "a", [doc("a1", "stays")], held, DOC)
    expect(view(own, stays)).toEqual(["mine:a1@1"])
    const full = withAnswer(EMPTY_COPY, "a", [doc("a1", "2")], held, {
      ...DOC,
      maxBytes: 1,
    })
    expect(view(own, full)).toEqual(["mine:a1@1"])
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

  // A page of its own: a screen watches it to hear the app come back.
  beforeEach(() => {
    const page = Object.assign(new EventTarget(), {
      visibilityState: "visible",
    })
    vi.stubGlobal("document", page)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("shown again and again, reads once every FRESH_MS: not after a read that failed, nor another home's, and a pull always (#4572)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    onTestFinished(() => {
      vi.useRealTimers()
      pairAs({ kind: "paired", id: "p1" })
    })
    let isAway = true
    const asked: Array<number> = []
    const home = {
      ...slowHome([]),
      ask: (page: number): Promise<Asked> => {
        asked.push(page)
        return Promise.resolve(
          isAway
            ? { kind: "unreachable" }
            : {
                kind: "answered",
                answer: { status: 200, body: '{"records":[]}' },
              }
        )
      },
    }
    const copy = copyOver(home)
    const show = async (): Promise<number> => {
      asked.length = 0
      // Several screens of one kind, each opened and closed.
      for (const stop of [copy.watch(), copy.watch(), copy.watch()]) stop()
      await new Promise((r) => setTimeout(r, 0))
      return asked.length
    }
    expect(await show()).toBe(1)
    expect(await show()).toBe(1)
    isAway = false
    expect(await show()).toBe(2)
    vi.setSystemTime(Date.now() + FRESH_MS - 1)
    expect(await show()).toBe(0)
    expect(copy.freshFor()).toBe(1)
    await copy.refresh()
    expect(asked).toHaveLength(1)
    // From the pull on.
    vi.setSystemTime(Date.now() + FRESH_MS - 1)
    expect(await show()).toBe(0)
    vi.setSystemTime(Date.now() + 1)
    expect(await show()).toBe(1)
    pairAs({ kind: "paired", id: "p2" })
    expect(await show()).toBe(2)
    isAway = true
    await copy.refresh()
    expect(copy.freshFor()).toBe(0)
  })

  it("shown moments after a whole read, reads once more as that stops answering, and not once its screen has gone (#4572)", async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const home = slowHome([[rec("a")], [rec("b")]])
    const copy = copyOver(home)
    const answer = async (): Promise<void> => {
      for (let i = 0; i < 3; i += 1) {
        await vi.advanceTimersByTimeAsync(0)
        home.release()
      }
      await vi.advanceTimersByTimeAsync(0)
    }
    const stop = copy.watch()
    await answer()
    const asked = home.asked.length
    for (let n = 0; n < 3; n += 1) {
      await vi.advanceTimersByTimeAsync(1_000)
      document.dispatchEvent(new Event("visibilitychange"))
    }
    await vi.advanceTimersByTimeAsync(FRESH_MS - 3_001)
    expect(home.asked).toHaveLength(asked)
    await vi.advanceTimersByTimeAsync(1)
    await answer()
    expect(home.asked).toHaveLength(asked + 1)
    // Left open, it asks no more by itself.
    await vi.advanceTimersByTimeAsync(FRESH_MS * 4)
    expect(home.asked).toHaveLength(asked + 1)
    copy.watch()()
    await answer()
    expect(home.asked).toHaveLength(asked + 2)
    document.dispatchEvent(new Event("visibilitychange"))
    stop()
    await vi.advanceTimersByTimeAsync(FRESH_MS * 2)
    expect(home.asked).toHaveLength(asked + 2)
  })

  it("shown while a screen's own read is under way, reads again where that one fails (#4572)", async () => {
    const answers: Array<(asked: Asked) => void> = []
    const copy = copyOver({
      ...slowHome([]),
      ask: () => new Promise((resolve) => answers.push(resolve)),
    })
    const settled = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
    const stop = copy.watch()
    await settled()
    expect(answers).toHaveLength(1)
    document.dispatchEvent(new Event("visibilitychange"))
    document.dispatchEvent(new Event("visibilitychange"))
    answers[0]?.({ kind: "unreachable" })
    await settled()
    expect(answers).toHaveLength(2)
    answers[1]?.({ kind: "unreachable" })
    await settled()
    expect(answers).toHaveLength(2)
    stop()
  })

  it("shown again while its read is out, reads once more as that stops answering: it may miss what came since (#4572)", async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const home = slowHome([[rec("a")], [rec("b")]])
    const copy = copyOver(home)
    for (const own of [true, false]) {
      const from = home.asked.length
      const stop = own ? copy.watch() : (): void => undefined
      const pull = own ? null : copy.refresh()
      await vi.advanceTimersByTimeAsync(0)
      const gone = own ? stop : copy.watch()
      document.dispatchEvent(new Event("visibilitychange"))
      for (let i = 0; i < 3; i += 1) {
        home.release()
        await vi.advanceTimersByTimeAsync(0)
      }
      await pull
      const asked = home.asked.length
      expect(asked).toBeGreaterThan(from)
      await vi.advanceTimersByTimeAsync(FRESH_MS)
      expect(home.asked).toHaveLength(asked + 1)
      home.release()
      await vi.advanceTimersByTimeAsync(FRESH_MS * 2)
      expect(home.asked).toHaveLength(asked + 1)
      gone()
    }
  })

  it("on several screens, reads once more as its last read stops answering, not once for each (#4572)", async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    let asked = 0
    const copy = copyOver({
      ...slowHome([]),
      ask: async (): Promise<Asked> => {
        asked += 1
        await new Promise((r) => setTimeout(r, 200))
        return {
          kind: "answered",
          answer: { status: 200, body: '{"records":[]}' },
        }
      },
    })
    const stops = [copy.watch()]
    await vi.advanceTimersByTimeAsync(1_000)
    for (let n = 0; n < 3; n += 1) {
      stops.push(copy.watch())
      await vi.advanceTimersByTimeAsync(1_000)
    }
    expect(copy.freshFor()).toBeGreaterThan(0)
    const whole = asked
    document.dispatchEvent(new Event("visibilitychange"))
    await vi.advanceTimersByTimeAsync(FRESH_MS * 6)
    expect(asked).toBe(whole + 1)
    // The last to go takes the watch with it.
    document.dispatchEvent(new Event("visibilitychange"))
    await vi.advanceTimersByTimeAsync(1_000)
    const again = asked
    for (const stop of stops) stop()
    document.dispatchEvent(new Event("visibilitychange"))
    await vi.advanceTimersByTimeAsync(FRESH_MS * 2)
    expect(asked).toBe(again)
  })

  it("on several screens, never keeps asking a home that fails (#4572)", async () => {
    let asked = 0
    let hasReturned = false
    const copy = copyOver({
      ...slowHome([]),
      ask: async (): Promise<Asked> => {
        asked += 1
        // The first is out until the return, however slow the machine.
        do await new Promise((r) => setTimeout(r, 2))
        while (!hasReturned)
        return { kind: "unreachable" }
      },
    })
    const stops = [copy.watch()]
    for (let n = 0; n < 2; n += 1) {
      await new Promise((r) => setTimeout(r, 0))
      stops.push(copy.watch())
    }
    document.dispatchEvent(new Event("visibilitychange"))
    hasReturned = true
    await new Promise((r) => setTimeout(r, 60))
    const soon = asked
    // The read, one for those that joined it, and one for each that saw the return.
    expect(soon).toBeLessThanOrEqual(2 + stops.length)
    await new Promise((r) => setTimeout(r, 60))
    expect(asked).toBe(soon)
    for (const stop of stops) stop()
  })

  it("shown while a read is under way, joins it (#4572)", async () => {
    const home = slowHome([[rec("a")], [rec("b")]])
    const copy = copyOver(home)
    const read = copy.refresh()
    for (const stop of [copy.watch(), copy.watch()]) stop()
    for (let i = 0; i < 6; i += 1) {
      home.release()
      await new Promise((r) => setTimeout(r, 0))
    }
    await read
    expect(home.asked).toEqual([0, 1])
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

  it("says how the last read ended, once to its readers until it differs, and nothing of one stopped here", async () => {
    pairAs({ kind: "paired", id: "p1" })
    let answers: Asked = { kind: "unreachable" }
    const copy = copyOver({
      asked: [],
      release: () => undefined,
      ask: () => Promise.resolve(answers),
    })
    let told = 0
    const stop = copy.subscribe(() => {
      told += 1
    })
    expect(copy.ended()).toBeNull()
    await copy.refresh()
    const away = copy.ended()
    expect(away).toEqual({ kind: "away", passed: [], lacks: [] })
    const before = told
    await copy.refresh()
    expect(copy.ended()).toBe(away)
    expect(told).toBe(before)
    answers = { kind: "answered", answer: { status: 404, body: "" } }
    await copy.refresh()
    expect(copy.ended()?.kind).toBe("older")
    answers = {
      kind: "answered",
      answer: { status: 200, body: JSON.stringify({ records: [] }) },
    }
    expect(await copy.readNow()).toBe(true)
    expect(copy.ended()?.kind).toBe("read")
    // Stopped by the app going to the background: the last end stands, and
    // isn't this read's, nor one asked there.
    const read = copy.ended()
    const stopped = copy.readNow()
    front.now = false
    expect(await copy.readNow()).toBe(false)
    expect(await stopped).toBe(false)
    front.now = true
    expect(copy.ended()).toBe(read)
    // Another pairing's end is not this one's, and with no home there is no read.
    pairAs({ kind: "paired", id: "p2" })
    expect(copy.ended()).toBeNull()
    pairAs({ kind: "unpaired" })
    expect(copy.ended()?.kind).toBe("unpaired")
    pairAs({ kind: "paired", id: "p1" })
    stop()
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
