/**
 * The cards other phones played, beside this phone's own (HS4, #4050): what
 * is new, what comes next and what the tutor is told count them once, and
 * the kept log never takes them.
 */
import type { Session } from "@rust-rounds/lib/formats"
import { LOG_SCHEMA } from "@rust-rounds/lib/formats"
import { keptGoing } from "@rust-rounds/lib/kept-home"
import { newRounds, NOTHING_HELD } from "@rust-rounds/lib/play/held"
import type { Played } from "@rust-rounds/lib/play/played"
import {
  NOTHING_PLAYED,
  playedOf,
  READING_HOME,
  UNHEARD,
} from "@rust-rounds/lib/play/played"
import { createRustRounds } from "@rust-rounds/lib/play/runtime"
import type { RustRoundsRuntime } from "@rust-rounds/lib/play/runtime"
import { keptLog } from "@rust-rounds/lib/play/store"
import { INDEXING_01 } from "@rust-rounds/lib/worked-example"
import { inMemoryStorage } from "@some-ui/core-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { TestPorts } from "./ports"
import { testPorts } from "./ports"

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

/** A sitting on another phone that played `cards` of the worked example. */
const sitting = (cards: ReadonlyArray<string>, id = "theirs"): unknown => ({
  schema: LOG_SCHEMA,
  id,
  startedAt: "2026-10-29T20:00:00Z",
  cards: cards.map((card, n) => ({
    round: INDEXING_01.id,
    card,
    at: `2026-10-29T20:0${String(n)}:00Z`,
    picked: null,
    note: null,
    refines: null,
    skipped: false,
    rustc: null,
  })),
  pinned: [],
  fromMyDesk: [],
  tutorGuessedWrong: [],
})

function openedWith(first: ReadonlyArray<unknown>): {
  ports: TestPorts
  runtime: RustRoundsRuntime
  gives: (sessions: ReadonlyArray<unknown>) => void
} {
  const ports = testPorts()
  let held = first
  const runtime = createRustRounds({ ...ports, fromHome: () => held })
  runtime.attach()
  return {
    ports,
    runtime,
    gives: (sessions): void => {
      held = sessions
    },
  }
}

const sessions = (runtime: RustRoundsRuntime): ReadonlyArray<Session> =>
  runtime.getSnapshot().log.sessions
const onCard = (runtime: RustRoundsRuntime): string | undefined =>
  runtime.getSnapshot().place?.visit.card

describe("cards another phone played", () => {
  it("are not new here, and the next card is the first neither phone played", () => {
    const { runtime } = openedWith([sitting(["a", "b"])])
    expect(
      newRounds([INDEXING_01], playedOf(runtime.getSnapshot().log))
    ).toEqual([])
    runtime.dispatch({ type: "continue" })
    expect(onCard(runtime)).toBe("c")
  })

  it("are known before the screen first shows", () => {
    const runtime = createRustRounds({
      ...testPorts(),
      fromHome: () => [sitting(["a"])],
    })
    expect(sessions(runtime)).toHaveLength(1)
  })

  it("arriving while the menu shows are taken in as the person next acts, never before", () => {
    const { runtime, gives } = openedWith([])
    const before = runtime.getSnapshot()
    gives([sitting(["a"])])
    expect(runtime.getSnapshot()).toBe(before)
    runtime.dispatch({ type: "continue" })
    expect(onCard(runtime)).toBe("b")
  })

  it("count once when home gives a sitting again as it grew, or an earlier read of it", () => {
    const { runtime, gives } = openedWith([sitting(["a"])])
    gives([sitting(["a", "b", "c"])])
    runtime.dispatch({ type: "continue" })
    expect(onCard(runtime)).toBe("d")
    gives([sitting(["a"])])
    runtime.dispatch({ type: "menu" })
    expect(sessions(runtime).map(({ cards }) => cards.length)).toEqual([3])
  })

  it("are told to the tutor with this phone's own, and one this build can't read is passed over", async () => {
    const { ports, runtime } = openedWith([
      { schema: "some-ui.rust-round-log/9", id: "later" },
      sitting(["b"]),
    ])
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "next" })
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({ type: "copyLog" })
    await Promise.resolve()
    expect(ports.copied[0]).toContain("#### indexing-01, card a (read)")
    expect(ports.copied[0]).toContain("#### indexing-01, card b")
  })

  it("leave a round this phone never took to be taken here, though the other played it", () => {
    const round = { ...INDEXING_01, id: "indexing-02" }
    const played = sitting(["a"])
    const text = JSON.stringify(played).replaceAll("indexing-01", round.id)
    const { runtime } = openedWith([JSON.parse(text)])
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({
      type: "reply",
      text: `\`\`\`json\n${JSON.stringify(round)}\n\`\`\``,
    })
    runtime.dispatch({ type: "takeReply" })
    expect(runtime.getSnapshot().screen).toMatchObject({
      kind: "tutor",
      answer: { kind: "taken" },
    })
  })

  it("are never kept in this phone's log, nor sent home as its own", () => {
    const { ports, runtime } = openedWith([sitting(["a"])])
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "next" })
    expect(sessions(runtime)).toHaveLength(2)
    const kept = keptLog(ports.storage).sessions
    expect(kept.map(({ cards }) => cards.map(({ card }) => card))).toEqual([
      ["b"],
    ])
    expect(
      keptGoing(ports.storage, 0, true)
        .filter(({ kind }) => kind === "roundLog")
        .map(({ id }) => id)
    ).toEqual(kept.map(({ id }) => id))
  })
})

