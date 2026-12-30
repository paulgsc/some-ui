/**
 * KPT1 (HOME-STATE HS3, #4050) at random: two phones and one home, through
 * the real `drainHome`, `koreanGoing`, `joinKorean` and `readPaces`, each phone with its
 * own modules, storage and clock. What must hold after each step is `Pair`'s
 * to say, and what may be lost is topik's `adapter/read-aloud-home`'s
 * (Tolerance). A failure names its seed, clocks and steps.
 *
 * More of them, or one again (vitest itself: turbo drops the variables):
 *   KOREAN_RUNS=60000 pnpm --filter www exec vitest run korean-random
 *   KOREAN_SEED=123 KOREAN_RUNS=1 pnpm --filter www exec vitest run korean-random
 *
 * The drill's store and tally aren't among `@some-ui/topik`'s exports, so they
 * are loaded from its source through its own Vite config, as its
 * `scripts/source.mjs` does. The drain's half is the built package: rebuild
 * it after a change to topik.
 */
import { fileURLToPath } from "node:url"
import type { HomeAnswer, KeyedStorage } from "@some-ui/core-utils"
import {
  canonicalJson,
  inMemoryStorage,
  jsonOf,
  unitIntervalsBySeed,
} from "@some-ui/core-utils"
import { createServer } from "vite"
import { expect, it, vi } from "vitest"
import { z } from "zod"

import type * as NoAnswer from "@/lib/device-backend/native-http/no-answer"
import type * as Drain from "@/lib/home-link/drain"
import type * as Going from "@/lib/home-link/going"
import type * as KoreanRecord from "@/lib/home-link/korean-record"
import type * as Shelf from "@/lib/home-link/shelf"

import { koreanPorts } from "./korean-ports"

const { JOINED_KINDS, readAloudForHome } = await import("@some-ui/topik")

type Tally = Record<string, { shown: number } | undefined>
type Pace = { factor: number; seen: number; again?: number }

/** What is used here of topik's `read-aloud-store` and `tally`. */
type Drill = {
  createReadAloudStore: (storage: KeyedStorage) => {
    paces: () => Record<string, Pace>
    savePace: (wordId: string, pace: Pace) => void
    prunePaces: (wordIds: Iterable<string>) => void
    tally: (unkept?: Tally) => Tally
    saveTally: (tally: Tally) => boolean
    tallyCleared: () => string | null
    clearTally: (now: string) => boolean
  }
  noteShown: (tally: Tally, key: string, at: string) => Tally
  noteRead: (tally: Tally, key: string) => Tally
  showsAt: (now: string, clearedAt: string | null) => string
}

async function loadDrill(): Promise<Drill> {
  const root = fileURLToPath(
    new URL("../../../../../../packages/ui/topik/", import.meta.url)
  )
  const vite = await createServer({
    configFile: `${root}vite.config.ts`,
    root,
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: "custom",
    logLevel: "error",
  })
  try {
    const store = await vite.ssrLoadModule(
      "/src/lib/topik/adapter/read-aloud-store/index.ts"
    )
    const tally = await vite.ssrLoadModule(
      "/src/lib/topik/read-aloud/tally/index.ts"
    )
    return {
      createReadAloudStore: store.createReadAloudStore,
      noteShown: tally.noteShown,
      noteRead: tally.noteRead,
      showsAt: tally.showsAt,
    }
  } finally {
    await vite.close()
  }
}
const drill = await loadDrill()

/** One app process's modules, whose `joining` is its own. */
type App = {
  drain: typeof Drain
  going: typeof Going
  noAnswer: typeof NoAnswer
  record: typeof KoreanRecord
  shelf: typeof Shelf
}
async function loadApp(): Promise<App> {
  vi.resetModules()
  return {
    drain: await import("@/lib/home-link/drain"),
    noAnswer: await import("@/lib/device-backend/native-http/no-answer"),
    shelf: await import("@/lib/home-link/shelf"),
    going: await import("@/lib/home-link/going"),
    record: await import("@/lib/home-link/korean-record"),
  }
}
const apps = [await loadApp(), await loadApp()] as const

