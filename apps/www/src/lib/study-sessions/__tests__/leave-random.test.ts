/**
 * SOL1 at random: two phones, the second set up from the first's backup, and
 * two homes, over orders of finish, change, send, read, let go, delete on
 * home, pairing anew or with the other home, a full phone, a home away, a
 * write of the other phone's while home answers, and an app closed at a
 * write. After each step no finished session is lost, and each phone's
 * own is a row, shows, or is said to be missing; after each whole
 * read each phone shows its own but what it let go. A failure names its seed
 * and its steps.
 *
 *   LEAVE_RUNS=5000 pnpm --filter www exec vitest run leave-random
 *   LEAVE_SEED=123 LEAVE_RUNS=1 pnpm --filter www exec vitest run leave-random
 */
import { assertNever, unitIntervalsBySeed } from "@some-ui/core-utils"
import { expect, it } from "vitest"

import type { SessionRecord } from "@/lib/tenant"

import type { Home } from "./leaving-phone"
import { finished, openHome, TestPhone } from "./leaving-phone"

/** How many finished ones each phone keeps here: few, so many leave. */
const KEEPS = 2
const STEPS = 40

const DOES = [
  "finish",
  "finish",
  "finish shared",
  "change",
  "send",
  "send",
  "read",
  "read",
  "read",
  "let go",
  "delete",
  "pair anew",
  "other home",
  "fill",
  "away",
  "close",
  "during",
  "save",
  "save",
  "kill",
] as const

/** What a change moves, all of it on an older one's line too. */
type Kept = Pick<SessionRecord, "name" | "totalDurationMs" | "activities">
const isIt =
  (a: Kept) =>
  (b: Kept): boolean =>
    a.name === b.name &&
    a.totalDurationMs === b.totalDurationMs &&
    JSON.stringify(a.activities) === JSON.stringify(b.activities)

class World {
  readonly broke: Array<string> = []
  readonly steps: Array<string> = []
  readonly left = { count: 0 }
  private readonly phones: readonly [TestPhone, TestPhone]
  /** Every finished session as last changed, by name, and which phone finished it. */
  private readonly made = new Map<
    string,
    { session: SessionRecord; by: TestPhone }
  >()
  /** Names deleted on a home: gone is right. */
  private readonly deleted = new Set<string>()
  /** When what each phone let go was made: neither finish of it shows there. */
  private readonly gone = new Map<TestPhone, Set<string>>()
  private count = 0
  private pairings = 1

  constructor(
    private readonly homes: readonly [Home, Home],
    private readonly random: () => number
  ) {
    this.phones = [
      new TestPhone(homes[0], "a-0", KEEPS),
      new TestPhone(homes[0], "b-0", KEEPS),
    ]
    // Both hold these from one backup, unfinished: each can finish them.
    for (const phone of this.phones) {
      phone.own = [0, 1, 2].map((i) => ({
        ...finished(`shared${String(i)}`, i * 20),
        status: "paused" as const,
        completedAt: undefined,
      }))
      this.gone.set(phone, new Set())
    }
  }

  private pick<T>(from: ReadonlyArray<T>): T | undefined {
    return from[Math.floor(this.random() * from.length)]
  }

  /** What holds after every step: each finished session is on a phone or a home. */
  private async check(): Promise<void> {
    const there = (
      await Promise.all(this.homes.map((home) => home.list()))
    ).flat()
    const all = [...there, ...this.phones.flatMap(({ own }) => own)]
    for (const [name, { session }] of this.made)
      if (!this.deleted.has(name) && !all.some(isIt(session)))
        this.broke.push(`${name} is lost`)
    this.told()
  }

  /** One of a phone's own is a row, or shows as one that left, or is said to be missing. */
  private told(): void {
    for (const phone of this.phones) {
      const { sessions, left, missing } = phone.view()
      for (const [name, { session, by }] of this.made)
        if (
          by === phone &&
          !missing.has(session.id) &&
          !this.deleted.has(name) &&
          this.gone.get(phone)?.has(session.createdAt) !== true &&
          !phone.own.some(({ id }) => id === session.id) &&
          !(
            left.has(session.id) &&
            sessions.some((s) => s.id === session.id && isIt(session)(s))
          )
        )
          this.broke.push(
            `${name} is not among its phone's own, and not said so`
          )
    }
  }