/** What home says was played: `cards` of the worked example. */
const said = (cards: ReadonlyArray<string>): Played => ({
  ...NOTHING_PLAYED,
  lastAt: new Map(
    cards.map((card, n) => [
      `${INDEXING_01.id}/${card}`,
      `2026-10-29T20:0${String(n)}:00Z`,
    ])
  ),
})

describe("what home says was played", () => {
  const opened = (
    first: Played,
    storage: Storage = inMemoryStorage(),
    sittings: ReadonlyArray<unknown> = []
  ): {
    ports: TestPorts
    runtime: RustRoundsRuntime
    says: (played: Played) => void
  } => {
    const heard = new Set<() => void>()
    const ports = testPorts(storage)
    let played = first
    const runtime = createRustRounds({
      ...ports,
      fromHome: () => sittings,
      playedAtHome: {
        getSnapshot: () => played,
        subscribe: (listener) => {
          heard.add(listener)
          return (): void => void heard.delete(listener)
        },
      },
    })
    runtime.attach()
    return {
      ports,
      runtime,
      says: (next): void => {
        played = next
        for (const listener of heard) listener()
      },
    }
  }
  const again = (runtime: RustRoundsRuntime): string | undefined =>
    runtime.getSnapshot().place?.visit.again
  const copied = async ({
    ports,
    runtime,
  }: ReturnType<typeof opened>): Promise<string | undefined> => {
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({ type: "copyLog" })
    await Promise.resolve()
    return ports.copied[0]
  }

  it("orders the cards though no sitting of them is on this phone", () => {
    const { runtime } = opened(said(["a", "b"]))
    runtime.dispatch({ type: "continue" })
    expect([onCard(runtime), again(runtime)]).toEqual(["c", "fresh"])
  })

  it("leaves a card not known, never new, until home has said, and then says", () => {
    const { runtime, says } = opened(UNHEARD)
    runtime.dispatch({ type: "continue" })
    expect([onCard(runtime), again(runtime)]).toEqual(["a", "unknown"])
    const before = runtime.getSnapshot()
    says(said(["b"]))
    // Never under the person: taken in as they next act (C2851).
    expect(runtime.getSnapshot()).toBe(before)
    runtime.dispatch({ type: "next" })
    expect([onCard(runtime), again(runtime)]).toEqual(["c", "fresh"])
  })

  it("keeps what this phone played over it, sent or not", () => {
    const { runtime } = opened(UNHEARD)
    runtime.dispatch({ type: "continue" })
    for (const _ of INDEXING_01.cards) runtime.dispatch({ type: "next" })
    expect([onCard(runtime), again(runtime)]).toEqual(["a", "played"])
  })

  it("tells the tutor when home holds sittings the copy lacks, or may", async () => {
    expect(await copied(opened(said(["a"])))).toContain("not all of it")
    expect(await copied(opened(UNHEARD))).toContain("may not be all of it")
    const whole = await copied(opened(NOTHING_PLAYED))
    expect(whole).toContain("Nothing played yet.")
    expect(whole).not.toContain("all of it")
  })

  it("tells the tutor so for a note or a paste alone, and for names it had no room for", async () => {
    const lacking: ReadonlyArray<Played> = [
      { ...NOTHING_PLAYED, notes: new Set(["note-1"]) },
      { ...NOTHING_PLAYED, pastes: new Set(["2026-10-29T20:00:00Z"]) },
    ]
    for (const played of lacking)
      expect(await copied(opened(played))).toContain("not all of it")
    const noNames: Played = {
      ...NOTHING_PLAYED,
      missing: { cards: null, names: "no-room" },
    }
    expect(await copied(opened(noNames))).toContain("may not be all of it")
  })

  it("is what a tutor's note is checked against, so one named only at home is no problem", async () => {
    const [read] = INDEXING_01.cards
    if (read === undefined) throw new Error("the worked example has cards")
    const round = {
      ...INDEXING_01,
      id: "indexing-02",
      cards: [
        read,
        {
          id: "z",
          kind: "refine" as const,
          note: "note-far",
          nudge: "What did you leave out?",
          aim: "apply" as const,
          say: "Say it again.",
        },
      ],
    }
    const held = (played: Played): ReturnType<typeof opened> => {
      const storage = inMemoryStorage()
      testPorts(storage).store.hold({ ...NOTHING_HELD, rounds: [round] })
      return opened(played, storage)
    }
    expect(await copied(held(NOTHING_PLAYED))).toContain('note "note-far"')
    const known = { ...NOTHING_PLAYED, notes: new Set(["note-far"]) }
    expect(await copied(held(known))).not.toContain('note "note-far"')
  })

  it("is taken in with sittings that arrive beside it", () => {
    const { runtime } = opened(said(["a", "b"]), inMemoryStorage(), [
      sitting(["c"]),
    ])
    // As it opens: the person's first act would hear it again.
    expect([...runtime.getSnapshot().atHome.lastAt.keys()]).toHaveLength(2)
    runtime.dispatch({ type: "continue" })
    expect([onCard(runtime), again(runtime)]).toEqual(["d", "fresh"])
  })

  it("keeps the place on a card not known, through a restart", () => {
    const storage = inMemoryStorage()
    opened(UNHEARD, storage).runtime.dispatch({ type: "continue" })
    const { runtime } = opened(UNHEARD, storage)
    expect(runtime.getSnapshot().screen.kind).toBe("card")
    expect([onCard(runtime), again(runtime)]).toEqual(["a", "unknown"])
  })

  it("takes in no sitting that may be another home's, before the phone knows which it has", () => {
    let kept: ReadonlyArray<unknown> = [sitting(["a"])]
    let played = READING_HOME
    const runtime = createRustRounds({
      ...testPorts(),
      fromHome: () => kept,
      playedAtHome: {
        getSnapshot: () => played,
        subscribe: () => (): void => undefined,
      },
    })
    expect(sessions(runtime)).toEqual([])
    // Another home's after all: gone from the copy as the pairing is read,
    // here between the runtime's making and its screen showing.
    kept = []
    played = NOTHING_PLAYED
    runtime.attach()
    expect(runtime.getSnapshot().atHome).toBe(NOTHING_PLAYED)
    runtime.dispatch({ type: "continue" })
    expect([onCard(runtime), again(runtime)]).toEqual(["a", "fresh"])
  })

  it("is listened for only while the screen shows", () => {
    const heard = new Set<() => void>()
    const runtime = createRustRounds({
      ...testPorts(),
      playedAtHome: {
        getSnapshot: () => READING_HOME,
        subscribe: (listener) => {
          heard.add(listener)
          return (): void => void heard.delete(listener)
        },
      },
    })
    const detach = runtime.attach()
    expect(heard.size).toBe(1)
    detach()
    expect(heard.size).toBe(0)
  })

  it("is taken in as the phone comes to know whether it has a home, and then waits for the person", () => {
    const { runtime, says } = opened(READING_HOME)
    says(UNHEARD)
    expect(runtime.getSnapshot().atHome).toBe(UNHEARD)
    says(said(["a"]))
    expect(runtime.getSnapshot().atHome).toBe(UNHEARD)
  })
})