const count = z.number().default(0)
const time = z.string().transform(Date.parse).default(0)
/** A pace, a sentence's row or a clear, as home keeps it; what it doesn't say is 0. */
const Entry = z.object({
  again: count,
  seen: count,
  shown: count,
  read: count,
  first: time,
  last: time,
  clearedAt: time,
})
type Entry = z.infer<typeof Entry>
/** By its kind and key, as home names it. */
type Entries = Map<string, Entry>

/** Whether `a` says all that `b` does of the same word, sentence or clear. */
const covers = (a: Entry | undefined, b: Entry): boolean =>
  a !== undefined &&
  (a.again > b.again ||
    (a.again === b.again &&
      a.seen >= b.seen &&
      a.shown >= b.shown &&
      a.read >= b.read &&
      a.first <= b.first &&
      a.last >= b.last &&
      a.clearedAt >= b.clearedAt))

const CLEARED = "tally/cleared"
/** The row an entry says of: a row a clear took is kept under a key of its own. */
const rowKeyOf = (key: string): string => key.replace("/~cut~", "/")
const clearOf = (entries: Entries): number =>
  entries.get(CLEARED)?.clearedAt ?? 0
/** Whether a clear at `clear` takes `entry`, a row begun by then. */
const isGone = (entry: Entry, clear: number): boolean =>
  entry.first > 0 && entry.first <= clear

type Which = 0 | 1
type Step = {
  phone: Which
  does:
    | "show"
    | "read"
    | "rep"
    | "clear"
    | "drop"
    | "reopen"
    | "hide"
    | "front"
    | "fill"
    | "free"
    | "run"
    | "ask"
  /** The sentence shown, or the word. */
  on?: string
  /** The bytes left where it `fill`s: 0. */
  room?: number
  /** Ms since the step before: 1,000. */
  after?: number
  /** What becomes of a run's requests, or those of a read beside it (`ask`), in order; `lost`, taken and not heard. */
  answers?: ReadonlyArray<"ok" | "500" | "away" | "lost">
  /** A step taken while the run's request `at` is on its way. */
  during?: { at: number; step: Step }
}

class Phone {
  readonly kept = inMemoryStorage()
  readonly storage = {
    getItem: this.kept.getItem,
    removeItem: this.kept.removeItem,
    setItem: (key: string, value: string): void => {
      const grows = value.length - (this.kept.getItem(key)?.length ?? 0)
      if (grows > this.room) throw new Error("quota")
      this.room -= grows
      this.kept.setItem(key, value)
    },
  }
  readonly store = drill.createReadAloudStore(this.storage)
  room = Infinity
  /** The latest clear pressed on this phone. */
  pressed = 0
  isInFront = true
  isRunning = false
  isAsking = false
  /** The open lesson's own rows and paces, as the screen holds them. */
  tally = this.store.tally()
  paces = this.store.paces()
  /** How many entries home had taken as it last answered this phone's read of a kind. */
  readonly readAt = new Map<string, number>()

  constructor(
    readonly app: App,
    readonly clock: number
  ) {
    app.record.koreanJoinAgain()
  }

  reopen(): void {
    this.tally = this.store.tally()
    this.paces = this.store.paces()
  }

  /** Home not answering, as the phone's native request says it. */
  silence(): Error {
    return new this.app.noAnswer.HomeNoAnswerError({
      kind: "unreachable",
      retryable: true,
      summary: "Couldn't reach the home server.",
      cause: null,
    })
  }

  hide(): void {
    this.isInFront = false
    this.app.record.koreanJoinAgain()
  }

  entries(): Entries {
    const kinds: ReadonlyArray<string> = JOINED_KINDS
    return new Map(
      readAloudForHome(this.storage)
        .filter(({ kind }) => kinds.includes(kind))
        .map(({ kind, key, body }) => [`${kind}/${key}`, Entry.parse(body)])
    )
  }
}

/** Two phones and the home both are paired to, and what of KPT1 broke. */
class Pair {
  readonly broke: Array<string> = []
  readonly phones: readonly [Phone, Phone]
  private readonly home = new Map<string, unknown>()
  /** Every entry home took, in order, and from which phone. */
  private readonly taken: Array<{ by: Phone; key: string; entry: Entry }> = []
  private readonly shown = new Map<string, number>()
  private now = Date.parse("2026-12-23T18:00:00Z")

  constructor(clocks: readonly [number, number]) {
    this.phones = [new Phone(apps[0], clocks[0]), new Phone(apps[1], clocks[1])]
  }

