/**
 * A sitting leaving the phone's log once home holds it (HS8, #4277; LG2):
 * never one that may still be added to, whatever the app was closed on.
 */
import type { CardEvent, Session } from "@rust-rounds/lib/formats"
import type { Played } from "@rust-rounds/lib/play/played"
import {
  NOTHING_PLAYED,
  playedCovers,
  playedOf,
  READING_HOME,
  UNHEARD,
} from "@rust-rounds/lib/play/played"
import type { RoundsStore } from "@rust-rounds/lib/play/store"
import {
  keptLog,
  keptRounds,
  LOG_KEY,
  PLACE_KEY,
} from "@rust-rounds/lib/play/store"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import { fullLog } from "./ports"

const event = (n: number, note: string | null = null): CardEvent => ({
  round: "indexing-01",
  card: `c${String(n)}`,
  at: new Date(Date.UTC(2026, 11, 20, 9, n)).toISOString(),
  picked: null,
  note,
  refines: null,
  skipped: false,
  rustc: null,
})
const play = (store: RoundsStore, id: string, n = 0): boolean =>
  store.append(
    { id, startedAt: "2026-12-20T09:00:00.000Z" },
    { kind: "card", guessedWrong: false, event: event(n) }
  )

/** `storage` as the next launch opens it: nothing was added since. */
function relaunched(storage: Storage): Storage {
  const next = inMemoryStorage()
  for (const key of [LOG_KEY, PLACE_KEY, "some-ui:rust-rounds.let-go"]) {
    const value = storage.getItem(key)
    if (value !== null) next.setItem(key, value)
  }
  return next
}
const ids = (sessions: ReadonlyArray<Session>): ReadonlyArray<string> =>
  sessions.map(({ id }) => id)