  private async read(phone: TestPhone, isCrossed = false): Promise<void> {
    const before = phone.own
    let answered: Array<SessionRecord> = []
    const under = phone.pairing
    // Home's list as it answered: what leaves must be on it.
    const { home } = phone
    const { list } = home
    if (!phone.isAway) answered = await list()
    const isWhole =
      !phone.isAway && phone.room === Infinity && phone.writes === Infinity
    await phone.read()
    phone.onAnswer = (): void => undefined
    const ids = new Set(phone.own.map(({ id }) => id))
    for (const session of before) {
      if (ids.has(session.id)) continue
      this.left.count += 1
      if (!answered.some(isIt(session)))
        this.broke.push(`${session.name} left, and home's list hadn't it`)
      if (session.status !== "completed")
        this.broke.push(`${session.name} left unfinished`)
    }
    if (!isWhole || isCrossed || phone.pairing !== under) return
    const sees = phone.view().sessions
    const now = await list()
    for (const [name, { session, by }] of this.made) {
      if (by !== phone || this.deleted.has(name)) continue
      if (this.gone.get(phone)?.has(session.createdAt)) {
        if (
          !phone.own.some((s) => s.createdAt === session.createdAt) &&
          sees.some((s) => s.name === name)
        )
          this.broke.push(`${name} was let go, and shows`)
        continue
      }
      const isThere =
        phone.own.some((s) => s.name === name) ||
        now.some((s) => s.name === name)
      const shown = sees.filter((s) => s.name === name)
      if (isThere && shown.length !== 1)
        this.broke.push(`${name} shows ${String(shown.length)} times`)
      if (isThere && !shown.some(isIt(session)))
        this.broke.push(`${name} shows otherwise than as it was last changed`)
      if (shown.some((s) => s.id !== session.id))
        this.broke.push(`${name} shows under another id than this phone's`)
    }
  }

