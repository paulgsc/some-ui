/**
 * @vitest-environment jsdom
 *
 * NRB1 (#4281), generated: two phones on one home give, change, take back and
 * let go the answers of two sessions, in any order with their sends (whole,
 * away), reads, restarts, sessions leaving and named, and the copy losing its
 * room. Each is the app's own stores over a `localStorage` of its own.
 */
import { sessionRecord } from "@/test-support/session-record"
import { inMemoryStorage } from "@some-ui/core-utils"
import { afterAll, describe, expect, it } from "vitest"

import type { HomeCopy } from "@/lib/home-link/home-copy"
import type { Pairing } from "@/lib/home-link/model"
import { answersHeldAtHome, onNotesAcked } from "@/lib/home-link/session-notes"
import { answersIn, sessionNotesCopy } from "@/lib/home-link/session-notes-copy"
import type { Answers } from "@/lib/session-reflection"
import {
  answersOf,
  REFLECTION_LIMIT,
  reflections,
} from "@/lib/session-reflection"

import { homeOf, runNotes } from "./session-notes-home"

const SESSIONS = ["s1", "s2"] as const
const WAYS = {
  worthwhile: ["yes", "no", "somewhat"],
  difficulty: ["right", "too-easy", "too-hard"],
  enthusiasm: ["keen", "neutral", "drained"],
} as const
const KEYS = ["worthwhile", "difficulty", "enthusiasm"] as const
const OPS = [
  "tap",
  "tap",
  "tap",
  "take back",
  "let go",
  "run",
  "run",
  "run away",
  "read",
  "read",
  "restart",
  "session leaves",
  "named",
  "copy lost",
] as const

/** Numbers from `seed`, the same each time. */
function numbers(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    let mixed = state ^ (state >>> 15)
    mixed = Math.imul(mixed, 2246822519)
    return ((mixed ^ (mixed >>> 13)) >>> 0) % below
  }
}

type Phone = {
  readonly name: string
  readonly pairing: Extract<Pairing, { kind: "paired" }>
  /** Its clock, minutes from the other's. */
  readonly skew: number
  page: Record<string, string>
  storage: ReturnType<typeof inMemoryStorage>
  copy: HomeCopy
  readonly here: Set<string>
  /** The givings its person took back or let go: they never show here again. */
  readonly gone: Set<string>
  /** The givings home answered this phone that it holds. */
  readonly heard: Set<string>
}

type Op = (typeof OPS)[number]
/** What is done, where, and what showed there. */
type At = {
  readonly phone: Phone
  readonly session: string
  readonly was: Answers
  readonly sets: ReadonlyArray<string>
}

const givingOf = (set: object): string =>
  `${String(Reflect.get(set, "id"))} ${String(Reflect.get(set, "createdAt"))}`

let unsubscribe = (): void => undefined
afterAll(() => {
  unsubscribe()
})

const answersNow = (session: string): Answers =>
  answersOf(reflections.getSnapshot().read, session)?.answers ?? {}
const setsNow = (session: string): ReadonlyArray<string> =>
  reflections
    .getSnapshot()
    .read.filter((r) => r.sessionId === session && r.body.kind === "answers")
    .map(({ id, createdAt }) => `${id} ${createdAt}`)

