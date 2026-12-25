/**
 * The phone session over its ports (#2235): the worked example plays end to
 * end with every step skippable, leaving at any card and coming back lands
 * on it with nothing lost, and no state is an end. Voice notes are taken on
 * the phone's take pattern over the simulated microphone every screen's
 * tests share (`./ports`), on faked timers.
 */
import type { CardEvent } from "@rust-rounds/lib/formats"
import { RoundLogSchema } from "@rust-rounds/lib/formats"
import { NOTHING_ON_HOME } from "@rust-rounds/lib/play/held"
import type { PlayState } from "@rust-rounds/lib/play/machine"
import { lineOf } from "@rust-rounds/lib/play/machine"
import type { RustRoundsRuntime } from "@rust-rounds/lib/play/runtime"
import { createRustRounds } from "@rust-rounds/lib/play/runtime"
import {
  HELD_KEY,
  keptRounds,
  LOG_KEY,
  PLACE_KEY,
} from "@rust-rounds/lib/play/store"
import {
  INDEXING_01,
  INDEXING_01_NOTES,
  INDEXING_01_RUNS,
} from "@rust-rounds/lib/worked-example"
import { inMemoryStorage } from "@some-ui/core-utils"
import { SPEAKING } from "@some-ui/voice-capture/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { TestPorts } from "./ports"
import { fullLog, keptNote, testNotes, testPorts } from "./ports"

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

function opened(ports: TestPorts): RustRoundsRuntime {
  const runtime = createRustRounds(ports)
  runtime.attach()
  return runtime
}

const visitOf = (state: PlayState): string =>
  state.place === null ? "none" : state.place.visit.card

const storedLog = (storage: Storage): Array<CardEvent> =>
  keptRounds(storage)
    .open()
    .log.sessions.flatMap((session) => session.cards)

/** The microphone's timers run `ms` on. */
const settle = async (ms = 0): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms)
}

/** Taps the card's note on, lets the microphone open, and talks two seconds. */
async function talking(runtime: RustRoundsRuntime): Promise<void> {
  runtime.dispatch({ type: "tapNote" })
  await settle(2_000)
}

/** Talks two seconds into the card's note, taps it off, and lets it be kept. */
async function noted(runtime: RustRoundsRuntime): Promise<void> {
  await talking(runtime)
  runtime.dispatch({ type: "tapNote" })
  await settle()
}

const NOTE = expect.stringMatching(/^take-/)
const LINE_A = lineOf({ round: INDEXING_01.id, card: "a" })

