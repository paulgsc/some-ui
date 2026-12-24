/**
 * What home says was played, kept on the phone (HS8, #4277): two phones and
 * one home, read before and after each sends, away, unpaired, paired again,
 * and past the room the copy has.
 */
import type { HomeAnswer, KeyedStorage } from "@some-ui/core-utils"
import { inMemoryStorage } from "@some-ui/core-utils"
import { NOTHING_PLAYED, UNHEARD } from "@some-ui/rust-rounds"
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
  /** The app closed and opened again on the same storage. */
  readonly reopened: () => PlayedCopy
}

const PAIRED: Pairing = { kind: "paired", id: "one" }

function phone(first: (() => HomeAnswer) | null, maxBytes?: number): Phone {
  const storage: KeyedStorage = inMemoryStorage()
  let answer = first
  let pairing = PAIRED
  const open = (): PlayedCopy =>
    roundPlayedCopy({
      key: "played",
      storage: () => storage,
      inFront: () => true,
      pairing: () => pairing,
      watchPairing: () => (): void => undefined,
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
    expect(a.played()).toBe(UNHEARD)
    home.take({ card: "a", lastAt: at(1), note: "note-1" })
    await b.refresh()
    home.take({ card: "a", lastAt: at(3) }, { card: "b", lastAt: at(2) })
    expect([...b.played().lastAt]).toEqual([["indexing-01/a", at(1)]])
    for (const each of [a, b]) {
      await each.refresh()
      expect([...each.played().lastAt]).toEqual([
        ["indexing-01/a", at(3)],
        ["indexing-01/b", at(2)],
      ])
      expect([...each.played().notes]).toEqual(["note-1"])
      expect(each.played().missing).toEqual({ cards: null, names: null })
    }
  })

  it("that nothing was played is known, and isn't the same as not having heard", async () => {
    const a = phone(oneHome().answer)
    await a.refresh()
    expect(a.played()).toEqual(NOTHING_PLAYED)
  })

  it("stays as last said while home is away, older or unreadable, through a restart, and is the same object until it moves", async () => {
    const home = oneHome()
    home.take({ card: "a", lastAt: at(1) })
    const a = phone(home.answer)
    await a.refresh()
    const said = a.played()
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
      expect(a.played()).toBe(said)
    }
    expect(a.reopened().played()).toEqual(said)
  })

  it("is this phone's own alone with no home, and not known again under another pairing", async () => {
    const home = oneHome()
    home.take({ card: "a", lastAt: at(1) })
    const a = phone(home.answer)
    await a.refresh()
    a.pair({ kind: "unpaired" })
    expect(a.played()).toBe(NOTHING_PLAYED)
    a.pair({ kind: "paired", id: "two" })
    expect(a.played()).toBe(UNHEARD)
  })

  it("keeps the cards played last past its room, says the rest aren't known, and tells the native log", async () => {
    const home = oneHome()
    for (let n = 0; n < 50; n += 1)
      home.take({ card: `c${String(n)}`, lastAt: at(n), note: `n${String(n)}` })
    const a = phone(home.answer, 1_000)
    await a.refresh()
    const { lastAt, notes, missing } = a.played()
    expect(missing).toEqual({ cards: "no-room", names: "no-room" })
    expect(notes.size).toBe(0)
    expect(lastAt.size).toBeGreaterThan(5)
    expect([...lastAt.values()]).toEqual(
      Array.from({ length: lastAt.size }, (_, n) => at(49 - n))
    )
    expect(reported).toHaveBeenCalledOnce()
    expect(a.reopened().played()).toEqual(a.played())
  })
})
