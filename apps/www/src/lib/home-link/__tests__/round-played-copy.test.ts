/**
 * What home says was played, kept on the phone (HS8, #4277): two phones and
 * one home, read before and after each sends, away, unpaired, paired again,
 * and past the room the copy has.
 */
import type { HomeAnswer, KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { NOTHING_PLAYED, READING_HOME, UNHEARD } from "@some-ui/rust-rounds"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Pairing } from "@/lib/home-link/model"
import type { PlayedCopy } from "@/lib/home-link/round-played-copy"
import { roundPlayedCopy } from "@/lib/home-link/round-played-copy"
import type { Asked } from "@/lib/home-link/while-busy"

const reported = vi.hoisted(() => vi.fn())
vi.mock("@some-ui/intent-kit", async (original) => ({
  ...(await original<object>()),
  reportFailure: reported,
}))

beforeEach(() => {
  reported.mockClear()
})

type Play = { card: string; lastAt: string; note?: string }

/** A home answering `GET /rust-round-log/played` over every play sent it. */
function oneHome(): {
  take: (...plays: ReadonlyArray<Play>) => void
  answer: () => HomeAnswer
} {
  const plays: Array<Play> = []
  return {
    take: (...more): void => void plays.push(...more),
    answer: (): HomeAnswer => {
      const last = new Map<string, string>()
      for (const { card, lastAt } of plays)
        if (lastAt > (last.get(card) ?? "")) last.set(card, lastAt)
      return {
        status: 200,
        body: JSON.stringify({
          cards: [...last].map(([card, lastAt]) => ({
            round: "indexing-01",
            card,
            lastAt,
          })),
          notes: plays.flatMap(({ note }) =>
            note === undefined ? [] : [note]
          ),
          pastes: [],
        }),
      }
    },
  }
}

type Phone = PlayedCopy & {
  /** What home answers this phone from now on; null when it doesn't. */
  readonly home: (answer: (() => HomeAnswer) | null) => void
  readonly pair: (pairing: Pairing) => void
  /** Whether sittings of its own left for a home it isn't paired with now. */
  readonly elsewhere: (is: boolean) => void
  /** Its pairing is there, and can't be read just now. */
  readonly unread: () => void
  /** The app closed and opened again on the same storage. */
  readonly reopened: () => PlayedCopy
}

const PAIRED: Pairing = { kind: "paired", id: "one" }

function phone(first: (() => HomeAnswer) | null, maxBytes?: number): Phone {
  const storage: KeyedStorage = inMemoryStorage()
  let answer = first
  let pairing = PAIRED
  let gone = false
  let isUnread = false
  const heard = new Set<() => void>()
  const open = (): PlayedCopy =>
    roundPlayedCopy({
      isElsewhere: () => gone,
      key: "played",
      storage: () => storage,
      inFront: () => true,
      pairing: () => pairing,
      isUnread: () => isUnread,
      watchPairing: (listener) => {
        heard.add(listener)
        return (): void => void heard.delete(listener)
      },
      ask: (): Promise<Asked> =>
        Promise.resolve(
          answer === null
            ? { kind: "unreachable" }
            : { kind: "answered", answer: answer() }
        ),
      ...(maxBytes === undefined ? {} : { maxBytes }),
    })
  return {
    ...open(),
    home: (next): void => {
      answer = next
    },
    pair: (next): void => {
      pairing = next
      isUnread = false
      for (const listener of heard) listener()
    },
    unread: (): void => {
      pairing = { kind: "unpaired" }
      isUnread = true
      for (const listener of heard) listener()
    },
    elsewhere: (is): void => {
      gone = is
    },
    reopened: open,
  }
}

const at = (n: number): string =>
  new Date(Date.UTC(2026, 11, 20, 9, n)).toISOString()