describe("the worked example", () => {
  it("plays every card with Next alone, rustc's result on each from the start, and never ends", () => {
    const ports = testPorts()
    const runtime = opened(ports)
    expect(runtime.getSnapshot().screen.kind).toBe("menu")

    runtime.dispatch({ type: "continue" })
    const seen: Array<string> = []
    for (let n = 0; n < INDEXING_01.cards.length; n += 1) {
      seen.push(visitOf(runtime.getSnapshot()))
      runtime.dispatch({ type: "next" })
    }
    expect(seen).toEqual(["a", "b", "c", "d"])
    // There is no last card: Next comes back round to the first.
    expect(runtime.getSnapshot().screen.kind).toBe("card")
    expect(visitOf(runtime.getSnapshot())).toBe("a")

    const events = storedLog(ports.storage)
    expect(events.map((event) => event.card)).toEqual(["a", "b", "c", "d"])
    expect(events.every((event) => !event.skipped)).toBe(true)
    // Each card's recorded run, as rustc 1.97 printed it.
    expect(events.map((event) => event.rustc)).toEqual(
      ["a", "b", "c", "d"].map((card) => INDEXING_01_RUNS[card])
    )
    expect(
      RoundLogSchema.safeParse(keptRounds(ports.storage).open().log).success
    ).toBe(true)
  })

  it("logs a card left with Next, saying nothing, with nothing picked and its run shown", () => {
    const ports = testPorts()
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "next" })
    const [event] = storedLog(ports.storage)
    expect(event).toMatchObject({
      card: "a",
      picked: null,
      note: null,
      skipped: false,
      rustc: INDEXING_01_RUNS.a,
    })
  })

  it("keeps the note said on a card, Redo's in place of the first (D2)", async () => {
    const ports = testPorts()
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })

    await noted(runtime)
    expect(ports.notes.mic.asked()).toBe(1)
    const note = runtime.getSnapshot().place?.visit.note
    expect(note).toEqual(NOTE)
    expect(ports.notes.store.getSnapshot()).toEqual([
      expect.objectContaining({ id: note, answers: LINE_A }),
    ])

    // Redo: the new take is the card's note, and the first one is kept.
    await noted(runtime)
    const redone = runtime.getSnapshot().place?.visit.note
    expect(redone).toEqual(NOTE)
    expect(redone).not.toBe(note)
    expect(ports.notes.store.getSnapshot()).toEqual([
      expect.objectContaining({ id: note, standing: "earlier" }),
      expect.objectContaining({ id: redone, standing: "current" }),
    ])

    runtime.dispatch({ type: "next" })
    expect(storedLog(ports.storage)[0]).toMatchObject({
      card: "a",
      picked: null,
      note: redone,
      skipped: false,
    })
  })

  it("sets the card's note aside, kept, and logs the card with none (D3)", async () => {
    const ports = testPorts()
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    await noted(runtime)
    const note = runtime.getSnapshot().place?.visit.note
    runtime.dispatch({ type: "letGoNote", place: "phone" })
    expect(runtime.getSnapshot()).toMatchObject({
      place: { visit: { note: null } },
      said: { kind: "setAside", place: "phone" },
    })
    expect(ports.notes.store.getSnapshot()).toEqual([
      expect.objectContaining({ id: note, standing: "set-aside" }),
    ])
    expect(keptRounds(ports.storage).open().place?.visit.note).toBeNull()
    runtime.dispatch({ type: "next" })
    expect(storedLog(ports.storage)[0]).toMatchObject({ card: "a", note: null })
  })

  it("plays the card's note, and stops it on Next", async () => {
    const ports = testPorts()
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    await noted(runtime)
    runtime.dispatch({ type: "playNote" })
    await settle()
    expect(ports.notes.player.playing()).toBe(1)
    runtime.dispatch({ type: "next" })
    expect(ports.notes.player.playing()).toBe(0)
  })

  it("plays a refine card's earlier note, and nothing on any other card (RR6)", async () => {
    const storage = inMemoryStorage()
    keptRounds(storage).hold({
      rounds: [
        {
          ...INDEXING_01,
          id: "borrowing-01",
          concept: "borrowing",
          cards: [
            {
              kind: "refine",
              id: "say-again",
              note: "earlier-1",
              nudge: "rustc names a trait here.",
              aim: "understand",
              say: "Say which trait is missing.",
            },
          ],
        },
      ],
      runs: {},
      notes: [],
      notesMissing: false,
      home: NOTHING_ON_HOME,
    })
    const notes = testNotes([
      keptNote("earlier-1", "rust-rounds:indexing-01/a"),
    ])
    const ports = testPorts(storage, notes)
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "playEarlier" })
    await settle()
    expect(ports.notes.player.playing()).toBe(0)

    runtime.dispatch({ type: "play", concept: "borrowing" })
    runtime.dispatch({ type: "playEarlier" })
    await settle()
    expect(ports.notes.player.playing()).toBe(1)
    expect(runtime.getSnapshot().notes.playback).toMatchObject({
      kind: "playing",
      id: "earlier-1",
    })
  })

  it("logs a card left mid-take once its note lands", async () => {
    const ports = testPorts()
    ports.notes.mic.script({
      ...SPEAKING,
      finish: { kind: "after", ms: 1_000 },
    })
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    await talking(runtime)
    runtime.dispatch({ type: "next" })
    // Moved on at once; the card waits for its note.
    expect(visitOf(runtime.getSnapshot())).toBe("b")
    expect(storedLog(ports.storage)).toEqual([])
    await settle(1_000)
    expect(storedLog(ports.storage)).toEqual([
      expect.objectContaining({ card: "a", note: NOTE, skipped: false }),
    ])
    // The note is the card it was said on's, not the one now on screen.
    expect(runtime.getSnapshot().place?.visit.note).toBeNull()
  })

  it("logs a card left mid-take as it stands when the take keeps nothing", async () => {
    const ports = testPorts()
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "tapNote" })
    await settle(300)
    runtime.dispatch({ type: "next" })
    await settle()
    expect(storedLog(ports.storage)).toEqual([
      expect.objectContaining({ card: "a", note: null }),
    ])
  })

  /** Each way on from a note under way. */
  const WAYS: Record<
    string,
    (runtime: RustRoundsRuntime, detach: () => void) => void
  > = {
    "the next card": (runtime) => runtime.dispatch({ type: "next" }),
    "the next card, from a Redo": (runtime) =>
      runtime.dispatch({ type: "next" }),
    "back from the desk": (runtime) => runtime.dispatch({ type: "deskBack" }),
    "back from the desk, a paste on it": (runtime) =>
      runtime.dispatch({ type: "deskBack" }),
    "the screen going": (_, detach) => detach(),
  }

  it.each(Object.entries(WAYS))(
    "VC6: leaves a note lost on the way on to the shell, and says nothing of it: %s",
    async (way, goOn) => {
      const ports = testPorts()
      const runtime = createRustRounds(ports)
      const detach = runtime.attach()
      runtime.dispatch({ type: "continue" })
      if (way.endsWith("Redo")) await noted(runtime)
      const desk = way.startsWith("back from the desk")
      if (desk) runtime.dispatch({ type: "desk" })
      if (way.endsWith("paste on it"))
        runtime.dispatch({ type: "deskText", text: "error[E0382]" })
      ports.notes.keeping("failed")
      if (desk) {
        runtime.dispatch({ type: "deskTapNote" })
        await settle(1_000)
      } else await talking(runtime)
      goOn(runtime, detach)
      await settle()
      const { ended } = ports.notes.pattern.getSnapshot()
      // Left: the kit tells the shell, and the pattern's parts skip it.
      expect(ended).toMatchObject({ ending: "failed", left: true })
      const { said } = runtime.getSnapshot()
      expect(said === null || said.kind === "ended").toBe(true)
    }
  )

  it("logs a card whose note was lost after moving on, with none", async () => {
    const ports = testPorts()
    ports.notes.keeping("failed")
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    await talking(runtime)
    runtime.dispatch({ type: "next" })
    await settle()
    expect(storedLog(ports.storage)).toEqual([
      expect.objectContaining({ card: "a", note: null }),
    ])
  })

  it.each(["kept", "failed"] as const)(
    "logs a card left mid-Redo once its take ends, %s, with the note it then has (D2)",
    async (how) => {
      const ports = testPorts()
      const runtime = opened(ports)
      runtime.dispatch({ type: "continue" })
      await noted(runtime)
      const first = runtime.getSnapshot().place?.visit.note
      ports.notes.mic.script({
        ...SPEAKING,
        finish: { kind: "after", ms: 1_000 },
      })
      ports.notes.keeping(how)
      await talking(runtime)
      runtime.dispatch({ type: "next" })
      await settle(1_000)
      const [logged] = storedLog(ports.storage)
      if (how === "kept") {
        expect(logged?.note).toEqual(NOTE)
        expect(logged?.note).not.toBe(first)
      } else {
        expect(logged?.note).toBe(first)
      }
    }
  )

  it("never serves a card waiting on its note as a new one", async () => {
    const ports = testPorts()
    ports.notes.mic.script({ ...SPEAKING, finish: { kind: "never" } })
    const runtime = opened(ports)
    runtime.dispatch({ type: "play", concept: "indexing" })
    await talking(runtime)
    for (let n = 0; n < 4; n += 1) runtime.dispatch({ type: "next" })
    // a waits on its note: b, c, d were new, then a again only as played.
    expect(runtime.getSnapshot().place?.visit).toMatchObject({
      card: "a",
      again: "played",
    })
  })

  it("says when the card was had before, and when it is the only one", () => {
    const storage = inMemoryStorage()
    const [first] = INDEXING_01.cards
    keptRounds(storage).hold({
      rounds: [
        {
          ...INDEXING_01,
          id: "borrowing-01",
          concept: "borrowing",
          cards: first === undefined ? [] : [first],
        },
      ],
      runs: {},
      notes: [],
      notesMissing: false,
      home: NOTHING_ON_HOME,
    })
    const runtime = opened(testPorts(storage))
    runtime.dispatch({ type: "play", concept: "borrowing" })
    expect(runtime.getSnapshot().place?.visit.again).toBe("fresh")
    runtime.dispatch({ type: "next" })
    expect(runtime.getSnapshot().place?.visit.again).toBe("same")
  })

  it("logs where the tutor's guess differed from rustc's recorded run", () => {
    const storage = inMemoryStorage()
    // A round whose first card rustc refuses, guessed to panic.
    const [first] = INDEXING_01.cards
    if (first?.kind !== "read") throw new Error("the example opens on a read")
    const round = {
      ...INDEXING_01,
      id: "indexing-02",
      cards: [{ ...first, expect: { outcome: "panics" as const } }],
    }
    keptRounds(storage).hold({
      rounds: [round],
      runs: { "indexing-02/a": INDEXING_01_RUNS.a! },
      notes: [],
      notesMissing: false,
      home: NOTHING_ON_HOME,
    })
    const runtime = opened(testPorts(storage))
    runtime.dispatch({ type: "continue" })
    for (let n = 0; n < 4; n += 1) runtime.dispatch({ type: "next" })
    expect(runtime.getSnapshot().place?.visit.round).toBe("indexing-02")
    runtime.dispatch({ type: "next" })
    const [session] = keptRounds(storage).open().log.sessions
    expect(session?.tutorGuessedWrong).toEqual([
      { round: "indexing-02", card: "a" },
    ])
  })

  it("plays a pasted round's cards with no run on the phone yet", () => {
    const ports = testPorts()
    const runtime = opened(ports)
    const round = { ...INDEXING_01, id: "indexing-02" }
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({
      type: "reply",
      text: `\`\`\`json\n${JSON.stringify(round)}\n\`\`\``,
    })
    runtime.dispatch({ type: "takeReply" })
    expect(runtime.getSnapshot().screen).toMatchObject({
      answer: { kind: "taken", concept: "indexing", cards: 4 },
    })
    expect(keptRounds(ports.storage).open().held.notesMissing).toBe(true)
    runtime.dispatch({ type: "continue" })
    for (let n = 0; n < 4; n += 1) runtime.dispatch({ type: "next" })
    expect(runtime.getSnapshot().place?.visit.round).toBe("indexing-02")
    runtime.dispatch({ type: "next" })
    const pasted = storedLog(ports.storage).find(
      (event) => event.round === "indexing-02"
    )
    expect(pasted?.rustc).toBeNull()
  })

  it("keeps a round it took that the phone refused to keep when home's write lands", () => {
    const storage = inMemoryStorage()
    const setItem = storage.setItem.bind(storage)
    let full = true
    storage.setItem = (key, value): void => {
      if (full && key === HELD_KEY) throw new Error("QuotaExceededError")
      setItem(key, value)
    }
    const runtime = opened(testPorts(storage))
    const round = { ...INDEXING_01, id: "indexing-02" }
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({
      type: "reply",
      text: `\`\`\`json\n${JSON.stringify(round)}\n\`\`\``,
    })
    runtime.dispatch({ type: "takeReply" })
    expect(runtime.getSnapshot().notKept.held).toBe(true)

    full = false
    const home = keptRounds(storage)
    home.hold({
      ...home.held(),
      runs: { "indexing-01/a": INDEXING_01_RUNS.a! },
    })
    const { held } = runtime.getSnapshot()
    expect(held.rounds.map(({ id }) => id)).toEqual([round.id])
    expect(held.runs["indexing-01/a"]).toEqual(INDEXING_01_RUNS.a)
  })

  it("plays what home sends while it is on screen", () => {
    const ports = testPorts()
    const runtime = opened(ports)
    const round = { ...INDEXING_01, id: "indexing-02" }
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({
      type: "reply",
      text: `\`\`\`json\n${JSON.stringify(round)}\n\`\`\``,
    })
    runtime.dispatch({ type: "takeReply" })
    runtime.dispatch({ type: "continue" })
    for (let n = 0; n < 4; n += 1) runtime.dispatch({ type: "next" })

    // The exchange with home keeps its own store over the same storage.
    const home = keptRounds(ports.storage)
    const fromHome = { ...INDEXING_01, id: "borrowing-01" }
    home.hold({
      ...home.held(),
      rounds: [...home.held().rounds, fromHome],
      runs: { "indexing-02/a": INDEXING_01_RUNS.a! },
      home: { ...NOTHING_ON_HOME, fetched: [fromHome.id] },
    })
    const { held } = runtime.getSnapshot()
    expect(held.runs["indexing-02/a"]).toEqual(INDEXING_01_RUNS.a)
    expect(held.rounds.map(({ id }) => id)).toEqual([round.id, fromHome.id])
  })

  it("pins a card once", () => {
    const ports = testPorts()
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "pin" })
    runtime.dispatch({ type: "pin" })
    expect(runtime.getSnapshot().place?.visit.pinned).toBe(true)
    expect(keptRounds(ports.storage).open().log.sessions[0]?.pinned).toEqual([
      { round: INDEXING_01.id, card: "a" },
    ])
  })
})