  private async does(
    what: (typeof DOES)[number],
    phone: TestPhone
  ): Promise<void> {
    switch (what) {
      case "finish": {
        this.count += 1
        const session = finished(`n${String(this.count)}`, this.count * 20 + 7)
        phone.own.push(session)
        this.made.set(session.name, { session, by: phone })
        return
      }
      case "finish shared": {
        const paused = this.pick(phone.own.filter((s) => s.status === "paused"))
        if (paused === undefined) return
        const which = this.phones.indexOf(phone)
        const at = new Date(
          Date.parse(paused.createdAt) + (11 + which) * 60_000
        ).toISOString()
        const session: SessionRecord = {
          ...paused,
          name: `${paused.name} by ${String(which)}`,
          status: "completed",
          completedAt: at,
          updatedAt: at,
        }
        phone.own = phone.own.map((s) => (s === paused ? session : s))
        this.made.set(session.name, { session, by: phone })
        return
      }
      case "change": {
        const was = this.pick(phone.own.filter((s) => s.status === "completed"))
        if (was === undefined) return
        this.count += 1
        const session: SessionRecord = {
          ...was,
          totalDurationMs: was.totalDurationMs + this.count,
          // Sent once its receipt is lost, home keeps it beside the one before.
          activities: [
            { activityId: "topik", config: { level: String(this.count) } },
          ],
          updatedAt: new Date(
            Date.UTC(2026, 11, 26, 0, 0, this.count)
          ).toISOString(),
        }
        phone.own = phone.own.map((s) => (s === was ? session : s))
        this.made.set(session.name, { session, by: phone })
        // Changed since home deleted it: sent again, it stands (C2841).
        this.deleted.delete(session.name)
        return
      }
      case "send": {
        if (phone.room === Infinity) await phone.send()
        return
      }
      case "read": {
        return this.read(phone)
      }
      case "let go": {
        // As the app does: only one home, asked now, holds as it is.
        const shown = this.pick(
          phone.view().sessions.filter((s) => s.status === "completed")
        )
        if (shown === undefined || phone.isAway || phone.room < Infinity) return
        const made = this.made.get(shown.name)
        if (made?.by !== phone) return
        if (!(await phone.home.list()).some(isIt(made.session))) return
        const isRow = phone.own.some(({ id }) => id === shown.id)
        if (!phone.letGo(shown.name)) return
        // Saved: killed before, it would show again, as a tap undone. One that
        // had left is marked in the database, which a kill doesn't undo.
        if (isRow) phone.save()
        this.gone.get(phone)?.add(made.session.createdAt)
        return
      }
      case "delete": {
        const there = this.pick(await phone.home.list())
        if (there === undefined) return
        await phone.home.remove(there.id)
        this.deleted.add(there.name)
        return
      }
      case "pair anew":
      case "other home": {
        this.pairings += 1
        phone.pairing = { kind: "paired", id: `p-${String(this.pairings)}` }
        if (what === "other home")
          phone.home =
            phone.home === this.homes[0] ? this.homes[1] : this.homes[0]
        return
      }
      case "fill": {
        phone.room =
          phone.room === Infinity ? Math.floor(this.random() * 900) : Infinity
        return
      }
      case "away": {
        phone.isAway = !phone.isAway
        return
      }
      case "save": {
        phone.save()
        return
      }
      case "kill": {
        phone.kill()
        return
      }
      case "close": {
        phone.writes = Math.floor(this.random() * 8)
        await this.read(phone)
        phone.start()
        return
      }
      case "during": {
        const other = this.phones.find((p) => p !== phone) ?? phone
        const next = this.pick([
          "send",
          "change",
          "pair anew",
          "finish",
        ] as const)
        const who = this.random() < 0.5 ? phone : other
        this.steps.push(
          `  ${String(next)} by ${String(this.phones.indexOf(who))}`
        )
        phone.onAnswer = async (): Promise<void> => {
          phone.onAnswer = (): void => undefined
          if (next !== undefined) await this.does(next, who)
        }
        return this.read(phone, true)
      }
      default: {
        return assertNever(what)
      }
    }
  }

  async run(): Promise<void> {
    for (let i = 0; i < STEPS && this.broke.length === 0; i += 1) {
      const what = this.pick(DOES) ?? "read"
      const phone = this.pick(this.phones) ?? this.phones[0]
      this.steps.push(`${what} ${String(this.phones.indexOf(phone))}`)
      await this.does(what, phone)
      await this.check()
    }
    // All well again: each phone has its own, and no more rows than it keeps.
    for (const phone of this.phones) {
      Object.assign(phone, { room: Infinity, isAway: false })
      await phone.send()
      await this.read(phone)
      await this.check()
    }
  }
}

const RUNS = Number(process.env.LEAVE_RUNS ?? 60)
const SEED = Number(process.env.LEAVE_SEED ?? 1)
/** One where home comes to hold two copies of a session that differ, which few orders reach. */
const TWO_COPIES = 450

it("SOL1: loses no session and hides none, in random orders over two phones and two homes", async () => {
  let left = 0
  const seeds = Array.from({ length: RUNS }, (_, i) => SEED + i)
  for (const seed of SEED === 1 ? [...seeds, TWO_COPIES] : seeds) {
    const next = unitIntervalsBySeed(seed)
    const homes = [await openHome(), await openHome()] as const
    for (const { ties } of homes) ties.isFirstLast = next() < 0.5
    const world = new World(homes, next)
    await world.run()
    left += world.left.count
    expect(
      world.broke,
      `seed ${String(seed)}:\n${world.steps.join("\n")}`
    ).toEqual([])
  }
  // The orders do reach a session leaving, often.
  if (RUNS >= 60) expect(left).toBeGreaterThan(RUNS)
}, 60_000)