  private onHome(): Entries {
    const all = new Map(
      [...this.home].map(([key, body]) => [key, Entry.parse(body)])
    )
    const clear = clearOf(all)
    return new Map([...all].filter(([, entry]) => !isGone(entry, clear)))
  }

  /** Home takes `body`, which says no less than it had but where the other phone sent since this one read. */
  private take(by: Phone, key: string, body: unknown): void {
    const [had, entry] = [this.onHome().get(key), Entry.parse(body)]
    const isUnread = this.taken
      .slice(by.readAt.get(key.split("/")[0] ?? "") ?? 0)
      .some((one) => one.by !== by && one.key === key)
    if (
      had &&
      !isGone(had, clearOf(by.entries())) &&
      !covers(entry, had) &&
      !isUnread
    )
      this.broke.push(`${key} was sent lower over home's, which it had read`)
    this.home.set(key, body)
    this.taken.push({ by, key, entry })
  }

  private listed(kind: string): HomeAnswer {
    const entries = [...this.home]
      .filter(([at]) => at.startsWith(`${kind}/`))
      .map(([, body]) => ({ body }))
    return { status: 200, body: JSON.stringify({ entries }) }
  }

  /** The read beside the queue, which sends nothing and may overlap a run. */
  private async ask(phone: Phone, step: Step): Promise<void> {
    if (!phone.isInFront || phone.isAsking) return
    phone.isAsking = true
    const { answers = [], during } = step
    const had = [phone.entries()]
    let asked = -1
    try {
      await phone.app.record.readPaces(
        async (method, path) => {
          if (method !== "GET") this.broke.push(`a read sent ${path}`)
          // As the read's own `send`: nothing is asked once the app is left.
          if (!phone.isInFront) throw phone.silence()
          asked += 1
          // Home's answer is made, then what the step does goes before it is heard.
          const kind = path.replace("/korean/", "")
          const [at, listed] = [this.taken.length, this.listed(kind)]
          if (during?.at === asked) await this.step(during.step)
          had.push(phone.entries())
          const answer = answers[asked] ?? "ok"
          if (answer === "500") return { status: 500, body: "" }
          if (answer !== "ok") throw phone.silence()
          if (!phone.isRunning && phone.app.record.koreanJoinDue("p"))
            phone.readAt.set(kind, at)
          return listed
        },
        phone.storage,
        { kind: "paired", id: "p" }
      )
    } catch (error) {
      if (!(error instanceof phone.app.noAnswer.HomeNoAnswerError)) throw error
    } finally {
      phone.isAsking = false
    }
    this.cleared(phone, had)
  }

  private async run(phone: Phone, step: Step): Promise<void> {
    if (!phone.isInFront || phone.isRunning) return
    phone.isRunning = true
    const { answers = [], during } = step
    const sentBefore = phone.entries()
    /** What the phone had as the run began, and as each request went: the last, as a clear is applied. */
    const had = [sentBefore]
    /** What home answered the run's reads with while the phone had room. */
    const read: Entries = new Map()
    let asked = -1
    /** The run's writes home left unanswered. */
    const unanswered: Array<string> = []
    const send = async (
      method: string,
      path: string,
      text?: unknown
    ): Promise<HomeAnswer> => {
      asked += 1
      if (during?.at === asked) await this.step(during.step)
      had.push(phone.entries())
      const answer = answers[asked] ?? "ok"
      if (method === "PUT" && (answer !== "ok" || !phone.isInFront))
        unanswered.push(path)
      if (answer === "away" || !phone.isInFront) throw phone.silence()
      if (answer === "500") return { status: 500, body: "" }
      const key = path.replace("/korean/", "")
      if (method === "GET") {
        phone.readAt.set(key, this.taken.length)
        for (const [at, entry] of this.onHome())
          if (phone.room === Infinity && at.startsWith(`${key}/`))
            read.set(at, entry)
        return this.listed(key)
      }
      const body = jsonOf(typeof text === "string" ? text : "")
      this.take(phone, key, body)
      if (answer === "lost") throw phone.silence()
      return { status: 200, body: JSON.stringify({ entry: { body } }) }
    }
    try {
      const { kind } = await phone.app.drain.drainHome(send, portsOf(phone))
      if (kind === "synced")
        for (const [key, entry] of sentBefore)
          if (
            !isGone(
              entry,
              Math.max(clearOf(phone.entries()), clearOf(this.onHome()))
            ) &&
            !this.taken.some(
              (one) => one.key === key && covers(one.entry, entry)
            )
          )
            this.broke.push(`${key} waits, and the run said all is on home`)
    } catch (error) {
      if (!(error instanceof phone.app.shelf.HomeUnansweredError)) throw error
    } finally {
      phone.isRunning = false
    }
    const has = phone.entries()
    // A clear waits, with the rows home gave beside it, until home has every
    // row it is to take.
    const waits =
      unanswered.some((path) => path.includes("/~cut~")) &&
      clearOf(read) > clearOf(has)
    this.cleared(phone, had)
    for (const [key, entry] of phone.room === Infinity ? read : [])
      if (waits && key.startsWith("tally/")) continue
      else if (!isGone(entry, clearOf(has)) && !covers(has.get(key), entry))
        this.broke.push(`${key} was read from home and not kept`)
  }