describe("leaving and coming back", () => {
  it("reopens on the card left, with its note", () => {
    const storage = inMemoryStorage()
    const first = opened(testPorts(storage))
    first.dispatch({ type: "continue" })
    first.dispatch({ type: "next" })
    first.dispatch({ type: "pin" })
    const ports = first.getSnapshot()
    expect(visitOf(ports)).toBe("b")

    // The app is gone; a new opening over the same phone.
    const again = opened(testPorts(storage))
    const state = again.getSnapshot()
    expect(state.screen.kind).toBe("card")
    expect(visitOf(state)).toBe("b")
    expect(state.place?.visit.pinned).toBe(true)
    // A new session in the log; the old one kept whole.
    again.dispatch({ type: "next" })
    const log = keptRounds(storage).open().log
    expect(log.sessions.map((session) => session.cards.length)).toEqual([1, 1])
  })

  it("hears the microphone no more once the screen is gone, and the next opening logs what waited", async () => {
    const storage = inMemoryStorage()
    const notes = testNotes()
    notes.mic.script({ ...SPEAKING, finish: { kind: "after", ms: 1_000 } })
    const runtime = createRustRounds(testPorts(storage, notes))
    const detach = runtime.attach()
    runtime.dispatch({ type: "continue" })
    await talking(runtime)
    runtime.dispatch({ type: "next" })
    detach()
    expect(notes.pattern.getSnapshot().take.kind).toBe("keeping")
    await settle(1_000)
    // Nothing heard it land: the card waits, kept with the place.
    expect(storedLog(storage)).toEqual([])
    expect(keptRounds(storage).open().pending).toHaveLength(1)

    opened(testPorts(storage, notes))
    expect(storedLog(storage)).toEqual([
      expect.objectContaining({ card: "a", note: NOTE }),
    ])
    // Settled: what waited is gone from the kept place.
    expect(keptRounds(storage).open().pending).toEqual([])
  })

  it("logs a card waiting on its note once, when a newer opening hears it land", async () => {
    const storage = inMemoryStorage()
    const notes = testNotes()
    notes.mic.script({ ...SPEAKING, finish: { kind: "after", ms: 1_000 } })
    const first = createRustRounds(testPorts(storage, notes))
    const detach = first.attach()
    first.dispatch({ type: "continue" })
    await talking(first)
    first.dispatch({ type: "tapNote" })
    first.dispatch({ type: "next" })
    detach()
    // Back again while the note is still being kept: one microphone, one phone.
    const second = opened(testPorts(storage, notes))
    expect(second.getSnapshot().pending).toHaveLength(1)
    await settle(1_000)
    expect(storedLog(storage)).toEqual([
      expect.objectContaining({ card: "a", note: NOTE }),
    ])
    expect(keptRounds(storage).open().pending).toEqual([])
  })

  it("logs a card once when two openings both settle it", async () => {
    const storage = inMemoryStorage()
    const notes = testNotes()
    notes.mic.script({ ...SPEAKING, finish: { kind: "after", ms: 1_000 } })
    const first = opened(testPorts(storage, notes))
    first.dispatch({ type: "continue" })
    await talking(first)
    first.dispatch({ type: "next" })
    // Never detached: both hear the same microphone, both hold the card.
    const second = opened(testPorts(storage, notes))
    expect(first.getSnapshot().pending).toHaveLength(1)
    expect(second.getSnapshot().pending).toHaveLength(1)
    await settle(1_000)
    expect(first.getSnapshot().pending).toEqual([])
    expect(second.getSnapshot().pending).toEqual([])
    expect(storedLog(storage)).toEqual([
      expect.objectContaining({ card: "a", note: NOTE }),
    ])
  })

  it("puts a note that lands after the screen is gone on its card, at the next opening", async () => {
    const storage = inMemoryStorage()
    const notes = testNotes()
    const first = createRustRounds(testPorts(storage, notes))
    const detach = first.attach()
    first.dispatch({ type: "continue" })
    await talking(first)
    detach()
    await settle()
    const [kept] = notes.store.getSnapshot()

    const again = opened(testPorts(storage, notes))
    expect(again.getSnapshot()).toMatchObject({
      taking: null,
      place: { visit: { card: "a", note: kept?.id } },
    })
    expect(keptRounds(storage).open()).toMatchObject({
      taking: null,
      place: { visit: { card: "a", note: kept?.id } },
    })
  })

  it("puts a note on its card when it lands after the next opening", async () => {
    const storage = inMemoryStorage()
    const notes = testNotes()
    notes.mic.script({ ...SPEAKING, finish: { kind: "after", ms: 1_000 } })
    const first = createRustRounds(testPorts(storage, notes))
    const detach = first.attach()
    first.dispatch({ type: "continue" })
    await talking(first)
    detach()

    const again = opened(testPorts(storage, notes))
    // Still being kept: a tap starts no second take over it.
    again.dispatch({ type: "tapNote" })
    await settle()
    expect(notes.mic.asked()).toBe(1)
    await settle(1_000)
    expect(again.getSnapshot()).toMatchObject({
      taking: null,
      place: { visit: { card: "a", note: NOTE } },
    })
    again.dispatch({ type: "next" })
    expect(storedLog(storage)).toEqual([
      expect.objectContaining({ card: "a", note: NOTE }),
    ])
  })

  it("settles a card an ended app left waiting, once reopened, from the note the phone holds", async () => {
    const storage = inMemoryStorage()
    const first = opened(testPorts(storage))
    first.dispatch({ type: "continue" })
    await talking(first)
    first.dispatch({ type: "next" })
    // The app is ended before the note's end is heard; the phone kept it.
    expect(keptRounds(storage).open().pending).toHaveLength(1)
    const phone = testNotes([keptNote("note-kept", LINE_A)])

    opened(testPorts(storage, phone))
    expect(storedLog(storage)).toEqual([
      expect.objectContaining({ card: "a", note: "note-kept" }),
    ])
    expect(keptRounds(storage).open().pending).toEqual([])
  })

  it("settles a card an ended app left waiting only once the phone has read its notes (KS1)", async () => {
    const storage = inMemoryStorage()
    const first = opened(testPorts(storage))
    first.dispatch({ type: "continue" })
    await talking(first)
    first.dispatch({ type: "next" })
    // The phone holds the note, and finds it only once it has read them all.
    const notes = testNotes([keptNote("note-kept", LINE_A)])
    let known = false
    let read = (_all: boolean): void => undefined
    const slow = {
      ...testPorts(storage),
      notes: {
        ...notes,
        keptOn: (line: string, since: number): string | null =>
          known ? notes.keptOn(line, since) : null,
        whenRead: (then: (all: boolean) => void): void => {
          read = then
        },
      },
    }
    const leave = createRustRounds(slow).attach()
    const early = read
    expect(storedLog(storage)).toEqual([])
    // Left before it had: the next opening's to settle.
    leave()
    early(true)
    expect(storedLog(storage)).toEqual([])
    expect(keptRounds(storage).open().pending).toHaveLength(1)

    createRustRounds(slow).attach()
    known = true
    read(true)
    expect(storedLog(storage)).toEqual([
      expect.objectContaining({ card: "a", note: "note-kept" }),
    ])
    expect(keptRounds(storage).open().pending).toEqual([])
  })

  it.each([
    ["with the note the second read found", true, "note-kept"],
    ["without it once the second read failed too", false, null],
  ])(
    "reads the phone's notes again after a failed read, and records on its card %s (KS1)",
    async (_, second, note) => {
      const storage = inMemoryStorage()
      const first = opened(testPorts(storage))
      first.dispatch({ type: "continue" })
      await talking(first)
      // The app is ended as the take is under way, and opens on the card.
      const notes = testNotes([keptNote("note-kept", LINE_A)])
      const asked: Array<(read: boolean) => void> = []
      const again = createRustRounds({
        ...testPorts(storage),
        notes: {
          ...notes,
          // What the phone couldn't read, it doesn't know.
          keptOn: (line, since) => (second ? notes.keptOn(line, since) : null),
          whenRead: (then) => void asked.push(then),
        },
      })
      again.attach()
      asked[0]?.(false)
      // Held for no later card: a tap while it reads does nothing.
      again.dispatch({ type: "tapNote" })
      asked[1]?.(second)
      await settle(0)
      expect(asked).toHaveLength(2)
      expect(notes.mic.asked()).toBe(0)
      expect(again.getSnapshot().place?.visit.note).toBe(note)
      again.dispatch({ type: "tapNote" })
      await settle(2_000)
      expect(again.getSnapshot().notes.take.kind).toBe("recording")
    }
  )

  it("reads no more once the screen has gone", () => {
    const asked: Array<(read: boolean) => void> = []
    const leave = createRustRounds({
      ...testPorts(inMemoryStorage()),
      notes: { ...testNotes(), whenRead: (then) => void asked.push(then) },
    }).attach()
    leave()
    asked[0]?.(false)
    expect(asked).toHaveLength(1)
  })

  it.each([
    ["the Redo's note, which the phone holds", true],
    ["its first note, when the phone holds no other", false],
  ])("settles a card an ended app left mid-Redo with %s", async (_, landed) => {
    const storage = inMemoryStorage()
    const first = opened(testPorts(storage))
    first.dispatch({ type: "continue" })
    await noted(first)
    const note = first.getSnapshot().place?.visit.note
    await talking(first)
    first.dispatch({ type: "next" })
    expect(keptRounds(storage).open().pending).toHaveLength(1)
    const phone = testNotes(landed ? [keptNote("note-redo", LINE_A)] : [])

    opened(testPorts(storage, phone))
    expect(storedLog(storage)).toEqual([
      expect.objectContaining({
        card: "a",
        note: landed ? "note-redo" : note,
      }),
    ])
  })

  it("logs a card an ended app left waiting as it stood when the phone holds no note", async () => {
    const storage = inMemoryStorage()
    const first = opened(testPorts(storage))
    first.dispatch({ type: "continue" })
    await talking(first)
    first.dispatch({ type: "next" })
    opened(testPorts(storage))
    expect(storedLog(storage)).toEqual([
      expect.objectContaining({ card: "a", note: null }),
    ])
  })

  it("keeps saying a log write was refused until the log itself is kept", () => {
    const storage = inMemoryStorage()
    const ports = testPorts(storage)
    // The log cannot be written; the place can.
    const runtime = opened({
      ...ports,
      store: { ...ports.store, append: (): boolean => false },
    })
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "next" })
    expect(runtime.getSnapshot().notKept).toEqual({
      log: true,
      held: false,
      place: false,
    })
    runtime.dispatch({ type: "pin" })
    expect(runtime.getSnapshot().notKept.log).toBe(true)
  })

  it("writes a card the log refused with the next one, each once, and says so until then", () => {
    const { storage, full } = fullLog()
    const runtime = opened(testPorts(storage))
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "next" })
    expect(storedLog(storage)).toEqual([])
    expect(runtime.getSnapshot().notKept.log).toBe(true)
    // Another refused card, and a place kept, leave the warning on.
    runtime.dispatch({ type: "next" })
    runtime.dispatch({ type: "pin" })
    expect(runtime.getSnapshot().notKept).toMatchObject({
      log: true,
      place: false,
    })

    full(false)
    runtime.dispatch({ type: "next" })
    expect(storedLog(storage).map((event) => event.card)).toEqual([
      "a",
      "b",
      "c",
    ])
    expect(runtime.getSnapshot().notKept.log).toBe(false)
    expect(keptRounds(storage).open().unlogged).toBe(0)
  })

  it("keeps a card the log refused across a reopen, and logs it once", async () => {
    const { storage, full } = fullLog()
    const notes = testNotes()
    const first = opened(testPorts(storage, notes))
    first.dispatch({ type: "continue" })
    await talking(first)
    first.dispatch({ type: "next" })
    await settle()
    expect(storedLog(storage)).toEqual([])
    expect(keptRounds(storage).open()).toMatchObject({
      unlogged: 1,
      pending: [],
    })

    // The app is ended; room is made.
    full(false)
    const again = opened(testPorts(storage, notes))
    expect(again.getSnapshot().notKept.log).toBe(false)
    again.dispatch({ type: "next" })
    expect(storedLog(storage)).toEqual([
      expect.objectContaining({ card: "a", note: NOTE }),
      expect.objectContaining({ card: "b" }),
    ])
  })

  it("says a refused card at the next opening until the log takes it", () => {
    const { storage } = fullLog()
    const first = opened(testPorts(storage))
    first.dispatch({ type: "continue" })
    first.dispatch({ type: "next" })
    const again = opened(testPorts(storage))
    expect(again.getSnapshot().notKept.log).toBe(true)
    expect(keptRounds(storage).open().unlogged).toBe(1)
  })

  it("logs a card still waiting at the next opening once, when its settling was refused", async () => {
    const { storage, full } = fullLog()
    const notes = testNotes()
    const first = opened(testPorts(storage, notes))
    first.dispatch({ type: "continue" })
    await talking(first)
    first.dispatch({ type: "next" })
    const { pending } = keptRounds(storage).open()
    await settle()
    // Kept to write again, and still waiting too: the place's last write
    // did not survive the app being ended.
    const { place, taking, desk, deskPending } = keptRounds(storage).open()
    keptRounds(storage).place({ place, taking, pending, desk, deskPending })
    expect(keptRounds(storage).open()).toMatchObject({
      unlogged: 1,
      pending: [expect.objectContaining({ line: pending[0]?.line })],
    })

    full(false)
    opened(testPorts(storage, notes))
    expect(storedLog(storage)).toEqual([
      expect.objectContaining({ card: "a", note: NOTE }),
    ])
    expect(keptRounds(storage).open()).toMatchObject({
      unlogged: 0,
      pending: [],
    })
  })

  it("reads a place kept before a take under way was kept with it, and before TALK5 with its card's stage and pick", () => {
    const storage = inMemoryStorage()
    const first = opened(testPorts(storage))
    first.dispatch({ type: "continue" })
    const { place, pending } = keptRounds(storage).open()
    if (place === null) throw new Error("a card is open")
    const before = {
      ...place,
      visit: {
        ...place.visit,
        stage: "speak",
        picked: "Not sure",
        shown: false,
      },
    }
    storage.setItem(PLACE_KEY, JSON.stringify({ v: 1, place: before, pending }))
    const again = opened(testPorts(storage))
    expect(again.getSnapshot().place?.visit).toEqual(place.visit)
    const copies = Array.from({ length: storage.length }, (_, index) =>
      storage.key(index)
    ).filter((key) => key?.startsWith(`${PLACE_KEY}:unreadable:`))
    expect(copies).toEqual([])
  })

  it("never writes over a log it could not read", () => {
    const storage = inMemoryStorage()
    storage.setItem(LOG_KEY, '{"schema":"something else"}')
    const runtime = opened(testPorts(storage))
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "next" })
    const copies = Array.from({ length: storage.length }, (_, index) =>
      storage.key(index)
    ).filter((key) => key?.startsWith(`${LOG_KEY}:unreadable:`))
    expect(copies).toHaveLength(1)
    expect(storage.getItem(copies[0]!)).toBe('{"schema":"something else"}')
  })
})

