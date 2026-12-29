/**
 * The record of voice notes on their way home (`../model`): each event from
 * every state it can meet, and the stored shape read back; and how a run
 * ends after a copy pass, for every note's end and every exchange's (LA14).
 */
import type { HomeExchanged } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

import type {
  CopyEnd,
  CopyPass,
  RefusalKind,
  VoiceHomeState,
  VoiceOut,
} from "@/lib/voice-home/model"
import {
  ASIDE_ANSWERED_MAX,
  INITIAL_VOICE_HOME,
  keptIn,
  marksDue,
  NO_ASIDE,
  NO_PASS,
  parseVoiceHome,
  passWith,
  REFUSAL_KINDS,
  retryable,
  runEnd,
  settled,
  stepVoiceHome,
  UNKNOWN_PAIRING,
  VOICE_OFS,
} from "@/lib/voice-home/model"

const NOTE: VoiceOut = {
  id: "n1",
  of: "reflection",
  ref: "session-7f2a",
  at: "2026-10-25T03:10:00.000Z",
  contentType: "audio/webm;codecs=opus",
}
const OTHER: VoiceOut = { ...NOTE, id: "n2" }
/** When this phone heard home say it holds a note. */
const HEARD = "2026-10-25T03:12:00.000Z"
/** The pairing the phone holds, and another home's (HP1). */
const PAIRING = "pairing-1"
const ANOTHER = "pairing-2"
/** A record under `PAIRING`, nothing copied yet. */
const PAIRED: VoiceHomeState = { ...INITIAL_VOICE_HOME, pairing: PAIRING }

const copied = (state: VoiceHomeState, note: VoiceOut): VoiceHomeState =>
  stepVoiceHome(state, { kind: "copied", note })

