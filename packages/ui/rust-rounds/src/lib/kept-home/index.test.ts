import { LOG_SCHEMA } from "@rust-rounds/lib/formats"
import { keptGoing } from "@rust-rounds/lib/kept-home"
import { keptRounds } from "@rust-rounds/lib/play/store"
import { QUILLMOSS_WEEK } from "@rust-rounds/lib/sample-week"
import type { WeekSent } from "@rust-rounds/lib/week-play/spec"
import {
  pasteStores,
  roundAsks,
  weeksSent,
} from "@rust-rounds/lib/week-play/store"
import { keptWeeks } from "@rust-rounds/lib/weeks"
import { inMemoryStorage } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

const MID = Date.parse("2026-11-13T21:00:00.000Z")
const AFTER = Date.parse(QUILLMOSS_WEEK.due) + 60_000

const SENT: WeekSent = {
  week: "2026-w46",
  at: "2026-11-12T20:00:00.000Z",
  answers: [
    {
      ticket: "QM-312",
      take: "take-312",
      recordedAt: "2026-11-12T19:58:00.000Z",
    },
  ],
  passed: ["QM-311", "QM-313"],
}

describe("keptGoing", () => {
  it("names each week sent, paste kept and log sitting, each as home takes it", () => {
    const storage = inMemoryStorage()
    weeksSent(storage).keep((kept) => [...kept, SENT])
    pasteStores(storage).pastes.add({
      week: "2026-w46",
      at: "2026-11-11T08:00:00.000Z",
      text: "error[E0499]",
      note: null,
    })
    keptRounds(storage).append(
      { id: "sitting-1", startedAt: "2026-11-01T10:00:00.000Z" },
      { kind: "pin", ref: { round: "indexing-01", card: "a" } }
    )

    const going = keptGoing(storage, MID, false)
    expect(going.map(({ kind, path }) => [kind, path])).toEqual([
      ["rustWeeks", "/rust-weeks/2026-w46/sent"],
      [
        "rustPastes",
        "/rust-weeks/2026-w46/pastes/2026-11-11T08%3A00%3A00.000Z",
      ],
      ["roundLog", "/rust-round-log/sessions/sitting-1"],
    ])
    expect(going[0]?.wire).toEqual(SENT)
    expect(going[1]?.wire).toEqual({
      at: "2026-11-11T08:00:00.000Z",
      text: "error[E0499]",
      note: null,
    })
    expect(going[2]?.wire).toMatchObject({
      schema: LOG_SCHEMA,
      id: "sitting-1",
    })
  })

  it("holds a week sent point by point until home serves points (RR24)", () => {
    const storage = inMemoryStorage()
    const byPoint: WeekSent = {
      ...SENT,
      answers: [{ ticket: "QM-311", point: 2, take: "p", recordedAt: SENT.at }],
    }
    weeksSent(storage).keep((kept) => [...kept, byPoint])
    const weeks = (served: boolean): number =>
      keptGoing(storage, MID, served).filter(({ kind }) => kind === "rustWeeks")
        .length
    expect(weeks(false)).toBe(0)
    expect(weeks(true)).toBe(1)
  })

  it("holds a week sent with its decisions until home serves this build (RR29)", () => {
    const storage = inMemoryStorage()
    const decided: WeekSent = {
      ...SENT,
      verdicts: [
        {
          ref: "2026-w46:QM-311:1:verdict",
          decision: { kind: "recommended-by-default" },
        },
      ],
    }
    weeksSent(storage).keep((kept) => [...kept, decided])
    const going = (served: boolean): ReadonlyArray<unknown> =>
      keptGoing(storage, MID, served)
        .filter(({ kind }) => kind === "rustWeeks")
        .map(({ wire }) => wire)
    expect(going(false)).toEqual([])
    // It goes as kept, its decisions with it.
    expect(going(true)).toEqual([decided])
  })

  it("holds a week sent with the opening's takes until home serves this build (#3269)", () => {
    const storage = inMemoryStorage()
    const opened: WeekSent = {
      ...SENT,
      opening: [
        { n: 1, take: "o", recordedAt: SENT.at, version: 1, ms: 24_000 },
      ],
    }
    weeksSent(storage).keep((kept) => [...kept, opened])
    const going = (served: boolean): ReadonlyArray<unknown> =>
      keptGoing(storage, MID, served)
        .filter(({ kind }) => kind === "rustWeeks")
        .map(({ wire }) => wire)
    expect(going(false)).toEqual([])
    expect(going(true)).toEqual([opened])
  })

  it("holds a week sent with hand-offs to a chat until home serves this build (RR35)", () => {
    const storage = inMemoryStorage()
    const handedOff: WeekSent = {
      ...SENT,
      handOffs: [
        {
          ticket: "QM-311",
          purpose: "partner",
          at: SENT.at,
          cameBack: { with: "claude", at: SENT.at },
        },
      ],
    }
    weeksSent(storage).keep((kept) => [...kept, handedOff])
    const going = (served: boolean): ReadonlyArray<unknown> =>
      keptGoing(storage, MID, served)
        .filter(({ kind }) => kind === "rustWeeks")
        .map(({ wire }) => wire)
    expect(going(false)).toEqual([])
    expect(going(true)).toEqual([handedOff])
  })

  it("holds an ask of the routine until home serves this build, then sends it as kept (C2563)", () => {
    const storage = inMemoryStorage()
    const ask = {
      stamp: "rust-20261119T180002000Z",
      ask: "focus",
      due: "2026-11-20T00:00:02.000Z",
      ref: "2026-w47:FOCUS:2026-11-19T18:00:00.000Z",
    } as const
    expect(roundAsks(storage).add(ask)).toBe(true)
    // The same ask again is kept already; another under its stamp is not.
    expect(roundAsks(storage).add(ask)).toBe(true)
    expect(roundAsks(storage).add({ ...ask, ask: "try" })).toBe(false)
    const asks = (served: boolean): ReadonlyArray<unknown> =>
      keptGoing(storage, MID, served).filter(({ kind }) => kind === "prompts")
    expect(asks(false)).toEqual([])
    expect(asks(true)).toEqual([
      {
        kind: "prompts",
        id: ask.stamp,
        path: "/routine/prompts/rust-20261119T180002000Z",
        wire: ask,
      },
    ])
  })

  it("sends only a week's latest send, and nothing once the week has closed (RR22)", () => {
    const storage = inMemoryStorage()
    const again: WeekSent = {
      ...SENT,
      at: "2026-11-13T20:00:00.000Z",
      passed: ["QM-313"],
      answers: [
        ...SENT.answers,
        { ticket: "QM-311", take: "t", recordedAt: "2026-11-13T19:00:00Z" },
      ],
    }
    weeksSent(storage).keep((kept) => [...kept, SENT, again])
    const weeksAt = (at: number): Array<[string, unknown]> =>
      keptGoing(storage, at, false)
        .filter(({ kind }) => kind === "rustWeeks")
        .map(({ id, wire }) => [id, wire])
    expect(weeksAt(MID)).toEqual([["2026-w46/2026-11-13T20:00:00.000Z", again]])
    // A week this phone doesn't hold goes whatever the clock says.
    expect(weeksAt(AFTER)).toHaveLength(1)
    keptWeeks(storage).hold({
      weeks: [
        { week: QUILLMOSS_WEEK, sha256: "a".repeat(64), runs: {}, ended: [] },
      ],
      unread: [],
    })
    expect(weeksAt(MID)).toHaveLength(1)
    expect(weeksAt(AFTER)).toEqual([])
  })
})
