/**
 * What the cards need to know of everything played (`some-ui.rust-round-log/1`),
 * and all they need (HS8, paulgsc/some-ui#4277): when each card was last
 * played, which voice notes the log names and which pastes from the desk it
 * holds. So the phone can keep this answer in place of every sitting.
 *
 * Each part is a latest time or a set, so folding a sitting in twice, late,
 * or in any order gives the same (`joinPlayed`): home's answer over every
 * sitting it holds, with this phone's unsent ones over it, is what the whole
 * log would say.
 *
 * Home folds the same way (paulgsc/server `GET /rust-round-log/played`), and
 * `__tests__/played.fixture.json` is what both are held to: histories, each
 * with the answer both must give.
 *
 * What a phone doesn't know is said, never guessed (C2923): `missing` names
 * why a card or a note that isn't here may still have been played or named,
 * and joining keeps it.
 */
import type { CardRef, RoundLog, Session } from "@rust-rounds/lib/formats"
import { z } from "zod"

/** How a card is named across rounds. */
export const cardKey = (ref: CardRef): string => `${ref.round}/${ref.card}`

/**
 * Why what isn't here may still have been played: the phone is still reading
 * whether it has a home (`reading`, a moment as the app starts), home hasn't
 * told it yet (`unheard`), or told it more than it has room for (`no-room`); or some
 * of it is at a home the phone isn't paired with now (`elsewhere`).
 */
export type Missing = "reading" | "unheard" | "no-room" | "elsewhere"

export type Played = {
  /** When each card was last played, by `cardKey`, as its event wrote it. */
  readonly lastAt: ReadonlyMap<string, string>
  /** Every voice note named: said on a card, refined, or about a paste. */
  readonly notes: ReadonlySet<string>
  /** Each paste from the desk, by its `at`. */
  readonly pastes: ReadonlySet<string>
  /** Why a card (`cards`), or a note or paste (`names`), not here may still be in the log; null when it isn't. */
  readonly missing: {
    readonly cards: Missing | null
    readonly names: Missing | null
  }
}

const NONE_MISSING: Played["missing"] = { cards: null, names: null }

export const NOTHING_PLAYED: Played = {
  lastAt: new Map(),
  notes: new Set(),
  pastes: new Set(),
  missing: NONE_MISSING,
}

/** What home knows of, before it has said: anything may have been played. */
export const UNHEARD: Played = {
  ...NOTHING_PLAYED,
  missing: { cards: "unheard", names: "unheard" },
}

/** What `sessions` alone say was played. */
function playedIn(sessions: ReadonlyArray<Session>): Played {
  const lastAt = new Map<string, string>()
  const notes = new Set<string>()
  const pastes = new Set<string>()
  for (const { cards, fromMyDesk } of sessions) {
    for (const event of cards) {
      const key = cardKey(event)
      const at = lastAt.get(key)
      if (at === undefined || event.at > at) lastAt.set(key, event.at)
      if (event.note !== null) notes.add(event.note)
      if (event.refines !== null) notes.add(event.refines)
    }
    for (const { at, note } of fromMyDesk) {
      pastes.add(at)
      if (note !== null) notes.add(note)
    }
  }
  return { lastAt, notes, pastes, missing: NONE_MISSING }
}

export const playedOf = (log: RoundLog): Played => playedIn(log.sessions)

/** Both together, whatever they share. */
export function joinPlayed(a: Played, b: Played): Played {
  const lastAt = new Map(a.lastAt)
  for (const [key, at] of b.lastAt) {
    const was = lastAt.get(key)
    if (was === undefined || at > was) lastAt.set(key, at)
  }
  return {
    lastAt,
    notes: new Set([...a.notes, ...b.notes]),
    pastes: new Set([...a.pastes, ...b.pastes]),
    missing: {
      cards: a.missing.cards ?? b.missing.cards,
      names: a.missing.names ?? b.missing.names,
    },
  }
}

/** Before the phone knows whether it has a home, or which: nothing is said of what isn't here. */
export const READING_HOME: Played = {
  ...NOTHING_PLAYED,
  missing: { cards: "reading", names: "reading" },
}

/**
 * Whether home's answer, as kept, says all `session` does of what was
 * played, but for what the phone had no room to keep of it.
 */
export function playedCovers(answer: Played, session: Session): boolean {
  const { lastAt, notes, pastes } = playedIn([session])
  const { cards, names } = answer.missing
  const areNamed =
    names === "no-room" ||
    ([...notes].every((note) => answer.notes.has(note)) &&
      [...pastes].every((at) => answer.pastes.has(at)))
  return (
    (cards === null || cards === "no-room") &&
    areNamed &&
    [...lastAt].every(([key, at]) => {
      const last = answer.lastAt.get(key)
      return last === undefined ? cards === "no-room" : last >= at
    })
  )
}

/** `answer`, on a phone some of whose plays are at another home than it says it of. */
export const withElsewhere = (answer: Played): Played => ({
  ...answer,
  missing: { cards: "elsewhere", names: "elsewhere" },
})

/** Whether `played` holds something `log` doesn't: a sitting `log` lacks. */
export function playedBeyond(played: Played, log: Played): boolean {
  return (
    [...played.lastAt].some(([key, at]) => at > (log.lastAt.get(key) ?? "")) ||
    [...played.notes].some((note) => !log.notes.has(note)) ||
    [...played.pastes].some((at) => !log.pastes.has(at))
  )
}

const MissingSchema = z.literal("no-room").nullable()

/**
 * Home's answer, `GET /rust-round-log/played`, or what a phone kept of it:
 * home's own names nothing `missing`.
 */
const AnswerSchema = z.object({
  cards: z.array(
    z.object({ round: z.string(), card: z.string(), lastAt: z.string() })
  ),
  notes: z.array(z.string()),
  pastes: z.array(z.string()),
  missing: z
    .object({ cards: MissingSchema, names: MissingSchema })
    .default({ cards: null, names: null }),
})
export type PlayedAnswer = z.infer<typeof AnswerSchema>

/**
 * `answer` as a phone with room for `max` characters of JSON keeps it; null
 * when it isn't one. Past that the note and paste names go first, since the
 * cards' order and what is new never need them, then the cards played longest
 * ago, and `missing` says so.
 */
export function keptPlayed(answer: unknown, max: number): PlayedAnswer | null {
  const read = AnswerSchema.safeParse(answer)
  if (!read.success) return null
  if (JSON.stringify(read.data).length <= max) return read.data
  const { cards } = read.data
  const none: PlayedAnswer = {
    cards: [],
    notes: [],
    pastes: [],
    missing: { cards: null, names: "no-room" },
  }
  // `no-room` in place of the `null` it may become.
  let room = max - JSON.stringify(none).length - '"no-room"'.length
  const newest = [...cards].sort((a, b) =>
    a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0
  )
  const over = newest.findIndex((card) => {
    room -= JSON.stringify(card).length + 1
    return room < 0
  })
  return over === -1
    ? { ...none, cards }
    : {
        ...none,
        cards: newest.slice(0, over),
        missing: { cards: "no-room", names: "no-room" },
      }
}

/** `answer`, home's or as kept; null when it isn't one. */
export function readPlayed(answer: unknown): Played | null {
  const read = AnswerSchema.safeParse(answer)
  if (!read.success) return null
  const { cards, notes, pastes, missing } = read.data
  return {
    lastAt: new Map(cards.map((card) => [cardKey(card), card.lastAt])),
    notes: new Set(notes),
    pastes: new Set(pastes),
    missing,
  }
}