/** Plays `steps` things from `seed`, then has both send and read till still. */
async function play(seed: number, steps: number): Promise<void> {
  unsubscribe()
  localStorage.clear()
  const next = numbers(seed)
  next(1)
  const pick = <T>(of: ReadonlyArray<T>): T => {
    const one = of[next(of.length)]
    if (one === undefined) throw new Error("nothing to pick")
    return one
  }
  const home = homeOf()
  const said: Array<string> = [`seed ${String(seed)}`]
  const copyOf = (phone: Pick<Phone, "storage" | "pairing">): HomeCopy => {
    const { storage, pairing } = phone
    return sessionNotesCopy({
      key: "copy",
      storage: () => storage,
      inFront: () => true,
      pairing: () => pairing,
      watchPairing: () => (): void => undefined,
      ask: home.ask,
    })
  }
  const phoneOf = (name: string): Phone => {
    const storage = inMemoryStorage()
    const pairing = { kind: "paired", id: name } as const
    return {
      name,
      pairing,
      skew: next(40) - 20,
      page: {},
      storage,
      copy: copyOf({ storage, pairing }),
      here: new Set(SESSIONS),
      gone: new Set(),
      heard: new Set(),
    }
  }
  const phones = [phoneOf("A"), phoneOf("B")] as const
  let now: Phone | null = null
  const wire = ({ copy, pairing }: Phone): void => {
    onNotesAcked(copy.adopt)
    reflections.fromHome({
      held: () => [],
      answers: answersIn(copy.held),
      heldAnswers: () => answersHeldAtHome(pairing),
      subscribe: copy.subscribe,
      watch: () => (): void => undefined,
      sweep: () => true,
      mayHoldAnswers: () => true,
    })
  }
  /** Puts `phone`'s own storage under the app. */
  const hold = (phone: Phone): void => {
    if (now === phone) return
    if (now !== null) now.page = { ...localStorage }
    localStorage.clear()
    for (const [key, value] of Object.entries(phone.page))
      localStorage.setItem(key, value)
    now = phone
    wire(phone)
  }
  let minute = 0
  const time = ({ skew, name }: Phone): Date => {
    minute += 1
    const at = Date.UTC(2026, 11, 20, 9, minute + skew, name === "A" ? 0 : 30)
    return new Date(at)
  }
  const run = async (
    phone: Phone,
    reached: "all" | "none" = "all"
  ): Promise<void> => {
    hold(phone)
    const sessions = [...phone.here].map((id) => sessionRecord({ id }))
    const was = home.rows().length
    const before = new Map(home.rows().map((row) => [row.key, row.body]))
    await runNotes({ home, pairing: phone.pairing.id, sessions, reached })
    for (const { key, body } of home.rows().slice(was)) {
      const set = givingOf(body)
      const stood = before.get(key)
      // One home said it had goes again only over itself.
      if (phone.heard.has(set) && stood !== undefined)
        expect(givingOf(stood), said.join("\n")).toBe(set)
      phone.heard.add(set)
    }
  }
  const check = (phone: Phone): void => {
    for (const session of SESSIONS)
      for (const set of setsNow(session))
        expect(phone.gone.has(set), said.join("\n")).toBe(false)
  }
  for (const phone of phones) {
    hold(phone)
    // Newer than any answer here, so an answered session's may leave.
    for (let n = 0; n < REFLECTION_LIMIT; n += 1)
      reflections.keep({
        id: `t${String(n)}`,
        sessionId: "other",
        createdAt: new Date(Date.UTC(2027, 0, 1, 0, 0, n)).toISOString(),
        atMs: null,
        body: { kind: "text", text: "x" },
      })
  }
  unsubscribe = reflections.subscribe(() => undefined)

  const wipes = ({ phone, sets }: At): void => {
    for (const set of sets) phone.gone.add(set)
  }
  const starts = (phone: Phone): void => {
    phone.copy = copyOf(phone)
    wire(phone)
  }
  const does: Record<Op, (at: At) => unknown> = {
    tap: ({ phone, session, was }) => {
      const key = pick(KEYS)
      const value = pick(WAYS[key])
      reflections.answer(session, key, value, null, time(phone))
      // Every answer that showed stays with the one tapped.
      expect(answersNow(session), said.join("\n")).toEqual({
        ...was,
        [key]: value,
      })
    },
    "take back": (at) => {
      for (const key of KEYS)
        if (key in at.was)
          reflections.answer(at.session, key, null, null, time(at.phone))
      wipes(at)
    },
    "let go": (at) => {
      const ids = at.sets.map((set) => set.split(" ")[0] ?? "")
      expect(reflections.letGo(ids), said.join("\n")).toBe(true)
      wipes(at)
    },
    run: ({ phone }) => run(phone),
    "run away": ({ phone }) => run(phone, "none"),
    read: ({ phone }) => phone.copy.refresh(),
    "copy lost": ({ phone }) => {
      phone.storage = inMemoryStorage()
      starts(phone)
    },
    restart: ({ phone }) => {
      starts(phone)
    },
    "session leaves": ({ phone, session }) => phone.here.delete(session),
    named: ({ session }) => {
      reflections.nameAnswers((id) =>
        id === session ? { homeSessionIds: [`home-${id}`] } : {}
      )
    },
  }

  for (let step = 0; step < steps; step += 1) {
    const phone = pick(phones)
    const session = pick(SESSIONS)
    const op = pick(OPS)
    hold(phone)
    const was = answersNow(session)
    said.push(`${phone.name} ${op} ${session} ${JSON.stringify(was)}`)
    await does[op]({ phone, session, was, sets: setsNow(session) })
    check(phone)
  }

  // Everything sent by each, once: the last to reach home stands.
  for (const phone of phones) await run(phone)
  const stood = home.rows().length
  for (const phone of [...phones, ...phones]) {
    await run(phone)
    await phone.copy.refresh()
    check(phone)
  }
  // And no set goes again.
  expect(home.rows().length, said.join("\n")).toBe(stood)
  for (const session of SESSIONS) {
    const [a, b] = phones
    hold(a)
    const onA = answersNow(session)
    const goneOnA = setsNow(session).length === 0
    hold(b)
    // One let go on a phone alone stays on the other.
    if (!goneOnA && setsNow(session).length > 0)
      expect(answersNow(session), said.join("\n")).toEqual(onA)
  }
}

describe("a session's answers, given on two phones", () => {
  it.each(Array.from({ length: 10 }, (_, n) => n))(
    "come to stand the same on both, none taken back or let go shows again, and none home had goes over another's (%i)",
    async (batch) => {
      for (let n = 0; n < 40; n += 1)
        await play(batch * 1000 + n + 1, 4 + (n % 18))
    }
  )
})