describe("a sitting leaving the log", () => {
  it("waits for the next launch after anything was added to it, by any opening", () => {
    const storage = inMemoryStorage()
    play(keptRounds(storage), "one")
    const store = keptRounds(storage)
    expect(store.settled()).toEqual([])
    expect(store.letGo(keptLog(storage).sessions)).toBe(false)
    expect(ids(keptLog(storage).sessions)).toEqual(["one"])

    const next = relaunched(storage)
    const later = keptRounds(next)
    play(later, "two", 2)
    expect(ids(later.settled())).toEqual(["one"])
    // Only what may go goes, whatever is asked.
    expect(later.letGo(keptLog(next).sessions)).toBe(true)
    expect(ids(keptLog(next).sessions)).toEqual(["two"])
  })

  it("notes one that left for each home, once, and knows the same home under a new pairing", () => {
    const storage = inMemoryStorage()
    play(keptRounds(storage), "here")
    const store = keptRounds(storage)
    store.noteLeft("p1", new Set(["here"]))
    expect(store.leftFor()).toEqual({})
    store.noteLeft("p1", new Set(["here", "one"]))
    store.noteLeft("p1", new Set(["two"]))
    expect(store.leftFor()).toEqual({ p1: "one" })
    store.noteLeft("p2", new Set(["three"]))
    expect(keptRounds(relaunched(storage)).leftFor()).toEqual({
      p1: "one",
      p2: "three",
    })
    // The first home again, paired anew: its list has what left for it.
    store.noteLeft("p3", new Set(["one", "here"]))
    expect(store.leftFor()).toEqual({ p2: "three", p3: "one" })
    // And one that holds none of it changes nothing.
    store.noteLeft("p4", new Set())
    expect(store.leftFor()).toEqual({ p2: "three", p3: "one" })
    // Both noted homes turn out to be one.
    store.foundAt("p5", new Set(["one", "three"]))
    expect(Object.keys(store.leftFor())).toEqual(["p5"])
  })

  it("finds by a home's list only what was noted, never another phone's as its own", () => {
    const store = keptRounds(inMemoryStorage())
    store.foundAt("p1", new Set(["another phone's"]))
    expect(store.leftFor()).toEqual({})
    store.noteLeft("p1", new Set(["one"]))
    store.foundAt("p1", new Set(["another phone's", "one"]))
    expect(store.leftFor()).toEqual({ p1: "one" })
    store.foundAt("p2", new Set(["another phone's"]))
    expect(store.leftFor()).toEqual({ p1: "one" })
  })

  it("puts back only what the log lacks, and leaves again in the same launch", () => {
    const storage = inMemoryStorage()
    play(keptRounds(storage), "one", 1)
    play(keptRounds(storage), "two", 2)
    const [one, two] = keptLog(storage).sessions
    if (one === undefined || two === undefined) throw new Error("both kept")
    const next = relaunched(storage)
    const store = keptRounds(next)
    expect(store.letGo([one])).toBe(true)
    const schema = "some-ui.rust-round-log/1"
    const longer = { ...two, cards: [...two.cards, event(3)] }
    expect(
      store.takeBack([{ schema, ...one }, { schema, ...longer }, { id: "odd" }])
    ).toBe(true)
    expect(keptLog(next).sessions).toHaveLength(2)
    expect(keptLog(next).sessions).toEqual(expect.arrayContaining([one, two]))
    expect(store.settled()).toHaveLength(2)
  })

  it("notes nothing by a log it can't read", () => {
    const storage = inMemoryStorage()
    storage.setItem(LOG_KEY, "a later build's")
    const setItem = storage.setItem.bind(storage)
    storage.setItem = (key, value): void => {
      if (key.includes(":unreadable:")) throw new Error("QuotaExceededError")
      setItem(key, value)
    }
    const store = keptRounds(storage)
    store.noteLeft("p1", new Set(["one"]))
    expect(store.leftFor()).toEqual({})
  })

  it("stays while the place can't be read or set aside, or the log can't be written", () => {
    const storage = inMemoryStorage()
    play(keptRounds(storage), "one")
    const next = relaunched(storage)
    next.setItem(PLACE_KEY, "a later build's")
    const setItem = next.setItem.bind(next)
    next.setItem = (key, value): void => {
      if (key.includes(":unreadable:")) throw new Error("QuotaExceededError")
      setItem(key, value)
    }
    expect(keptRounds(next).settled()).toEqual([])

    const log = relaunched(storage)
    const kept = keptLog(log).sessions
    log.setItem(LOG_KEY, `${log.getItem(LOG_KEY) ?? ""}x`)
    const text = log.getItem(LOG_KEY)
    const write = log.setItem.bind(log)
    log.setItem = (key, value): void => {
      if (key.includes(":unreadable:")) throw new Error("QuotaExceededError")
      write(key, value)
    }
    expect(keptRounds(log).letGo(kept)).toBe(false)
    expect(log.getItem(LOG_KEY)).toBe(text)
  })

  it("stays while an addition another opening kept for it waits", () => {
    const { storage, full } = fullLog()
    full(false)
    play(keptRounds(storage), "one", 1)
    const next = relaunched(storage)
    // Opened, and so read, before the other kept more.
    const store = keptRounds(next)
    store.open()
    full(true)
    play(keptRounds(storage), "one", 2)
    next.setItem(PLACE_KEY, storage.getItem(PLACE_KEY) ?? "")
    expect(store.settled()).toEqual([])
  })

  it("stays while an addition the log refused waits for it", () => {
    const { storage, full } = fullLog()
    full(false)
    play(keptRounds(storage), "one", 1)
    full(true)
    expect(play(keptRounds(storage), "one", 2)).toBe(false)

    const next = relaunched(storage)
    const store = keptRounds(next)
    expect(store.settled()).toEqual([])
    expect(store.letGo(keptLog(next).sessions)).toBe(false)
    // Written, it is whole; and leaves in the launch after.
    expect(store.flush()).toBe(true)
    expect(store.settled()).toEqual([])
    const [whole] = keptRounds(relaunched(next)).settled()
    expect(whole?.cards).toHaveLength(2)
  })

  it("stays while a card or a paste it holds still waits to be settled, so neither is logged twice", () => {
    const storage = inMemoryStorage()
    const store = keptRounds(storage)
    play(store, "one", 1)
    play(store, "two", 2)
    const paste = { at: "2026-12-20T09:05:00.000Z", pasted: "e", note: null }
    store.append(
      { id: "three", startedAt: "2026-12-20T09:00:00.000Z" },
      { kind: "desk", paste }
    )
    play(store, "four", 4)
    // Closed once they were logged, and before that was marked.
    store.place({
      place: null,
      taking: null,
      pending: [
        {
          line: "rust-rounds:indexing-01/c1",
          since: 1,
          event: event(1),
          guessedWrong: false,
          title: { concept: "indexing", number: 1 },
        },
      ],
      desk: null,
      deskPending: [{ line: "rust-rounds:desk:x", since: 1, paste }],
    })
    const next = keptRounds(relaunched(storage))
    expect(ids(next.settled())).toEqual(["two", "four"])
    // The step still open on it: Back to the card would log it again.
    store.place({
      place: null,
      taking: null,
      pending: [],
      desk: paste,
      deskPending: [],
    })
    const open = keptRounds(relaunched(storage))
    expect(ids(open.settled())).toEqual(["one", "two", "four"])
  })

  it("stays when it isn't as it was given, or the phone doesn't store it", () => {
    const { storage, full } = fullLog()
    full(false)
    play(keptRounds(storage), "one")
    const [one] = keptLog(storage).sessions
    if (one === undefined) throw new Error("it was kept")
    const refusing = fullLog()
    refusing.full(false)
    refusing.storage.setItem(LOG_KEY, storage.getItem(LOG_KEY) ?? "")
    const store = keptRounds(refusing.storage)
    expect(store.letGo([{ ...one, pinned: one.cards }])).toBe(false)
    refusing.full(true)
    expect(store.letGo([one])).toBe(false)
    expect(keptLog(refusing.storage).sessions).toEqual([one])
  })
})