describe("what home says was played", () => {
  it("is not known until home has said, and each phone's plays are both phones' once sent", async () => {
    const home = oneHome()
    const [a, b] = [phone(home.answer), phone(home.answer)]
    expect(a.getSnapshot()).toBe(UNHEARD)
    home.take({ card: "a", lastAt: at(1), note: "note-1" })
    await b.refresh()
    home.take({ card: "a", lastAt: at(3) }, { card: "b", lastAt: at(2) })
    expect([...b.getSnapshot().lastAt]).toEqual([["indexing-01/a", at(1)]])
    for (const each of [a, b]) {
      await each.refresh()
      expect([...each.getSnapshot().lastAt]).toEqual([
        ["indexing-01/a", at(3)],
        ["indexing-01/b", at(2)],
      ])
      expect([...each.getSnapshot().notes]).toEqual(["note-1"])
      expect(each.getSnapshot().missing).toEqual({ cards: null, names: null })
    }
  })

  it("that nothing was played is known, and isn't the same as not having heard", async () => {
    const a = phone(oneHome().answer)
    await a.refresh()
    expect(a.getSnapshot()).toEqual(NOTHING_PLAYED)
  })

  it("stays as last said while home is away, older or unreadable, through a restart, and is the same object until it moves", async () => {
    const home = oneHome()
    home.take({ card: "a", lastAt: at(1) })
    const a = phone(home.answer)
    await a.refresh()
    const said = a.getSnapshot()
    const odd: ReadonlyArray<(() => HomeAnswer) | null> = [
      null,
      (): HomeAnswer => ({ status: 404, body: "" }),
      (): HomeAnswer => ({ status: 500, body: "" }),
      (): HomeAnswer => ({ status: 200, body: '{"cards":[]}' }),
      home.answer,
    ]
    for (const answer of odd) {
      a.home(answer)
      await a.refresh()
      expect(a.getSnapshot()).toBe(said)
    }
    expect(a.reopened().getSnapshot()).toEqual(said)
  })

  it("is this phone's own alone with no home, and not known again under another pairing", async () => {
    const home = oneHome()
    home.take({ card: "a", lastAt: at(1) })
    const a = phone(home.answer)
    await a.refresh()
    a.pair({ kind: "unpaired" })
    expect(a.getSnapshot()).toBe(NOTHING_PLAYED)
    a.pair({ kind: "paired", id: "two" })
    expect(a.getSnapshot()).toBe(UNHEARD)
  })

  it("says some is elsewhere once sittings left for a home it isn't paired with, with no home or another", async () => {
    const home = oneHome()
    const a = phone(home.answer)
    a.elsewhere(true)
    a.pair({ kind: "unpaired" })
    const missing = { cards: "elsewhere", names: "elsewhere" }
    expect(a.getSnapshot()).toEqual({ ...NOTHING_PLAYED, missing })
    expect(a.getSnapshot()).toBe(a.getSnapshot())
    a.pair({ kind: "paired", id: "two" })
    expect(a.getSnapshot()).toBe(UNHEARD)
    home.take({ card: "a", lastAt: at(1) })
    await a.refresh()
    expect(a.getSnapshot().lastAt.size).toBe(1)
    expect(a.getSnapshot().missing).toEqual(missing)
    // What this home says stands alone for what may leave for it.
    expect(a.heard().missing).toEqual({ cards: null, names: null })
    a.elsewhere(false)
    expect(a.getSnapshot()).toBe(a.heard())
    // Until the pairing is read, the kept answer may be another home's.
    a.pair({ kind: "reading" })
    expect(a.getSnapshot()).toBe(READING_HOME)
  })

  it("isn't known while the phone can't read the pairing it has, and is again once it can", async () => {
    const home = oneHome()
    home.take({ card: "a", lastAt: at(1) })
    const a = phone(home.answer)
    await a.refresh()
    const said = a.getSnapshot()
    a.pair({ kind: "reading" })
    a.unread()
    expect(a.getSnapshot()).toBe(UNHEARD)
    a.pair(PAIRED)
    expect(a.getSnapshot()).toBe(said)
  })

  it("tells who listens as the phone comes to know whether it has a home", () => {
    const a = phone(null)
    a.pair({ kind: "reading" })
    const said: Array<unknown> = []
    const stop = a.subscribe(() => said.push(a.getSnapshot()))
    a.pair({ kind: "unpaired" })
    expect(said).toEqual([NOTHING_PLAYED])
    stop()
    a.pair(PAIRED)
    expect(said).toHaveLength(1)
  })

  it("keeps the cards played last past its room, says the rest aren't known, and tells the native log", async () => {
    const home = oneHome()
    for (let n = 0; n < 50; n += 1)
      home.take({ card: `c${String(n)}`, lastAt: at(n), note: `n${String(n)}` })
    const a = phone(home.answer, 1_000)
    await a.refresh()
    const { lastAt, notes, missing } = a.getSnapshot()
    expect(missing).toEqual({ cards: "no-room", names: "no-room" })
    expect(notes.size).toBe(0)
    expect(lastAt.size).toBeGreaterThan(5)
    expect([...lastAt.values()]).toEqual(
      Array.from({ length: lastAt.size }, (_, n) => at(49 - n))
    )
    await a.refresh()
    // Told once, not again for the same answer.
    expect(reported).toHaveBeenCalledOnce()
    expect(a.reopened().getSnapshot()).toEqual(a.getSnapshot())
  })

  it("is kept at every size, never let go whole, and tells the native log when names alone go", async () => {
    const home = oneHome()
    for (let n = 0; n < 12; n += 1)
      home.take({ card: `c${String(n)}`, lastAt: at(n), note: `n${String(n)}` })
    for (let max = 150; max < 1_300; max += 1) {
      reported.mockClear()
      const a = phone(home.answer, max)
      await a.refresh()
      const { missing } = a.getSnapshot()
      expect(["no-room", null], String(max)).toContain(missing.cards)
      expect(reported.mock.calls.length, String(max)).toBe(
        missing.names === "no-room" ? 1 : 0
      )
    }
  })
})