  /**
   * A clear made on the other phone takes nothing home wasn't given first;
   * what this phone's own took is the learner's act. `had` is what the phone
   * had as a run or a read began, and as each request went.
   */
  private cleared(phone: Phone, had: ReadonlyArray<Entries>): void {
    const has = phone.entries()
    const before = Math.max(clearOf(had[0] ?? new Map()), phone.pressed)
    const taken = new Set(
      had.flatMap((entries) =>
        [...entries]
          .filter(
            ([key, entry]) =>
              !isGone(entry, before) &&
              isGone(entry, clearOf(has)) &&
              !this.taken.some(
                (one) => rowKeyOf(one.key) === key && covers(one.entry, entry)
              )
          )
          .map(([key]) => key)
      )
    )
    for (const key of taken)
      this.broke.push(`${key} was cleared here, and home never had it`)
  }

  private act(phone: Phone, { does, on = "s:1", room = 0 }: Step): void {
    const { store } = phone
    const now = new Date(this.now + phone.clock).toISOString()
    if (does === "show") {
      const before = store.tally(phone.tally)
      const at = drill.showsAt(now, store.tallyCleared())
      phone.tally = drill.noteShown(before, on, at)
      this.shown.set(on, (this.shown.get(on) ?? 0) + 1)
      const isKept = store.saveTally(phone.tally)
      const count = store.tally()[on]?.shown ?? 0
      if (isKept && count !== (before[on]?.shown ?? 0) + 1)
        this.broke.push(`${on} was shown and not counted`)
      if (count > (this.shown.get(on) ?? 0))
        this.broke.push(`${on} counts more than was shown`)
    } else if (does === "read") {
      phone.tally = drill.noteRead(store.tally(phone.tally), on)
      store.saveTally(phone.tally)
    } else if (does === "rep") {
      const { seen, ...pace } = phone.paces[on] ?? { factor: 1, seen: 0 }
      phone.paces = { ...phone.paces, [on]: { ...pace, seen: seen + 1 } }
      store.savePace(on, { ...pace, seen: seen + 1 })
    } else if (does === "clear") {
      const had = phone.entries()
      if (!store.clearTally(now)) return
      phone.tally = {}
      const clear = clearOf(phone.entries())
      phone.pressed = clear
      for (const { key, entry } of this.taken)
        if (entry.first > clear && covers(had.get(key), entry))
          this.broke.push(
            `${key} was cleared as joined, and one of its rows stands`
          )
    } else if (does === "drop") {
      const others = Object.keys(store.paces()).filter((id) => id !== on)
      store.prunePaces(others)
      phone.reopen()
    } else if (does === "reopen") phone.reopen()
    else if (does === "hide") phone.hide()
    else if (does === "fill") phone.room = room
  }

  async step(step: Step): Promise<void> {
    const phone = this.phones[step.phone]
    this.now += step.after ?? 1000
    if (step.does === "front") phone.isInFront = true
    if (step.does === "free") phone.room = Infinity
    if (!phone.isInFront) return
    const had = phone.entries()
    if (step.does === "run") await this.run(phone, step)
    else if (step.does === "ask") await this.ask(phone, step)
    else this.act(phone, step)
    const has = phone.entries()
    const clear = Math.max(clearOf(has), clearOf(this.onHome()))
    for (const [key, entry] of had)
      if (!isGone(entry, clear) && !covers(has.get(key), entry))
        this.broke.push(`${key} fell on the phone`)
  }