describe("the record of voice notes on their way home", () => {
  it("copies a note once, oldest first, and a note with no room waits for it", () => {
    const roomless = stepVoiceHome(INITIAL_VOICE_HOME, {
      kind: "roomless",
      id: "n1",
    })
    expect(roomless.roomless).toEqual(["n1"])
    expect(stepVoiceHome(roomless, { kind: "roomless", id: "n1" })).toBe(
      roomless
    )
    expect(settled(roomless, "n1")).toBe(false)

    const one = copied(roomless, NOTE)
    expect(one).toEqual({ ...INITIAL_VOICE_HOME, waiting: [NOTE] })
    expect(copied(one, { ...NOTE, ref: "other" })).toBe(one)
    expect(copied(one, OTHER).waiting).toEqual([NOTE, OTHER])
    expect(stepVoiceHome(one, { kind: "roomless", id: "n1" })).toBe(one)
  })

  it("VO3: a note with no room for a copy reads as going, and home's word on it, sent straight from its store, settles it", () => {
    const roomless = stepVoiceHome(
      { ...PAIRED, refused: [{ id: "r1", why: "x", because: "fields" }] },
      { kind: "roomless", id: "n1" }
    )
    expect(keptIn(roomless)("n1")).toEqual({ place: "going" })
    // Home didn't take r1: its row says so, until it is tried again.
    expect(keptIn(roomless)("r1")).toEqual({ place: "refused" })
    expect(
      keptIn(stepVoiceHome(roomless, { kind: "retried", id: "r1" }))("r1")
    ).toEqual({ place: "going" })
    const held = stepVoiceHome(roomless, {
      kind: "held",
      id: "n1",
      at: HEARD,
      pairing: PAIRING,
    })
    expect(held).toMatchObject({ roomless: [], held: ["n1"], waiting: [] })
    expect(keptIn(held)("n1")).toEqual({ place: "home", since: HEARD })
    const refused = stepVoiceHome(roomless, {
      kind: "refused",
      pairing: PAIRING,
      id: "n1",
      why: "x",
      because: "fields",
      note: NOTE,
    })
    expect(refused.roomless).toEqual([])
    expect(refused.refused.at(-1)).toEqual({
      id: "n1",
      why: "x",
      because: "fields",
      note: NOTE,
      to: PAIRING,
    })
    expect(keptIn(refused)("n1")).toEqual({ place: "refused" })
    // A word from another pairing's home leaves it to go to this one (HP1).
    expect(
      stepVoiceHome(roomless, {
        kind: "held",
        id: "n1",
        at: HEARD,
        pairing: ANOTHER,
      })
    ).toBe(roomless)
    // Its store has no recording of it now: it no longer reads as going.
    const unsendable = stepVoiceHome(roomless, { kind: "unsendable", id: "n1" })
    expect(unsendable.roomless).toEqual([])
    expect(keptIn(unsendable)("n1")).toEqual({ place: "phone" })
    // A word on a note neither waiting nor without room changes nothing.
    expect(
      stepVoiceHome(PAIRED, {
        kind: "held",
        id: "n9",
        at: HEARD,
        pairing: PAIRING,
      })
    ).toBe(PAIRED)
  })

  it("VO2, VO3: a refusal tried again on a phone with no room goes straight, and home's new word replaces it, once", () => {
    const retried = stepVoiceHome(
      stepVoiceHome(
        {
          ...PAIRED,
          refused: [{ id: "n1", why: "x", because: "fields", note: NOTE }],
        },
        { kind: "retried", id: "n1" }
      ),
      { kind: "roomless", id: "n1" }
    )
    expect(keptIn(retried)("n1")).toEqual({ place: "going" })
    const held = stepVoiceHome(retried, {
      kind: "held",
      id: "n1",
      at: HEARD,
      pairing: PAIRING,
    })
    expect(held).toMatchObject({ held: ["n1"], refused: [], roomless: [] })
    const again = stepVoiceHome(retried, {
      kind: "refused",
      pairing: PAIRING,
      id: "n1",
      why: "y",
      because: "fields",
      note: NOTE,
    })
    expect(again.refused).toEqual([
      { id: "n1", why: "y", because: "fields", note: NOTE, to: PAIRING },
    ])
    expect(keptIn(again)("n1")).toEqual({ place: "refused" })
    expect(settled(again, "n1")).toBe(true)
    // Set back before it went (its store not read yet): refused, as before.
    const setBack = stepVoiceHome(retried, { kind: "unretried", id: "n1" })
    expect(setBack.roomless).toEqual([])
    expect(keptIn(setBack)("n1")).toEqual({ place: "refused" })
    // Home's word landing once it was set back changes nothing here: a held
    // word on a refusal nobody sent again (a delete's receipt) never lets its
    // copy go. Try again sends it again, and home's answer settles it.
    expect(
      stepVoiceHome(setBack, {
        kind: "held",
        id: "n1",
        at: HEARD,
        pairing: PAIRING,
      })
    ).toBe(setBack)
    // A record an earlier build wrote, both refused and without room, reads refused.
    expect(keptIn({ ...setBack, roomless: ["n1"] })("n1")).toEqual({
      place: "refused",
    })
  })

  it("moves a waiting note to held or refused, once, and never copies it again", () => {
    const two = copied(copied(PAIRED, NOTE), OTHER)
    const held = stepVoiceHome(two, {
      kind: "held",
      id: "n1",
      at: HEARD,
      pairing: PAIRING,
    })
    expect(held.waiting).toEqual([OTHER])
    expect(held.held).toEqual(["n1"])
    expect(held.heldAt).toEqual({ n1: HEARD })
    expect(
      stepVoiceHome(held, {
        kind: "held",
        id: "n1",
        at: "2026-12-01T00:00Z",
        pairing: PAIRING,
      })
    ).toBe(held)
    expect(copied(held, NOTE)).toBe(held)

    const refused = stepVoiceHome(held, {
      kind: "refused",
      pairing: PAIRING,
      id: "n2",
      why: "home holds another recording under its name",
      because: "other-recording",
    })
    expect(refused).toEqual({
      waiting: [],
      pairing: PAIRING,
      held: ["n1"],
      heldAt: { n1: HEARD },
      others: {},
      refused: [
        {
          id: "n2",
          why: "home holds another recording under its name",
          because: "other-recording",
          note: OTHER,
          to: PAIRING,
        },
      ],
      roomless: [],
      aside: NO_ASIDE,
      home: null,
      told: [],
    })
    expect(settled(refused, "n2")).toBe(true)
    expect(copied(refused, OTHER)).toBe(refused)
    expect(
      stepVoiceHome(INITIAL_VOICE_HOME, {
        kind: "refused",
        pairing: PAIRING,
        id: "n9",
        why: "x",
        because: "fields",
      })
    ).toBe(INITIAL_VOICE_HOME)
  })

  it("names every kind home's voice_repo::Of takes, in its order (IW1)", () => {
    expect(VOICE_OFS).toEqual([
      "reflection",
      "jobs",
      "scene",
      "game",
      "studio",
      "soundbite",
      "lens",
      "leetype",
      "rust-round",
      "interview",
      "hunch",
      "day",
    ])
  })

  it("reads back what it stored, and nothing else", () => {
    const bite: VoiceOut = {
      ...NOTE,
      id: "b1",
      of: "game",
      ref: "401772981",
      fields: { how: "said-first", strip: "", watching: "1" },
    }
    const said: VoiceOut = {
      ...NOTE,
      id: "r1",
      of: "rust-round",
      ref: "indexing-01:a",
    }
    const answered: VoiceOut = {
      ...NOTE,
      id: "i1",
      of: "interview",
      ref: "2026-w47:read:home-first",
    }
    const state = stepVoiceHome(
      copied(
        copied(copied(copied(INITIAL_VOICE_HOME, NOTE), bite), said),
        answered
      ),
      {
        kind: "roomless",
        id: "n3",
      }
    )
    expect(parseVoiceHome(JSON.stringify(state))).toEqual(state)
    for (const raw of [
      "not json",
      "[]",
      JSON.stringify({ ...state, held: [1] }),
      JSON.stringify({ ...state, waiting: [{ ...NOTE, of: "diary" }] }),
      JSON.stringify({ ...state, waiting: [{ ...bite, fields: { how: 1 } }] }),
      JSON.stringify({ ...state, waiting: [{ ...bite, fields: { of: "x" } }] }),
      JSON.stringify({ ...state, refused: [{ id: "n" }] }),
      JSON.stringify({ ...state, heldAt: { n1: 1 } }),
      JSON.stringify({ ...state, heldAt: [] }),
      JSON.stringify({ waiting: [], held: [], refused: [] }),
    ]) {
      expect([raw, parseVoiceHome(raw)]).toEqual([raw, null])
    }
  })

  it("reads a record written before it noted when home held each note, guessing no time (MIC3), or any set-aside mark (MIC2)", () => {
    const before = { waiting: [], held: ["n1"], refused: [], roomless: [] }
    expect(parseVoiceHome(JSON.stringify(before))).toEqual({
      ...before,
      pairing: null,
      heldAt: {},
      others: {},
      aside: NO_ASIDE,
      home: null,
      told: [],
    })
  })
})