describe("the tutor's page", () => {
  it("copies a card just left while its note is still being kept", async () => {
    const ports = testPorts()
    ports.notes.mic.script({ ...SPEAKING, finish: { kind: "never" } })
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    await talking(runtime)
    runtime.dispatch({ type: "next" })
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({ type: "copyLog" })
    await Promise.resolve()
    expect(ports.copied[0]).toContain("#### indexing-01, card a (read)")
  })

  it("copies the log with the worked example's notes, for any chat", async () => {
    const ports = testPorts()
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "next" })
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({ type: "copyLog" })
    expect(runtime.getSnapshot().copy.kind).toBe("copying")
    await Promise.resolve()
    expect(runtime.getSnapshot().copy.kind).toBe("copied")
    const [copy] = ports.copied
    expect(copy).toContain("# Rust Rounds: the log, for a tutor")
    expect(copy).toContain(INDEXING_01_NOTES.concepts[0]!.open[0]!.edge)
    expect(copy).toContain("#### indexing-01, card a (read)")
  })

  it("lets only the latest copy say how it went, across leaving the page", async () => {
    let finish: Array<() => void> = []
    const ports = {
      ...testPorts(),
      copy: (): Promise<void> =>
        new Promise<void>((resolve) => {
          finish = [...finish, resolve]
        }),
    }
    const runtime = opened(ports)
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({ type: "copyLog" })
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({ type: "copyLog" })
    expect(runtime.getSnapshot().copy).toMatchObject({ seq: 2 })
    finish[0]?.()
    await Promise.resolve()
    expect(runtime.getSnapshot().copy.kind).toBe("copying")
    finish[1]?.()
    await Promise.resolve()
    expect(runtime.getSnapshot().copy).toMatchObject({
      kind: "copied",
      seq: 2,
      what: "log",
    })
  })

  it("keeps the text on screen when the clipboard refuses", async () => {
    const ports = {
      ...testPorts(),
      copy: (): Promise<void> => Promise.reject(new Error("no")),
    }
    const runtime = opened(ports)
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({ type: "copyLog" })
    await Promise.resolve()
    await Promise.resolve()
    const { copy } = runtime.getSnapshot()
    expect(copy.kind).toBe("failed")
    expect(copy.kind === "failed" && copy.text).toContain("Rust Rounds")
  })

  it("refuses a malformed reply with what to send back, and copies it", async () => {
    const ports = testPorts()
    const runtime = opened(ports)
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({ type: "takeReply" })
    expect(runtime.getSnapshot().screen).toMatchObject({
      answer: { kind: "empty" },
    })
    runtime.dispatch({ type: "reply", text: '{"cards": []}' })
    runtime.dispatch({ type: "takeReply" })
    const { screen } = runtime.getSnapshot()
    expect(screen).toMatchObject({ answer: { kind: "refused" } })
    runtime.dispatch({ type: "copyFix" })
    await Promise.resolve()
    expect(ports.copied[0]).toContain("Rust Rounds checked your reply")
    expect(runtime.getSnapshot().copy).toMatchObject({
      kind: "copied",
      what: "fix",
    })
  })

  it("takes a round once, and keeps it and its notes across a reopen", () => {
    const ports = testPorts()
    const runtime = opened(ports)
    const round = { ...INDEXING_01, id: "indexing-02" }
    const notes = { ...INDEXING_01_NOTES, round: "indexing-02" }
    const reply = [round, notes]
      .map((value) => `\`\`\`json\n${JSON.stringify(value)}\n\`\`\``)
      .join("\n")
    runtime.dispatch({ type: "tutor" })
    runtime.dispatch({ type: "reply", text: reply })
    runtime.dispatch({ type: "takeReply" })
    runtime.dispatch({ type: "reply", text: reply })
    runtime.dispatch({ type: "takeReply" })
    expect(runtime.getSnapshot().screen).toMatchObject({
      answer: { kind: "already-here" },
    })
    const held = keptRounds(ports.storage).open().held
    expect(held.rounds.map((each) => each.id)).toEqual(["indexing-02"])
    expect(held.notes).toEqual([notes])
    expect(held.notesMissing).toBe(false)
  })
})