  /** Each phone comes to the front twice: both are then as home, and a third time sends nothing. */
  async settle(): Promise<void> {
    for (const phone of this.phones) phone.room = Infinity
    let sent = 0
    for (const phone of [...this.phones, ...this.phones, ...this.phones]) {
      if (phone === this.phones[0]) sent = this.taken.length
      phone.hide()
      phone.isInFront = true
      await this.run(phone, { phone: 0, does: "run" })
      phone.hide()
    }
    const home = this.onHome()
    const said = (entries: Entries): string =>
      canonicalJson(Object.fromEntries(entries))
    for (const phone of this.phones)
      if (said(phone.entries()) !== said(home))
        this.broke.push("a phone and home differ once settled")
    if (this.taken.length !== sent)
      this.broke.push("the same went again once settled")
    const clear = clearOf(home)
    const cut = new Set(
      this.taken.filter(({ entry }) => isGone(entry, clear)).map((o) => o.key)
    )
    for (const { key, entry } of this.taken)
      if (!cut.has(key) && !covers(home.get(key), entry))
        this.broke.push(`${key} stayed lower than home once held`)
  }
}

const portsOf = ({ app, storage }: Phone): Drain.DrainPorts =>
  koreanPorts({ ...app.going, ...app.record }, "p", storage)

async function play(
  name: string,
  clocks: readonly [number, number],
  steps: ReadonlyArray<Step>
): Promise<void> {
  const pair = new Pair(clocks)
  for (const step of steps) await pair.step(step)
  await pair.settle()
  const said = steps.map((step) => JSON.stringify(step)).join("\n")
  expect(
    pair.broke,
    `${name}, clocks ${clocks.join(" and ")}\n${said}`
  ).toEqual([])
}

const A = { phone: 0 } as const
const B = { phone: 1 } as const

it.each<{
  was: string
  clocks?: readonly [number, number]
  steps: ReadonlyArray<Step>
}>([
  {
    was: "a full phone sent its lower count and pace over home's",
    steps: [
      { ...A, does: "show" },
      { ...A, does: "show" },
      { ...A, does: "show", on: "s:2" },
      { ...A, does: "rep", on: "juda" },
      { ...A, does: "rep", on: "juda" },
      { ...A, does: "rep", on: "hana" },
      { ...A, does: "run" },
      { ...B, does: "show" },
      { ...B, does: "rep", on: "juda" },
      { ...B, does: "fill" },
      { ...B, does: "run" },
    ],
  },
  {
    was: "a clear by a clock ahead hid every later showing",
    clocks: [180_000, 0],
    steps: [
      { ...A, does: "clear" },
      { ...A, does: "run" },
      { ...B, does: "run" },
      { ...B, does: "show" },
    ],
  },
  {
    was: "what a full phone alone had waited, and the run said it was on home",
    steps: [
      { ...A, does: "show" },
      { ...A, does: "run" },
      { ...B, does: "show", on: "s:2" },
      { ...B, does: "fill" },
      { ...B, does: "run" },
    ],
  },
  {
    was: "what waits on a home that didn't answer was said to be on it",
    steps: [
      { ...A, does: "show" },
      { ...A, does: "run", answers: ["500", "500"] },
    ],
  },
  {
    was: "a sentence read again after a clear was dropped by a lesson left open",
    steps: [
      { ...B, does: "show" },
      { ...B, does: "run" },
      { ...A, does: "run" },
      { ...A, does: "clear" },
      { ...A, does: "show" },
      { ...A, does: "show" },
      { ...A, does: "run" },
      { ...B, does: "hide" },
      { ...B, does: "front" },
      { ...B, does: "run" },
      { ...B, does: "show" },
    ],
  },
  {
    was: "a clear by a clock behind left the other's row it had joined",
    clocks: [-81_766, 101_270],
    steps: [
      { ...A, does: "show" },
      { ...B, does: "show" },
      { ...B, does: "run" },
      { ...A, does: "run" },
      { ...A, does: "clear", after: 60_000 },
    ],
  },
  {
    was: "the same, after a showing by the clock behind",
    clocks: [100_345, 225_570],
    steps: [
      { ...A, does: "show" },
      { ...B, does: "show" },
      { ...B, does: "run" },
      { ...A, does: "run" },
      { ...A, does: "show" },
      { ...A, does: "clear" },
    ],
  },
  {
    was: "a clear on one phone took what the other hadn't sent",
    steps: [
      { ...A, does: "show" },
      { ...A, does: "run" },
      { ...B, does: "show" },
      { ...B, does: "show", on: "s:2" },
      { ...A, does: "clear", after: 60_000 },
      { ...A, does: "show" },
      { ...A, does: "run" },
      { ...B, does: "run", answers: ["ok", "ok", "ok", "away"] },
      { ...B, does: "run" },
    ],
  },
])("KPT1 no longer: $was", async ({ was, clocks = [0, 0], steps }) => {
  await play(was, clocks, steps)
})

