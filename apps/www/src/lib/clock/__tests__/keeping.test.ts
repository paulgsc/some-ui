/**
 * keepAnswer saves through its own fold of the records: what it saves must
 * end where the sheet's preview, folded with the sessions the app recorded,
 * said it would (CLE1, #3936).
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Answer } from "@/lib/clock/correct"
import { editSpan, outcomeOf } from "@/lib/clock/correct"
import { modeRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import type { ClockRecord } from "@/lib/clock/record"
import type { Minute, Recorded } from "@/lib/clock/types"

import { at, world } from "./world"

const MON = 0
const NOW = at(MON, 19, 45)

const store: {
  records: Array<ClockRecord>
  fromHome: Array<ClockRecord>
  recorded: Array<Recorded>
} = {
  records: [],
  fromHome: [],
  recorded: [],
}

vi.mock("@/lib/clock/records", () => ({
  clockRecords: (): ReadonlyArray<ClockRecord> => store.records,
  keepClockRecord: (r: ClockRecord): "kept" => {
    store.records.push(r)
    return "kept"
  },
}))
vi.mock("@/lib/clock/sittings-home", () => ({
  recordedPractice: (): ReadonlyArray<Recorded> => store.recorded,
}))
vi.mock("@/lib/clock/season-home", () => ({ seasonGames: (): [] => [] }))
vi.mock("@/lib/clock/home-records", () => ({
  homeRecords: (): ReadonlyArray<ClockRecord> => store.fromHome,
}))
vi.mock("@/lib/clock/stamp", () => ({
  stampNow: (): { id: string; at: string; now: Minute } => ({
    id: `kept-${String(store.records.length)}`,
    at: new Date(
      Date.UTC(2026, 11, 7, 19, 45, store.records.length)
    ).toISOString(),
    now: NOW,
  }),
}))

beforeEach(() => {
  store.fromHome = []
  store.records = [
    modeRecord("home/study/topik", { from: at(MON, 19, 25) }, [], {
      id: "dialled",
      at: new Date(Date.UTC(2026, 11, 7, 19, 25)).toISOString(),
      now: at(MON, 19, 25),
    }),
  ]
  store.recorded = [
    {
      from: at(MON, 19, 5),
      minutes: 10,
      practice: "rust-rounds",
      reached: "finished",
    },
  ]
})

describe("a saying's order (TP1)", () => {
  it("counts on from every saying this phone knows, another phone's from home included", async () => {
    const { keepDeckAnswer } = await import("@/lib/clock/keeping")
    store.fromHome = [
      modeRecord("home/study/topik", { from: at(MON, 18) }, [], {
        id: "other-phone",
        at: new Date(Date.UTC(2026, 11, 7, 18)).toISOString(),
        now: at(MON, 18),
      }),
    ].map((r) =>
      r.kind === "mode" ? { ...r, body: { ...r.body, seq: 41 } } : r
    )
    keepDeckAnswer({
      case: "unrecalled",
      from: at(MON, 19),
      until: at(MON, 19, 20),
    })
    const kept = store.records.at(-1)
    expect(kept?.kind === "check-in" ? kept.body.seq : null).toBe(42)
  })
})

describe("keepAnswer (CLE1)", () => {
  it("saves an edit moved before a session the app recorded as ended, as the preview says", async () => {
    const { keepAnswer } = await import("@/lib/clock/keeping")
    const known = fold(store.records, [], store.recorded)
    const w = world(NOW, known.happened)
    const said = known.happened.checkIns.at(0) ?? null
    if (said === null) throw new Error("nothing said")
    const answer: Answer = {
      since: at(MON, 19),
      until: editSpan(said, w).until,
      kind: "practice",
      practice: "topik",
      note: "",
      via: "tap",
      going: true,
    }
    expect(outcomeOf(answer, null, w, null, said)).toMatchObject({
      k: "said",
      going: false,
    })
    expect(keepAnswer(answer, MON, null, "span-only", said)).toBe("kept")
    const saved = store.records.at(-1)
    expect(saved?.kind === "mode" || saved?.kind === "check-in").toBe(true)
    expect(saved?.body).toMatchObject({ from: at(MON, 19), until: NOW })
  })
})
