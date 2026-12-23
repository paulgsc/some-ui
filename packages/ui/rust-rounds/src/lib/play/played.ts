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
 * Home is to fold the same way (paulgsc/server `GET /rust-round-log/played`,
 * not served yet), and `__tests__/played.fixture.json` is what both are held
 * to: histories, each with the answer both must give.
 */
import type { CardRef, RoundLog, Session } from "@rust-rounds/lib/formats"
import { z } from "zod"

/** How a card is named across rounds. */
export const cardKey = (ref: CardRef): string => `${ref.round}/${ref.card}`

export type Played = {
  /** When each card was last played, by `cardKey`, as its event wrote it. */
  readonly lastAt: ReadonlyMap<string, string>
  /** Every voice note named: said on a card, refined, or about a paste. */
  readonly notes: ReadonlySet<string>
  /** Each paste from the desk, by its `at`. */
  readonly pastes: ReadonlySet<string>
}

export const NOTHING_PLAYED: Played = {
  lastAt: new Map(),
  notes: new Set(),
  pastes: new Set(),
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
  return { lastAt, notes, pastes }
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
  }
}

/** Home's answer, `GET /rust-round-log/played`; null when it isn't one. */
const AnswerSchema = z.object({
  cards: z.array(
    z.object({ round: z.string(), card: z.string(), lastAt: z.string() })
  ),
  notes: z.array(z.string()),
  pastes: z.array(z.string()),
})

export function readPlayed(answer: unknown): Played | null {
  const read = AnswerSchema.safeParse(answer)
  if (!read.success) return null
  const { cards, notes, pastes } = read.data
  return {
    lastAt: new Map(cards.map((card) => [cardKey(card), card.lastAt])),
    notes: new Set(notes),
    pastes: new Set(pastes),
  }
}