describe("the set-aside marks owed to home (MIC2)", () => {
  const LET_GO = "2026-11-01T09:15:00.000Z"
  const step = (
    state: VoiceHomeState,
    ...events: ReadonlyArray<Parameters<typeof stepVoiceHome>[1]>
  ): VoiceHomeState => events.reduce(stepVoiceHome, state)
  const held = step(copied(copied(PAIRED, NOTE), OTHER), {
    kind: "held",
    id: "n1",
    at: HEARD,
    pairing: PAIRING,
  })

  it("owes a mark once, the first time standing, and makes it due only for a note home holds", () => {
    const owed = step(
      held,
      { kind: "aside", id: "n1", at: LET_GO },
      { kind: "aside", id: "n2", at: LET_GO }
    )
    expect(owed.aside.owed).toEqual([
      { id: "n1", at: LET_GO },
      { id: "n2", at: LET_GO },
    ])
    expect(
      stepVoiceHome(owed, {
        kind: "aside",
        id: "n1",
        at: "2026-11-02T00:00:00.000Z",
      })
    ).toBe(owed)
    // n2 waits to go home: its mark waits with it.
    expect(marksDue(owed)).toEqual([{ id: "n1", at: LET_GO }])
    expect(
      marksDue(
        step(owed, { kind: "held", id: "n2", at: HEARD, pairing: PAIRING })
      )
    ).toHaveLength(2)
  })

  it("answers a mark for good once taken or never takeable, and never owes it again", () => {
    for (const kind of ["marked", "unmarkable"] as const) {
      const answered = step(
        held,
        { kind: "aside", id: "n1", at: LET_GO },
        { kind, id: "n1" }
      )
      expect(answered.aside).toEqual({ owed: [], answered: ["n1"] })
      expect(
        stepVoiceHome(answered, { kind: "aside", id: "n1", at: LET_GO })
      ).toBe(answered)
      // An answer for a mark not owed moves nothing.
      expect(stepVoiceHome(answered, { kind, id: "n2" })).toBe(answered)
    }
  })

  it("takes back a mark owed for a set-aside write that did not happen, and none answered", () => {
    const owed = step(held, { kind: "aside", id: "n1", at: LET_GO })
    expect(stepVoiceHome(owed, { kind: "unowed", id: "n1" }).aside).toEqual(
      NO_ASIDE
    )
    const answered = step(owed, { kind: "marked", id: "n1" })
    expect(stepVoiceHome(answered, { kind: "unowed", id: "n1" })).toBe(answered)
  })

  it("drops a mark owed for a note home refused, and owes none for one", () => {
    const owed = step(held, { kind: "aside", id: "n2", at: LET_GO })
    const refused = step(owed, {
      kind: "refused",
      pairing: PAIRING,
      id: "n2",
      why: "x",
      because: "fields",
    })
    expect(refused.aside.owed).toEqual([])
    expect(
      stepVoiceHome(refused, { kind: "aside", id: "n2", at: LET_GO })
    ).toBe(refused)
  })

  it("remembers at most ASIDE_ANSWERED_MAX answers, the newest, so a forgotten one costs a repeat", () => {
    let state = INITIAL_VOICE_HOME
    for (let i = 0; i <= ASIDE_ANSWERED_MAX; i += 1) {
      state = step(
        state,
        { kind: "aside", id: `n${String(i)}`, at: LET_GO },
        { kind: "marked", id: `n${String(i)}` }
      )
    }
    expect(state.aside.answered).toHaveLength(ASIDE_ANSWERED_MAX)
    expect(state.aside.answered[0]).toBe("n1")
    // The oldest is owed again, and home's answer to it is the same.
    expect(
      step(state, { kind: "aside", id: "n0", at: LET_GO }).aside.owed
    ).toEqual([{ id: "n0", at: LET_GO }])
  })

  it("reads the marks back, and refuses a record whose marks it can't read", () => {
    const state = step(
      held,
      { kind: "aside", id: "n1", at: LET_GO },
      { kind: "aside", id: "n2", at: LET_GO },
      { kind: "marked", id: "n1" }
    )
    expect(parseVoiceHome(JSON.stringify(state))).toEqual(state)
    // An earlier build's record: a count of runs home found no note, and
    // marks given up, are read past.
    const earlier = {
      ...state,
      aside: {
        owed: [{ id: "n2", at: LET_GO, unfound: 2 }],
        answered: ["n1"],
        givenUp: [{ id: "n9", at: LET_GO, why: "unfound" }],
      },
    }
    expect(parseVoiceHome(JSON.stringify(earlier))).toEqual(state)
    for (const aside of [
      [],
      { owed: [{ id: "n1" }], answered: [] },
      { owed: [], answered: [1] },
      { owed: [] },
    ]) {
      const raw = JSON.stringify({ ...state, aside })
      expect([raw, parseVoiceHome(raw)]).toEqual([raw, null])
    }
  })
})

