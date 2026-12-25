/**
 * What was played, as the cards read it (HS8, #4277): home's answer with
 * this phone's unsent sittings over it says what the whole log says, however
 * the sittings are split or shared between them; and the fixture home's own
 * fold is held to (`played.fixture.json`) says what this one does.
 */
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { Round, RoundLog, Session } from "@rust-rounds/lib/formats"
import { LOG_SCHEMA, RoundLogSchema } from "@rust-rounds/lib/formats"
import {
  newRounds,
  nextCard,
  notKnown,
  refinesWaiting,
} from "@rust-rounds/lib/play/held"
import type { Played } from "@rust-rounds/lib/play/played"
import {
  joinPlayed,
  keptPlayed,
  NOTHING_PLAYED,
  playedOf,
  readPlayed,
  UNHEARD,
} from "@rust-rounds/lib/play/played"
import { INDEXING_01 } from "@rust-rounds/lib/worked-example"
import { describe, expect, it } from "vitest"

import type { Put } from "./histories"
import { HISTORIES, madeUp } from "./histories"

const FIXTURE = join(import.meta.dirname, "played.fixture.json")

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** The log as home holds it: each sitting's last version. */
function logOf(puts: ReadonlyArray<Put>): RoundLog {
  const last = new Map(
    puts.map(({ schema: _, ...session }): [string, Session] => [
      session.id,
      session,
    ])
  )
  return { schema: LOG_SCHEMA, sessions: [...last.values()] }
}

/**
 * Home's answer, worked out apart from the fold it checks: every event and
 * paste laid out in one list, sorted, and read off it.
 */
function answerOf({ sessions }: RoundLog): {
  cards: Array<{ round: string; card: string; lastAt: string }>
  notes: Array<string>
  pastes: Array<string>
} {
  const events = sessions.flatMap((session) => session.cards)
  const pasted = sessions.flatMap((session) => session.fromMyDesk)
  const once = (names: ReadonlyArray<string | null>): Array<string> =>
    [...new Set(names.filter((name) => name !== null))].sort(byText)
  const cards = [...events]
    .sort(
      (a, b) =>
        byText(a.round, b.round) || byText(a.card, b.card) || byText(b.at, a.at)
    )
    .filter(
      (event, n, all) =>
        event.round !== all[n - 1]?.round || event.card !== all[n - 1]?.card
    )
    .map(({ round, card, at }) => ({ round, card, lastAt: at }))
  return {
    cards,
    notes: once([
      ...events.flatMap(({ note, refines }) => [note, refines]),
      ...pasted.map(({ note }) => note),
    ]),
    pastes: once(pasted.map(({ at }) => at)),
  }
}

/** Rounds holding the histories' cards, and one of each they never play. */
const roundOf = (id: string, concept: string): Round => ({
  ...INDEXING_01,
  id,
  concept,
  cards: ["a", "b", "c", "d", "e"].flatMap((name) => {
    const [read] = INDEXING_01.cards
    if (read === undefined) return []
    return name === "d" || name === "e"
      ? [
          {
            id: name,
            kind: "refine" as const,
            note: "note-1",
            nudge: "What did you leave out?",
            aim: "apply" as const,
            say: "Say it again.",
          },
        ]
      : [{ ...read, id: name }]
  }),
})
const ROUNDS = [
  roundOf("indexing-01", "indexing"),
  roundOf("borrowing-01", "borrowing"),
  roundOf("indexing-02", "indexing"),
  roundOf("never-01", "borrowing"),
]

/** What was played, and everything the cards' screens read from it. */
const read = (played: Played): unknown => [
  played,
  [null, "indexing", "borrowing"].map((concept) =>
    nextCard(ROUNDS, played, concept, null)
  ),
  nextCard(ROUNDS, played, null, { round: "indexing-01", card: "b" }),
  newRounds(ROUNDS, played).map(({ id }) => id),
  refinesWaiting(ROUNDS, played),
]

