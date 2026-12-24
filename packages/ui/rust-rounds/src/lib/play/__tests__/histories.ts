/**
 * Histories of the cards, made up and the same every time: what two phones
 * PUT to home, sitting by sitting, for `played.fixture.json`. `written`
 * names the ways a history can go that matter to the fold; `madeUp` are
 * many more, drawn from a seed.
 */
import type { CardEvent, Session } from "@rust-rounds/lib/formats"
import { LOG_SCHEMA } from "@rust-rounds/lib/formats"

/** A sitting as a phone sends it. */
export type Put = Session & { readonly schema: typeof LOG_SCHEMA }

export type History = {
  readonly name: string
  /** In the order home took them: the same id again is a sitting that grew. */
  readonly puts: ReadonlyArray<Put>
}

const at = (minute: number): string =>
  new Date(Date.UTC(2026, 9, 30, 8) + minute * 60_000).toISOString()

const card = (
  round: string,
  name: string,
  minute: number,
  over: Partial<CardEvent> = {}
): CardEvent => ({
  round,
  card: name,
  at: at(minute),
  picked: null,
  note: null,
  refines: null,
  skipped: false,
  rustc: null,
  ...over,
})

const sitting = (
  id: string,
  minute: number,
  over: Partial<Omit<Session, "id">> = {}
): Put => ({
  schema: LOG_SCHEMA,
  id,
  startedAt: at(minute),
  cards: [],
  pinned: [],
  fromMyDesk: [],
  tutorGuessedWrong: [],
  ...over,
})

const first = sitting("a1", 0, {
  cards: [card("indexing-01", "a", 1, { note: "note-0001" })],
})

const written: ReadonlyArray<History> = [
  { name: "nothing played", puts: [] },
  {
    name: "a sitting left with no card played",
    puts: [sitting("a1", 0, { pinned: [{ round: "indexing-01", card: "a" }] })],
  },
  {
    name: "a card played twice in one sitting, the later first in the list",
    puts: [
      sitting("a1", 0, {
        cards: [card("indexing-01", "a", 9), card("indexing-01", "a", 2)],
      }),
    ],
  },
  {
    name: "one card on two phones, the older sitting reaching home last",
    puts: [
      sitting("b1", 60, { cards: [card("indexing-01", "a", 61)] }),
      sitting("a1", 0, { cards: [card("indexing-01", "a", 1)] }),
    ],
  },
  {
    name: "a sitting that grew, each version sent",
    puts: [
      first,
      { ...first, cards: [...first.cards, card("indexing-01", "b", 4)] },
    ],
  },
  {
    name: "a card skipped counts as played",
    puts: [
      sitting("a1", 0, {
        cards: [card("indexing-01", "c", 3, { skipped: true })],
      }),
    ],
  },
  {
    name: "a note refined: both takes are named, once each",
    puts: [
      first,
      sitting("a2", 30, {
        cards: [
          card("indexing-02", "r", 31, {
            note: "note-0002",
            refines: "note-0001",
          }),
        ],
      }),
    ],
  },
  {
    name: "errors pasted from the desk, one said about and one not",
    puts: [
      sitting("a1", 0, {
        fromMyDesk: [
          { at: at(5), pasted: "error[E0502]", note: "note-desk" },
          { at: at(6), pasted: "error[E0382]", note: null },
        ],
      }),
    ],
  },
  {
    name: "the same card name in two rounds is two cards",
    puts: [
      sitting("a1", 0, {
        cards: [card("indexing-01", "a", 1), card("borrowing-01", "a", 2)],
      }),
    ],
  },
]

/** A whole number under `below`, the next each time (mulberry32). */
function drawn(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) % below
  }
}

const ROUNDS = ["borrowing-01", "indexing-01", "indexing-02"]
const CARDS = ["a", "b", "c", "d"]

/** One history from `seed`: up to six sittings of two phones, some sent as they grow. */
export function madeUp(seed: number): History {
  const pick = drawn(seed)
  const of = (names: ReadonlyArray<string>): string =>
    names[pick(names.length)] ?? ""
  const noteOr = (): string | null =>
    pick(3) === 0 ? null : `note-${String(pick(12))}`
  const puts: Array<Put> = []
  const sittings = 1 + pick(6)
  for (let n = 0; n < sittings; n += 1) {
    const start = pick(10_000)
    const events = Array.from({ length: pick(7) }, (_, i) =>
      card(of(ROUNDS), of(CARDS), start + i, {
        note: noteOr(),
        refines: pick(4) === 0 ? noteOr() : null,
        skipped: pick(5) === 0,
      })
    )
    const whole = sitting(`${pick(2) === 0 ? "a" : "b"}-${String(n)}`, start, {
      cards: events,
      fromMyDesk: Array.from({ length: pick(3) }, (_, i) => ({
        at: at(start + 10 + i),
        pasted: "error[E0502]",
        note: noteOr(),
      })),
    })
    if (events.length > 1 && pick(2) === 0)
      puts.push({
        ...whole,
        cards: events.slice(0, 1 + pick(events.length - 1)),
        fromMyDesk: [],
      })
    puts.push(whole)
  }
  return { name: `made up, ${String(seed)}`, puts }
}

/** What the fixture holds. */
export const HISTORIES: ReadonlyArray<History> = [
  ...written,
  ...Array.from({ length: 10 }, (_, seed) => madeUp(seed + 1)),
]