describe("how a run ends after a copy pass (LA14)", () => {
  const ENDS: ReadonlyArray<CopyEnd | "fault"> = [
    "copied",
    "roomless",
    "unkept",
    "fault",
  ]
  const EXCHANGED: ReadonlyArray<HomeExchanged> = [
    { kind: "synced" },
    { kind: "forgotten" },
    { kind: "failed", why: "a voice note: home answered 500" },
  ]
  const passOf = (ends: ReadonlyArray<CopyEnd | "fault">): CopyPass =>
    ends.reduce(passWith, NO_PASS)

  it("fails a run that sent everything only for a note it could still copy, never for one with no room, which went straight (VO3), nor one gone", () => {
    for (const a of ENDS) {
      for (const b of ENDS) {
        for (const gone of [new Set<string>(), new Set(["g1"])]) {
          const pass = { ...passOf([a, b]), gone }
          const ends = [a, b]
          const expected: HomeExchanged = ends.some(
            (end) => end === "unkept" || end === "fault"
          )
            ? { kind: "failed", why: "fault" }
            : { kind: "synced" }
          expect(runEnd(pass, { kind: "synced" })).toEqual(expected)
          // What home said wins over what the phone could not copy.
          for (const exchanged of EXCHANGED.slice(1)) {
            expect(runEnd(pass, exchanged)).toBe(exchanged)
          }
        }
      }
    }
  })
})