describe("the microphone", () => {
  it("says a take tapped off before the microphone opened, and the card can be tapped again (VC2)", async () => {
    const ports = testPorts()
    ports.notes.mic.script({ ...SPEAKING, open: { kind: "cue" } })
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "tapNote" })
    expect(ports.notes.pattern.getSnapshot().take.kind).toBe("opening")
    runtime.dispatch({ type: "tapNote" })
    expect(runtime.getSnapshot()).toMatchObject({
      taking: null,
      said: { kind: "ended", ended: { ending: "early" } },
    })
    // The microphone answers late, and is let go at once.
    ports.notes.mic.answer("open")
    await settle()
    expect(ports.notes.mic.open()).toBe(0)
    runtime.dispatch({ type: "tapNote" })
    expect(ports.notes.mic.asked()).toBe(2)
  })

  it("says a take an earlier opening left on the card on screen, when the phone holds no note from it", async () => {
    const storage = inMemoryStorage()
    const first = opened(testPorts(storage))
    first.dispatch({ type: "continue" })
    await talking(first)
    // The app is ended mid-take, on this card; the phone kept no note.
    const again = opened(testPorts(storage))
    expect(again.getSnapshot()).toMatchObject({
      taking: null,
      said: { kind: "missing" },
    })
    expect(again.getSnapshot().place?.visit.card).toBe("a")
  })

  it("lets a take refused by the microphone end with none, and the card moves on", async () => {
    const ports = testPorts()
    ports.notes.mic.script({
      ...SPEAKING,
      open: { kind: "refuse", reason: "denied", ms: 0 },
    })
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    runtime.dispatch({ type: "tapNote" })
    await settle()
    expect(runtime.getSnapshot()).toMatchObject({
      taking: null,
      said: { kind: "ended", ended: { ending: "blocked", reason: "denied" } },
    })
    runtime.dispatch({ type: "next" })
    expect(visitOf(runtime.getSnapshot())).toBe("b")
    expect(storedLog(ports.storage)).toHaveLength(1)
  })

  it("says the phone has no room once a take finds none, and tries again on the next card", async () => {
    const ports = testPorts()
    ports.notes.keeping("full")
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    await noted(runtime)
    expect(runtime.getSnapshot()).toMatchObject({ noRoom: true, taking: null })
    runtime.dispatch({ type: "next" })
    expect(runtime.getSnapshot().noRoom).toBe(false)
    expect(storedLog(ports.storage)).toHaveLength(1)

    // Room was made: the next card's take is kept.
    ports.notes.keeping("kept")
    await noted(runtime)
    expect(ports.notes.mic.asked()).toBe(2)
    expect(runtime.getSnapshot()).toMatchObject({
      noRoom: false,
      place: { visit: { card: "b", note: NOTE } },
    })
  })

  it("says a kept take it didn't hear, and keeps it as the card's note (D4)", async () => {
    const ports = testPorts()
    ports.notes.mic.script({ ...SPEAKING, level: 0.03 })
    const runtime = opened(ports)
    runtime.dispatch({ type: "continue" })
    await noted(runtime)
    expect(runtime.getSnapshot()).toMatchObject({
      said: { kind: "ended", ended: { ending: "kept", unheard: true } },
      place: { visit: { note: NOTE } },
    })
  })
})