describe("home's answer covers a sitting", () => {
  const sitting: Session = {
    id: "one",
    startedAt: "2026-12-20T09:00:00.000Z",
    cards: [event(1, "n1"), { ...event(2), refines: "n0" }],
    pinned: [],
    fromMyDesk: [
      { at: "2026-12-20T09:05:00.000Z", pasted: "error", note: "n2" },
    ],
    tutorGuessedWrong: [],
  }
  const all = playedOf({
    schema: "some-ui.rust-round-log/1",
    sessions: [sitting],
  })
  const without = (key: "notes" | "pastes", name: string): Played => ({
    ...all,
    [key]: new Set([...all[key]].filter((each) => each !== name)),
  })
  const lastAt = new Map([...all.lastAt].slice(1))
  const missing = (
    cards: "no-room" | null,
    names: "no-room" | null
  ): Played["missing"] => ({ cards, names })

  it.each<[string, Played, boolean]>([
    ["all of it", all, true],
    ["nothing", NOTHING_PLAYED, false],
    ["home not heard yet", UNHEARD, false],
    ["the pairing not read yet", { ...all, ...READING_HOME }, false],
    ["a card short", { ...all, lastAt }, false],
    [
      "a card's earlier play",
      {
        ...all,
        lastAt: new Map([
          ...all.lastAt,
          ["indexing-01/c1", "2026-12-19T09:00:00.000Z"],
        ]),
      },
      false,
    ],
    ["a note short", without("notes", "n1"), false],
    ["the note it says again short", without("notes", "n0"), false],
    ["a paste short", without("pastes", "2026-12-20T09:05:00.000Z"), false],
    [
      "no room for names",
      { ...all, notes: new Set(), missing: missing(null, "no-room") },
      true,
    ],
    [
      "no room for older cards",
      {
        ...NOTHING_PLAYED,
        lastAt,
        missing: missing("no-room", "no-room"),
      },
      true,
    ],
  ])("%s", (_, answer, covers) => {
    expect(playedCovers(answer, sitting)).toBe(covers)
  })
})