describe("what home holds, by the pairing that said so (HP1, #2437)", () => {
  it("VO5: home listing a note takes its copy out of what waits, never as held, and another pairing's home's word changes nothing", () => {
    const waiting = copied(PAIRED, NOTE)
    const listed = (pairing: string): VoiceHomeState =>
      stepVoiceHome(waiting, { kind: "listed", id: NOTE.id, pairing })
    expect(listed(ANOTHER)).toBe(waiting)
    expect(listed(PAIRING)).toEqual({ ...waiting, waiting: [] })
  })

  const step = (
    state: VoiceHomeState,
    ...events: ReadonlyArray<Parameters<typeof stepVoiceHome>[1]>
  ): VoiceHomeState => events.reduce(stepVoiceHome, state)
  const heldBy = (pairing: string, id: string, at = HEARD) =>
    ({ kind: "held", id, at, pairing }) as const
  /** n1 held by the first home, n2 waiting, n3 refused. */
  const first = step(
    copied(copied(copied(PAIRED, NOTE), OTHER), { ...NOTE, id: "n3" }),
    heldBy(PAIRING, "n1"),
    { kind: "refused", pairing: PAIRING, id: "n3", why: "x", because: "fields" }
  )

  it("reads nothing as held under another pairing or none, keeping the first home's word, and reads it again once that pairing is back", () => {
    for (const pairing of [ANOTHER, null]) {
      const moved = step(first, { kind: "paired", pairing })
      expect(moved).toMatchObject({
        pairing,
        held: [],
        heldAt: {},
        others: { [PAIRING]: { held: ["n1"], heldAt: { n1: HEARD } } },
        waiting: [OTHER],
        // Offered to the other home; while paired with none, as it was.
        refused: [
          pairing === null
            ? { id: "n3", why: "x", to: PAIRING }
            : { id: "n3", why: "x", to: ANOTHER, retrying: true },
        ],
      })
      expect(keptIn(moved)("n1")).toEqual({ place: "phone" })
      expect(settled(moved, "n1")).toBe(false)
      const back = step(moved, { kind: "paired", pairing: PAIRING })
      expect(back).toEqual(
        pairing === null
          ? first
          : {
              ...first,
              refused: [{ ...first.refused[0], retrying: true }],
            }
      )
    }
    expect(step(first, { kind: "paired", pairing: PAIRING })).toBe(first)
    expect(step(INITIAL_VOICE_HOME, { kind: "paired", pairing: null })).toBe(
      INITIAL_VOICE_HOME
    )
  })

  it.each([
    ["other-recording", true],
    ["fields", true],
    [undefined, true],
    ["gone", false],
    ["too-long", false],
  ] as const)(
    "offers a note refused as %s to another home, once: %s (#2955)",
    (because, goes) => {
      const refusal = {
        id: "n1",
        why: "x",
        ...(because === undefined ? {} : { because, to: PAIRING }),
      }
      const was: VoiceHomeState = { ...PAIRED, refused: [refusal] }
      const none = step(was, { kind: "paired", pairing: null })
      expect(none.refused).toBe(was.refused)
      for (const from of [was, none]) {
        const moved = step(from, { kind: "paired", pairing: ANOTHER })
        expect(settled(moved, "n1")).toBe(!goes)
        // Heard again, or set back with no store to offer it: not once more.
        const back = step(moved, { kind: "unretried", id: "n1" })
        expect(settled(back, "n1")).toBe(true)
        expect(step(back, { kind: "paired", pairing: ANOTHER })).toBe(back)
      }
    }
  )

  it("a note this home held before another refused it is home's again, and a new home's refusal is told though the last one's was put away (#2955)", () => {
    const refusedByB = step(
      copied(step(first, { kind: "paired", pairing: ANOTHER }), NOTE),
      {
        kind: "refused",
        id: "n1",
        why: "x",
        because: "other-recording",
        pairing: ANOTHER,
      },
      { kind: "told", ids: ["n1", "n9"] }
    )
    const back = step(refusedByB, { kind: "paired", pairing: PAIRING })
    expect(back.held).toEqual(["n1"])
    expect(back.refused.map(({ id }) => id)).toEqual(["n3"])
    const third = step(refusedByB, { kind: "paired", pairing: "pairing-3" })
    expect(third.told).toEqual(["n9"])
    expect(third.refused.map(({ id }) => id)).toEqual(["n3", "n1"])
  })

  it("a refusal heard late, from the home paired with before, leaves the note to go to this one; this phone's own stands (#2955)", () => {
    const moved = step(copied(PAIRED, NOTE), {
      kind: "paired",
      pairing: ANOTHER,
    })
    const late = (
      because: "fields" | "other-recording" | "gone"
    ): VoiceHomeState =>
      step(moved, {
        kind: "refused",
        id: "n1",
        why: "x",
        because,
        pairing: PAIRING,
      })
    expect(late("fields")).toBe(moved)
    expect(late("other-recording")).toBe(moved)
    expect(late("gone").refused).toHaveLength(1)
  })

  it("copies a note again for another home, which holds it on its own word, and keeps both homes' word", () => {
    const moved = step(first, { kind: "paired", pairing: ANOTHER })
    const going = copied(moved, NOTE)
    expect(keptIn(going)("n1")).toEqual({ place: "going" })
    const later = "2026-11-13T08:00:00.000Z"
    const held = step(going, heldBy(ANOTHER, "n1", later))
    expect(keptIn(held)("n1")).toEqual({ place: "home", since: later })
    const back = step(held, { kind: "paired", pairing: PAIRING })
    expect(back.held).toEqual(["n1"])
    expect(back.heldAt).toEqual({ n1: HEARD })
    expect(back.others).toEqual({
      [ANOTHER]: { held: ["n1"], heldAt: { n1: later } },
    })
  })

  it("counts no word heard after the pairing changed under its run: the copy waits for this home", () => {
    const moved = step(first, { kind: "paired", pairing: ANOTHER })
    expect(step(moved, heldBy(PAIRING, "n2"))).toBe(moved)
    expect(keptIn(moved)("n2")).toEqual({ place: "going" })
    expect(step(moved, heldBy(ANOTHER, "n2")).held).toEqual(["n2"])
    // Unpaired, no run's word counts.
    const unpaired = step(first, { kind: "paired", pairing: null })
    expect(step(unpaired, heldBy(PAIRING, "n2"))).toBe(unpaired)
  })

  it("owes a mark only to a home that holds its note, and forgets none another home holds", () => {
    const owed = step(first, { kind: "aside", id: "n1", at: HEARD })
    expect(marksDue(owed)).toEqual([{ id: "n1", at: HEARD }])
    const moved = step(owed, { kind: "paired", pairing: ANOTHER })
    expect(marksDue(moved)).toEqual([])
    // Its audio has left this phone, so this home is asked: it may hold it.
    expect(marksDue(moved, new Set(["n1"]))).toEqual([{ id: "n1", at: HEARD }])
    expect(step(moved, { kind: "gone", ids: ["n1"] })).toBe(moved)
    expect(marksDue(step(moved, { kind: "paired", pairing: PAIRING }))).toEqual(
      [{ id: "n1", at: HEARD }]
    )
  })

  it("takes an earlier build's record as the word of the first pairing it is seen under (C288)", () => {
    const before = JSON.stringify({
      waiting: [],
      held: ["n1"],
      heldAt: { n1: HEARD },
      refused: [],
      roomless: [],
    })
    const read = parseVoiceHome(before)
    expect(read).toMatchObject({ pairing: null, held: ["n1"], others: {} })
    if (read === null) throw new Error("unread")
    const claimed = step(read, { kind: "paired", pairing: PAIRING })
    expect(claimed).toMatchObject({ pairing: PAIRING, held: ["n1"] })
    expect(step(claimed, { kind: "paired", pairing: ANOTHER })).toMatchObject({
      held: [],
      others: { [PAIRING]: { held: ["n1"] } },
    })
  })

  it("keeps an earlier build's record seen first unpaired as no pairing's word, read as held by none (C288)", () => {
    const read = parseVoiceHome(
      JSON.stringify({ waiting: [], held: ["n1"], refused: [], roomless: [] })
    )
    if (read === null) throw new Error("unread")
    const unpaired = step(read, { kind: "paired", pairing: null })
    expect(unpaired).toMatchObject({
      pairing: null,
      held: [],
      others: { [UNKNOWN_PAIRING]: { held: ["n1"] } },
    })
    expect(step(unpaired, { kind: "paired", pairing: null })).toBe(unpaired)
    expect(step(unpaired, { kind: "paired", pairing: ANOTHER })).toMatchObject({
      pairing: ANOTHER,
      held: [],
    })
  })

  it("lists a note once when a pairing back again hears it held again, its first time kept", () => {
    const moved = copied(
      step(first, { kind: "paired", pairing: ANOTHER }),
      NOTE
    )
    const back = step(moved, { kind: "paired", pairing: PAIRING })
    const again = step(back, heldBy(PAIRING, "n1", "2026-12-01T00:00:00.000Z"))
    expect(again.held).toEqual(["n1"])
    expect(again.heldAt).toEqual({ n1: HEARD })
    expect(again.waiting).toEqual([OTHER])
  })

  it("reads back each pairing's word, and nothing else", () => {
    const moved = step(first, { kind: "paired", pairing: ANOTHER })
    expect(parseVoiceHome(JSON.stringify(moved))).toEqual(moved)
    for (const raw of [
      JSON.stringify({ ...moved, pairing: 7 }),
      JSON.stringify({ ...moved, others: [] }),
      JSON.stringify({ ...moved, others: { [PAIRING]: { held: [1] } } }),
      JSON.stringify({
        ...moved,
        others: { [PAIRING]: { held: [], heldAt: { n1: 1 } } },
      }),
    ]) {
      expect([raw, parseVoiceHome(raw)]).toEqual([raw, null])
    }
  })
})