describe("what was played", () => {
  it("is the same from home's answer and the unsent as from the whole log, however they're split", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const whole = logOf(madeUp(seed).puts)
      const { sessions } = whole
      for (let split = 0; split <= sessions.length; split += 1) {
        const home = readPlayed(
          answerOf({ ...whole, sessions: sessions.slice(0, split) })
        )
        // One sitting is on both sides: sent, and not known to be yet.
        const unsent = playedOf({
          ...whole,
          sessions: sessions.slice(Math.max(0, split - 1)),
        })
        if (home === null) throw new Error("home's answer reads")
        const said = read(playedOf(whole))
        expect(read(joinPlayed(home, unsent))).toEqual(said)
        expect(read(joinPlayed(unsent, home))).toEqual(said)
      }
    }
  })

  it("is the whole log's when it is folded in backwards, or with nothing beside it", () => {
    for (const { puts } of HISTORIES) {
      const log = logOf(puts)
      const backwards = [...log.sessions]
        .reverse()
        .map((session) => playedOf({ ...log, sessions: [session] }))
        .reduce(joinPlayed, NOTHING_PLAYED)
      expect(read(backwards)).toEqual(read(playedOf(log)))
    }
  })

  it("reads as no answer what isn't one", () => {
    for (const odd of [null, {}, { cards: [], notes: [] }, "played"]) {
      expect(readPlayed(odd)).toBeNull()
      expect(keptPlayed(odd, 1_000)).toBeNull()
    }
  })

  it("is not known, never new, while home hasn't said", () => {
    const here = playedOf(logOf(HISTORIES.flatMap(({ puts }) => puts)))
    for (const played of [UNHEARD, joinPlayed(UNHEARD, here)]) {
      expect(newRounds(ROUNDS, played)).toEqual([])
      expect(refinesWaiting(ROUNDS, played)).toBe(0)
      expect(notKnown(ROUNDS, played)).toBe("unheard")
    }
    expect(notKnown(ROUNDS, here)).toBeNull()
  })

  it("keeps, at every size, the newest cards that fit, and says what it had no room for", () => {
    for (const { puts, name } of HISTORIES) {
      const answer = answerOf(logOf(puts))
      const whole = readPlayed(answer)
      if (whole === null) throw new Error("home's answer reads")
      const full = JSON.stringify(keptPlayed(answer, Infinity)).length
      // The least it can say: that it has room for nothing.
      const least = JSON.stringify({
        cards: [],
        notes: [],
        pastes: [],
        missing: { cards: "no-room", names: "no-room" },
      }).length
      for (let max = least; max <= full; max += 1) {
        const kept = keptPlayed(answer, max)
        const played = readPlayed(kept)
        if (played === null) throw new Error("what is kept reads")
        expect(JSON.stringify(kept).length, name).toBeLessThanOrEqual(max)
        for (const [key, at] of whole.lastAt)
          if (!played.lastAt.has(key)) {
            expect(played.missing.cards).toBe("no-room")
            for (const other of played.lastAt.values())
              expect(other >= at).toBe(true)
          }
        if (played.notes.size < whole.notes.size)
          expect(played.missing.names).toBe("no-room")
      }
      expect(readPlayed(keptPlayed(answer, full))).toEqual(whole)
    }
  })

  it("is what the fixture home is held to says", () => {
    const fixture = HISTORIES.map(({ name, puts }) => {
      const log = logOf(puts)
      expect(RoundLogSchema.safeParse(log).success, name).toBe(true)
      return { name, puts, answer: answerOf(log) }
    })
    for (const { name, answer, puts } of fixture)
      expect(playedOf(logOf(puts)), name).toEqual(readPlayed(answer))
    // `UPDATE_FIXTURE=1` writes it anew; then `pnpm format:write`, and
    // paulgsc/server's copy is this file.
    if (process.env.UPDATE_FIXTURE === "1")
      writeFileSync(FIXTURE, JSON.stringify(fixture))
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(fixture)
  })
})