describe("CLP2: the session tells ENGAGE where on a card the owner is", () => {
  /** What was told, each as its kind and the place it names. */
  const told = (ports: TestPorts): Array<string> =>
    ports.engaged.map((event) => {
      expect(event).toMatchObject({
        pipeline: "rust-rounds",
        affordance: "card",
        surface: "apk",
      })
      return event.kind === "left"
        ? `left ${event.place} > ${event.next ?? "away"}`
        : event.kind
    })

  it("reads a card, says it while a take is under way and once kept, and leaves it for the next", async () => {
    const ports = testPorts()
    const runtime = opened(ports)
    // The menu is no place.
    expect(ports.engaged).toEqual([])
    runtime.dispatch({ type: "continue" })
    expect(told(ports)).toEqual(["taken"])
    await talking(runtime)
    expect(told(ports)).toEqual(["taken", "left read > say-it", "taken"])
    runtime.dispatch({ type: "tapNote" })
    await settle()
    // Kept, the note is the card's: still saying it.
    expect(runtime.getSnapshot().place?.visit.note).toEqual(NOTE)
    expect(told(ports)).toHaveLength(3)
    // Next: the next card is read, fresh.
    runtime.dispatch({ type: "next" })
    expect(told(ports).slice(3)).toEqual(["left say-it > read", "taken"])
  })

  it("leaves the card's place while the app is away, and for another screen", async () => {
    const ports = testPorts()
    // Every listener, called in the order each was added, as a page does.
    const heard: Array<(hidden: boolean) => void> = []
    const seen = (hidden: boolean): void => {
      for (const listener of heard) listener(hidden)
    }
    const runtime = opened({
      ...ports,
      onVisibility: (listener): (() => void) => {
        heard.push(listener)
        listener(false)
        return () => undefined
      },
    })
    runtime.dispatch({ type: "continue" })
    seen(true)
    expect(told(ports)).toEqual(["taken", "left read > away"])
    seen(false)
    expect(told(ports)).toEqual(["taken", "left read > away", "taken"])
    // The desk step is no place of the card's: left, for elsewhere.
    runtime.dispatch({ type: "desk" })
    await settle()
    expect(told(ports).slice(3)).toEqual(["left read > elsewhere"])
  })

  it("reads a card reopened with the note an earlier opening kept, until something is said", async () => {
    const storage = inMemoryStorage()
    const notes = testNotes()
    const first = createRustRounds(testPorts(storage, notes))
    const detach = first.attach()
    first.dispatch({ type: "continue" })
    await talking(first)
    first.dispatch({ type: "tapNote" })
    await settle()
    expect(first.getSnapshot().place?.visit.note).toEqual(NOTE)
    detach()
    await settle()
    const ports = testPorts(storage, notes)
    const again = opened(ports)
    expect(again.getSnapshot().place?.visit.note).toEqual(NOTE)
    expect(told(ports)).toEqual(["taken"])
    again.dispatch({ type: "menu" })
    await settle()
    expect(told(ports)).toEqual(["taken", "left read > elsewhere"])
  })

  it("reads a card reopened while an earlier opening's take on it still runs", async () => {
    const storage = inMemoryStorage()
    const notes = testNotes()
    notes.mic.script({ ...SPEAKING, finish: { kind: "after", ms: 1_000 } })
    const first = createRustRounds(testPorts(storage, notes))
    const detach = first.attach()
    first.dispatch({ type: "continue" })
    await talking(first)
    detach()
    const ports = testPorts(storage, notes)
    const again = opened(ports)
    expect(again.getSnapshot().taking).not.toBeNull()
    expect(told(ports)).toEqual(["taken"])
    again.dispatch({ type: "menu" })
    await settle()
    expect(told(ports)).toEqual(["taken", "left read > elsewhere"])
  })

  it("leaves the card on screen as the screen goes", async () => {
    const ports = testPorts()
    const runtime = createRustRounds(ports)
    const detach = runtime.attach()
    runtime.dispatch({ type: "continue" })
    detach()
    await settle()
    expect(told(ports)).toEqual(["taken", "left read > elsewhere"])
    // A detached runtime tells nothing more.
    runtime.dispatch({ type: "next" })
    expect(told(ports)).toHaveLength(2)
  })
})