describe("VO4: a refusal, once home is another version", () => {
  const refusedBy = (
    because: RefusalKind | undefined,
    by: string | undefined
  ): VoiceHomeState => ({
    ...PAIRED,
    refused: [
      {
        id: NOTE.id,
        why: "x",
        ...(because === undefined ? {} : { because }),
        ...(by === undefined ? {} : { by }),
      },
    ],
  })
  const hears = (state: VoiceHomeState, version: string): boolean =>
    stepVoiceHome(state, { kind: "home-is", version }).refused[0]?.retrying ===
    true

  it("goes again only for its fields or no kind kept, and only under another version than refused it", () => {
    for (const because of [...REFUSAL_KINDS, undefined])
      for (const by of ["43", "44", undefined])
        expect([because, by, hears(refusedBy(because, by), "44")].join()).toBe(
          [
            because,
            by,
            (because === "fields" || because === undefined) && by !== "44",
          ].join()
        )
  })

  it("leaves one whose recording is gone, though an earlier build kept no kind", () => {
    const gone = {
      ...PAIRED,
      refused: [{ id: NOTE.id, why: "its recording is gone from this phone" }],
    }
    expect(hears(gone, "44")).toBe(false)
  })

  it("changes nothing when the same version says so again", () => {
    const heard = stepVoiceHome(refusedBy("fields", "44"), {
      kind: "home-is",
      version: "44",
    })
    expect(stepVoiceHome(heard, { kind: "home-is", version: "44" })).toBe(heard)
  })

  it("reads back the version and who was told, and a record from before either", () => {
    const told = stepVoiceHome(
      { ...refusedBy("fields", "43"), home: "43" },
      { kind: "told", ids: [NOTE.id] }
    )
    expect(parseVoiceHome(JSON.stringify(told))).toEqual(told)
    const { home: _home, told: _told, ...before } = told
    expect(parseVoiceHome(JSON.stringify(before))).toMatchObject({
      home: null,
      told: [],
    })
    // Home holding it at last leaves nothing to remember.
    expect(
      stepVoiceHome(
        stepVoiceHome(stepVoiceHome(told, { kind: "home-is", version: "44" }), {
          kind: "roomless",
          id: NOTE.id,
        }),
        { kind: "held", id: NOTE.id, at: HEARD, pairing: PAIRING }
      ).told
    ).toEqual([])
  })
})

