/**
 * LG2 (#4277) over two phones and one home, in random orders of playing,
 * closing, sending, reading and letting go, with home put back from an older
 * backup: what a phone made is always on that phone or at home, whole, and
 * home ends with all of it, once.
 */
import type { HomeAnswer, HomeCall, KeyedStorage } from "@some-ui/core-utils"
import {
  canonicalJson,
  inMemoryStorage,
  isRecord,
  sha256Hex,
} from "@some-ui/core-utils"
import type { Played, RoundsStore, Session } from "@some-ui/rust-rounds"
import {
  keptGoing,
  keptRounds,
  LOG_SCHEMA,
  readPlayed,
  RoundLogSchema,
  UNHEARD,
} from "@some-ui/rust-rounds"
import { expect, it } from "vitest"
import { z } from "zod"

import type { HomeCopy } from "@/lib/home-link/home-copy"
import type { Listed } from "@/lib/home-link/listed-copy"
import { roundLogCopy } from "@/lib/home-link/round-log-copy"
import { heldSitting, sendRustKept } from "@/lib/home-link/rust-kept"
import { readSent } from "@/lib/home-link/sent"
import type { SittingPorts } from "@/lib/home-link/sittings-let-go"
import { askThenLetGo } from "@/lib/home-link/sittings-let-go"
import { offerLost } from "@/lib/home-link/sittings-offer"
import type { Asked } from "@/lib/home-link/while-busy"

/** The same numbers for the same `seed` (mulberry32). */
function seeded(seed: number): (below: number) => number {
  let at = seed
  return (below) => {
    at = (at + 0x6d2b79f5) | 0
    let t = Math.imul(at ^ (at >>> 15), 1 | at)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) % below
  }
}

const bodyOf = (session: Session): unknown => ({
  schema: LOG_SCHEMA,
  ...session,
})

const HomeSession = z
  .looseObject({ schema: z.literal(LOG_SCHEMA) })
  .transform(({ schema, ...session }) => ({ schema, sessions: [session] }))
  .pipe(RoundLogSchema)
  .transform(
    ({ sessions }) => z.tuple([z.custom<Session>()]).parse(sessions)[0]
  )

/** A sitting as home holds it, by its text. */
const sessionOf = (text: string): Session => HomeSession.parse(JSON.parse(text))

/**
 * Whether `grown` goes on from `held`, as paulgsc/server's `extends` says it,
 * apart from the phone's own `isEarlier`: the same start, and each list
 * beginning with what it held.
 */
function goesOn(held: string, grown: string): boolean {
  const [was, now] = [sessionOf(held), sessionOf(grown)]
  const begins = (
    a: ReadonlyArray<unknown>,
    b: ReadonlyArray<unknown>
  ): boolean =>
    a.every((each, n) => JSON.stringify(each) === JSON.stringify(b[n]))
  return (
    was.startedAt === now.startedAt &&
    begins(was.cards, now.cards) &&
    begins(was.pinned, now.pinned) &&
    begins(was.fromMyDesk, now.fromMyDesk) &&
    begins(was.tutorGuessedWrong, now.tutorGuessedWrong)
  )
}

/** Home's log as paulgsc/server keeps it: a sitting only grows, and nothing is deleted. */
class Home {
  held = new Map<string, string>()
  backup = new Map<string, string>()
  isAway = false
  /** Bodies it refused as neither the same nor longer. */
  readonly refused: Array<string> = []

  readonly call: HomeCall = (method, path, body) => {
    if (this.isAway) return Promise.reject(new Error("no answer"))
    const id = path.split("/").at(-1) ?? ""
    if (method === "GET") {
      const text = this.held.get(id)
      return Promise.resolve(
        text === undefined
          ? { status: 404, body: "" }
          : { status: 200, body: text }
      )
    }
    const text = String(body)
    const was = this.held.get(id)
    if (was !== undefined && was !== text && !goesOn(was, text)) {
      this.refused.push(id)
      return Promise.resolve({ status: 409, body: "{}" })
    }
    this.held.set(id, text)
    return Promise.resolve({ status: 201, body: JSON.stringify({ id }) })
  }

  async list(): Promise<ReadonlyArray<unknown>> {
    return Promise.all(
      [...this.held].map(async ([id, text]) => {
        const session: unknown = JSON.parse(text)
        return {
          id,
          sha256: await sha256Hex(text),
          startedAt: isRecord(session) ? session.startedAt : "",
        }
      })
    )
  }