// A test for each answer: all of them in one took CI over half the minute a test
// has (VP1).
it.each(["ok", "500", "away", "lost"] as const)(
  "KPT1 whichever request of the run that reads a clear fails, and whatever is read meanwhile: %s",
  async (how) => {
    const meanwhile: ReadonlyArray<Step | null> = [
      null,
      { ...B, does: "show", after: 0 },
      { ...B, does: "show", on: "s:2", after: 0 },
      { ...B, does: "hide" },
    ]
    for (let fails = 0; fails < 7; fails += 1)
      for (let at = 0; at < 7; at += 1)
        for (const step of meanwhile)
          await play(
            `${how} at ${String(fails)}`,
            [0, 0],
            [
              { ...A, does: "show" },
              { ...A, does: "run" },
              { ...B, does: "show" },
              { ...B, does: "show", on: "s:2" },
              { ...A, does: "clear", after: 60_000 },
              { ...A, does: "show" },
              { ...A, does: "run" },
              {
                ...B,
                does: "run",
                answers: Array.from({ length: 7 }, (_, i) =>
                  i === fails ? how : "ok"
                ),
                ...(step === null ? {} : { during: { at, step } }),
              },
            ]
          )
  }
)

/** The clocks, up to four minutes off, and the steps of `seed`. */
function drawn(seed: number): {
  clocks: readonly [number, number]
  steps: ReadonlyArray<Step>
} {
  const next = unitIntervalsBySeed(seed)
  const below = (n: number): number => Math.floor(next() * n)
  const pick = <T>(first: T, ...rest: ReadonlyArray<T>): T =>
    rest[below(rest.length + 1) - 1] ?? first
  const step = (isDuring = false): Step => {
    const does = pick<Step["does"]>(
      ...(["run", "run", "run", "ask", "ask", "show", "show", "show"] as const),
      ...(["front", "front", "rep", "rep", "read", "clear"] as const),
      ...(["hide", "drop", "reopen", "fill", "free"] as const)
    )
    return {
      phone: pick<Which>(0, 1),
      does,
      after: pick(0, 1, 1000, 60_000, 180_001),
      on:
        does === "rep" || does === "drop"
          ? pick("juda", "hana")
          : pick("s:1", "s:2"),
      ...(does === "fill" ? { room: pick(0, 20, 60, 150) } : {}),
      ...((does === "run" || does === "ask") && next() < 0.4
        ? {
            answers: Array.from({ length: 8 }, () =>
              pick<"ok" | "500" | "away" | "lost">(
                "ok",
                "ok",
                "ok",
                "500",
                "away",
                "lost"
              )
            ),
          }
        : {}),
      ...((does === "run" || does === "ask") && !isDuring && next() < 0.35
        ? { during: { at: below(5), step: step(true) } }
        : {}),
    }
  }
  const clock = (): number => below(480_000) - 240_000
  return {
    clocks: [clock(), clock()],
    steps: Array.from({ length: 4 + below(26) }, () => step()),
  }
}

const RUNS = Number(process.env.KOREAN_RUNS ?? 2000)
const SEED = Number(process.env.KOREAN_SEED ?? 1)

it(
  "KPT1 over random sequences",
  async () => {
    for (let seed = SEED; seed < SEED + RUNS; seed += 1) {
      const { clocks, steps } = drawn(seed)
      await play(`seed ${String(seed)}`, clocks, steps)
    }
  },
  60_000 + RUNS * 30
)