describe("a refusal tried again (GWB23)", () => {
  /** `NOTE` copied, then refused `because`. */
  const refusedAs = (because: RefusalKind): VoiceHomeState =>
    stepVoiceHome(stepVoiceHome(PAIRED, { kind: "copied", note: NOTE }), {
      kind: "refused",
      pairing: PAIRING,
      id: NOTE.id,
      why: "x",
      because,
    })

  it("keeps the note as it waited, and marks it to go again only once, and never one longer than home keeps", () => {
    for (const because of REFUSAL_KINDS) {
      const refused = refusedAs(because)
      expect(refused.refused).toEqual([
        { id: NOTE.id, why: "x", because, note: NOTE, to: PAIRING },
      ])
      expect(settled(refused, NOTE.id)).toBe(true)
      expect(retryable(refused.refused[0] ?? { id: "", why: "" })).toBe(
        because !== "too-long"
      )
      const retried = stepVoiceHome(refused, { kind: "retried", id: NOTE.id })
      if (because === "too-long") {
        expect(retried).toBe(refused)
        continue
      }
      // Still refused, its copy named, and no longer settled.
      expect(retried.refused).toMatchObject([{ id: NOTE.id, retrying: true }])
      expect(retried.waiting).toEqual([])
      expect(settled(retried, NOTE.id)).toBe(false)
      expect(stepVoiceHome(retried, { kind: "retried", id: NOTE.id })).toBe(
        retried
      )
      // Its store offers it again: it waits as offered now.
      const offered = { ...NOTE, fields: { scenario: "in.sack" } }
      const copied = stepVoiceHome(retried, { kind: "copied", note: offered })
      expect(copied.refused).toEqual([])
      expect(copied.waiting).toEqual([offered])
      // Other audio under its id: refused again, as before the ask.
      expect(
        stepVoiceHome(retried, { kind: "unretried", id: NOTE.id }).refused
      ).toEqual(refused.refused)
    }
  })

  it("reads a refusal an earlier build kept, and tries it again, its copy still named", () => {
    const earlier = parseVoiceHome(
      JSON.stringify({
        ...INITIAL_VOICE_HOME,
        refused: [{ id: "n1", why: "x" }],
      })
    )
    if (earlier === null) throw new Error("unread")
    expect(earlier.refused).toEqual([{ id: "n1", why: "x" }])
    const retried = stepVoiceHome(earlier, { kind: "retried", id: "n1" })
    expect(retried.refused).toEqual([{ id: "n1", why: "x", retrying: true }])
    expect(settled(retried, "n1")).toBe(false)
    // As kept, and read back.
    expect(parseVoiceHome(JSON.stringify(retried))?.refused).toEqual(
      retried.refused
    )
  })

  it("keeps a refusal whose note a newer build wrote, and reads the rest of the record", () => {
    expect(
      parseVoiceHome(
        JSON.stringify({
          ...INITIAL_VOICE_HOME,
          refused: [
            {
              id: "n1",
              why: "x",
              because: "fields",
              note: { ...NOTE, of: "newer" },
            },
          ],
        })
      )?.refused
    ).toEqual([{ id: "n1", why: "x", because: "fields" }])
  })

  it("keeps a refusal whose kind a newer build wrote, and reads the rest of the record", () => {
    expect(
      parseVoiceHome(
        JSON.stringify({
          ...INITIAL_VOICE_HOME,
          refused: [{ id: "n1", why: "x", because: "newer" }],
        })
      )?.refused
    ).toEqual([{ id: "n1", why: "x" }])
  })
})