  /** What was played over all it holds. */
  played(): unknown {
    const sessions = [...this.held.values()].map(sessionOf)
    const last = new Map<string, { round: string; card: string; at: string }>()
    for (const { cards } of sessions)
      for (const each of cards) {
        const was = last.get(each.card)
        if (was === undefined || each.at > was.at) last.set(each.card, each)
      }
    return {
      cards: [...last.values()].map(({ round, card, at }) => ({
        round,
        card,
        lastAt: at,
      })),
      notes: [],
      pastes: [],
    }
  }
}

const answered = (body: unknown): Asked => {
  const answer: HomeAnswer = {
    status: 200,
    body: typeof body === "string" ? body : JSON.stringify(body),
  }
  return { kind: "answered", answer }
}

let clock = 0
const now = (): string =>
  new Date(Date.UTC(2026, 0, 1) + (clock += 60_000)).toISOString()

class Phone {
  /** The page's storage as this launch has it: each launch's own object. */
  private storage: KeyedStorage
  private store: RoundsStore
  private copy: HomeCopy
  private offering: Promise<unknown> = Promise.resolve()
  private playing = 0
  private played = UNHEARD
  /** Everything it ever played, by sitting. */
  readonly made = new Map<string, Array<string>>()

  constructor(
    readonly name: string,
    private readonly home: Home,
    private readonly isOffering: boolean,
    private readonly disk: KeyedStorage = inMemoryStorage()
  ) {
    ;[this.storage, this.store, this.copy] = this.opened()
  }

  private opened(): [KeyedStorage, RoundsStore, HomeCopy] {
    const { disk, home } = this
    const storage: KeyedStorage = {
      getItem: (key) => disk.getItem(key),
      setItem: (key, value) => disk.setItem(key, value),
      removeItem: (key) => disk.removeItem(key),
    }
    const store = keptRounds(storage)
    const askOne = (id: string): Promise<Asked> =>
      home.isAway
        ? Promise.resolve({ kind: "unreachable" })
        : Promise.resolve(answered(home.held.get(id) ?? "{}"))
    const copy: HomeCopy = roundLogCopy({
      key: "copy",
      storage: () => storage,
      inFront: () => true,
      pairing: () => ({ kind: "paired", id: this.name }),
      watchPairing: () => (): void => undefined,
      askList: async () =>
        home.isAway
          ? { kind: "unreachable" }
          : answered({ sessions: await home.list() }),
      askOne,
      own: () => new Set(store.open().log.sessions.map(({ id }) => id)),
      listed: (all: ReadonlyArray<Listed>, under) => {
        if (!this.isOffering) return
        this.offering = offerLost(
          {
            storage,
            store,
            copied: copy.held,
            adopt: copy.adopt,
            askOne,
            stands: () => true,
          },
          all,
          under
        )
      },
    })
    return [storage, store, copy]
  }

  relaunch(): void {
    ;[this.storage, this.store, this.copy] = this.opened()
    this.playing += 1
  }

  play(): void {
    const id = `${this.name}-${String(this.playing)}`
    const at = now()
    const card = `c${String(clock % 7)}`
    this.store.append(
      { id, startedAt: "2026-01-01T00:00:00.000Z" },
      {
        kind: "card",
        guessedWrong: false,
        event: {
          round: "indexing-01",
          card,
          at,
          picked: null,
          note: null,
          refines: null,
          skipped: false,
          rustc: null,
        },
      }
    )
    this.made.set(id, [...(this.made.get(id) ?? []), at])
  }

  async send(): Promise<void> {
    await sendRustKept(
      this.home.call,
      keptGoing(this.storage, 0, true),
      this.storage,
      this.name
    ).catch(() => undefined)
  }

  async readList(): Promise<void> {
    await this.copy.refresh()
    await this.offering
  }

  hear(): void {
    if (!this.home.isAway)
      this.played = readPlayed(this.home.played()) ?? UNHEARD
  }

  async letGo(): Promise<void> {
    const { storage, store, copy, name } = this
    const ports = (): SittingPorts => {
      const sent = readSent(storage, name)
      return {
        store,
        homeHolds: (session): boolean => heldSitting(sent, session),
        soundWaits: (): boolean => false,
        played: (): Played => this.played,
        adopt: (sessions): void =>
          copy.adopt(sessions.map((each) => ({ schema: LOG_SCHEMA, ...each }))),
        noteLeft: (): void => undefined,
      }
    }
    const asked = askThenLetGo(this.home.call, storage, name, ports)
    await asked.catch(() => undefined)
  }

  /** The moments of each of its own sittings it holds, in its log or its copy. */
  holds(id: string): ReadonlyArray<string> {
    const all = [
      ...this.store.open().log.sessions.map(bodyOf),
      ...this.copy.held(),
    ]
    return all.flatMap((each) =>
      isRecord(each) && each.id === id ? momentsIn(each) : []
    )
  }

  logged(): number {
    return this.store.open().log.sessions.length
  }
}

const momentsIn = (session: unknown): ReadonlyArray<string> =>
  isRecord(session) && Array.isArray(session.cards)
    ? session.cards.flatMap((card: unknown) =>
        isRecord(card) && typeof card.at === "string" ? [card.at] : []
      )
    : []

/** One run of `steps` random steps; what home lacks at the end, by phone. */
async function run(
  seed: number,
  isOffering: boolean
): Promise<{ lacking: Array<string>; restored: number }> {
  const pick = seeded(seed)
  const home = new Home()
  const [a, b] = [
    new Phone("a", home, isOffering),
    new Phone("b", home, isOffering),
  ]
  const phones = [a, b]
  let restored = 0
  for (let n = 0; n < 60; n += 1) {
    const phone = pick(2) === 0 ? a : b
    const step = pick(13)
    if (step <= 2) phone.play()
    else if (step === 3) phone.relaunch()
    else if (step <= 5) await phone.send()
    else if (step === 6) await phone.readList()
    else if (step === 7) phone.hear()
    else if (step <= 9) await phone.letGo()
    else if (step === 12) {
      // All at once, as the app coming to the front starts them.
      const running = phone.send().then(() => phone.letGo())
      const reading = phone.readList()
      await running
      await reading
    } else if (step === 10) home.isAway = !home.isAway
    else if (pick(2) === 0) home.backup = new Map(home.held)
    else {
      home.held = new Map(home.backup)
      restored += 1
    }
    // On its phone or at home at every step, whole, whatever home lost.
    if (isOffering)
      for (const each of phones)
        for (const [id, moments] of each.made) {
          const there = momentsIn(JSON.parse(home.held.get(id) ?? "{}"))
          const either = new Set([...each.holds(id), ...there])
          expect(
            moments.filter((at) => !either.has(at)),
            `seed ${String(seed)}, step ${String(n)}, ${id}`
          ).toEqual([])
        }
  }
  // Left alone with home in reach, everything settles.
  home.isAway = false
  for (let round = 0; round < 4; round += 1)
    for (const phone of phones) {
      phone.relaunch()
      await phone.readList()
      await phone.send()
      phone.hear()
      await phone.letGo()
    }
  const lacking = phones.flatMap((phone) =>
    [...phone.made].flatMap(([id, moments]) =>
      canonicalJson(momentsIn(JSON.parse(home.held.get(id) ?? "{}"))) ===
      canonicalJson(moments)
        ? []
        : [id]
    )
  )
  if (isOffering) {
    // Nothing twice, nothing home refused, and nothing left to send.
    expect(home.held.size, String(seed)).toBe(
      phones.reduce((sum, { made }) => sum + made.size, 0)
    )
    expect(home.refused, String(seed)).toEqual([])
    expect(phones.map((phone) => phone.logged())).toEqual([0, 0])
  }
  return { lacking, restored }
}

it("ends with every sitting at home, whole and once, in 150 random orders with home put back", async () => {
  let restored = 0
  for (let seed = 1; seed <= 150; seed += 1) {
    const done = await run(seed, true)
    expect(done.lacking, `seed ${String(seed)}`).toEqual([])
    restored += done.restored
  }
  expect(restored).toBeGreaterThan(100)
})

it("would lose some without offering them again", async () => {
  let lost = 0
  for (let seed = 1; seed <= 150; seed += 1)
    lost += (await run(seed, false)).lacking.length
  expect(lost).toBeGreaterThan(20)
})