describe("HLS1: a note home has no sound for is not held", () => {
  type Event = Parameters<typeof stepVoiceHome>[1]
  const step = stepVoiceHome
  const heldBy = (pairing: string, id: string, at = HEARD): Event => ({
    kind: "held",
    id,
    at,
    pairing,
  })
  const held = step(copied(PAIRED, NOTE), heldBy(PAIRING, "n1"))
  const sound = (has: boolean, pairing = PAIRING, id = "n1"): Event => ({
    kind: has ? "sound" : "no-sound",
    id,
    pairing,
  })
  const lost = step(held, sound(false))

  it("reads it as on this phone, to be sent again, until home gives the sound", () => {
    expect(keptIn(held)("n1").place).toBe("home")
    expect(lost).toMatchObject({ held: [], heldAt: {} })
    expect(keptIn(lost)("n1")).toEqual({ place: "phone" })
    expect(settled(lost, "n1")).toBe(false)
    expect(marksDue(lost)).toEqual([])
    // Said again, nothing moves; given, it is held since when it first was.
    expect(step(lost, sound(false))).toBe(lost)
    expect(step(lost, sound(true))).toEqual(held)
    expect(step(held, sound(true))).toBe(held)
  })

  it("holds it anew once home takes it again, and not while it waits", () => {
    const going = copied(lost, NOTE)
    expect(keptIn(going)("n1")).toEqual({ place: "going" })
    const later = "2026-12-24T08:00:00.000Z"
    const again = step(going, heldBy(PAIRING, "n1", later))
    expect(keptIn(again)("n1")).toEqual({ place: "home", since: later })
    expect(again.lost).toBeUndefined()
  })

  it("stays refused when home refused it sent again, whatever sound home gives", () => {
    const refused = step(copied(lost, NOTE), {
      kind: "refused",
      pairing: PAIRING,
      id: "n1",
      why: "x",
      because: "other-recording",
    })
    expect(keptIn(refused)("n1")).toEqual({ place: "refused" })
    expect(step(refused, sound(true))).toBe(refused)
  })

  it("owes its set-aside mark again once home takes it anew, and not when home only gives the sound", () => {
    const aside: Event = { kind: "aside", id: "n1", at: HEARD }
    const marked = step(step(held, aside), { kind: "marked", id: "n1" })
    expect(step(marked, aside)).toBe(marked)
    const gone = step(marked, sound(false))
    expect(step(step(gone, sound(true)), aside).aside.owed).toEqual([])
    const anew = step(copied(gone, NOTE), heldBy(PAIRING, "n1"))
    expect(marksDue(step(anew, aside)).map(({ id }) => id)).toEqual(["n1"])
    // Deleted for good on home, there is none to mark.
    const receipt: Event = {
      kind: "held",
      id: "n1",
      at: HEARD,
      pairing: PAIRING,
      deleted: true,
    }
    const deleted = step(copied(gone, NOTE), receipt)
    expect(keptIn(deleted)("n1").place).toBe("home")
    expect(marksDue(step(deleted, aside))).toEqual([])
  })

  it("keeps the mark owed for one whose row has left, which home may give after all", () => {
    const owed = step(
      step(held, { kind: "aside", id: "n1", at: HEARD }),
      sound(false)
    )
    const left = step(owed, { kind: "gone", ids: ["n1"] })
    expect(marksDue(step(left, sound(true))).map(({ id }) => id)).toEqual([
      "n1",
    ])
  })

  it("counts only the home paired with now, and keeps each home's word across a change of pairing", () => {
    expect(step(held, sound(false, ANOTHER))).toBe(held)
    expect(step(held, sound(false, PAIRING, "never held"))).toBe(held)
    for (const pairing of [ANOTHER, null]) {
      const moved = step(lost, { kind: "paired", pairing })
      expect(moved.lost).toBeUndefined()
      expect(step(moved, { kind: "paired", pairing: PAIRING })).toEqual(lost)
    }
  })

  it("reads back as kept, and leaves out what it can't read", () => {
    expect(parseVoiceHome(JSON.stringify(lost))).toEqual(lost)
    const moved = step(lost, { kind: "paired", pairing: ANOTHER })
    expect(parseVoiceHome(JSON.stringify(moved))).toEqual(moved)
    expect(
      parseVoiceHome(JSON.stringify({ ...held, lost: { n1: null, n9: 4 } }))
    ).toEqual(held)
  })
})
