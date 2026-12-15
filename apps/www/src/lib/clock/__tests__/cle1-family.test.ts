import { describe, expect, it } from "vitest"

import type { Answer } from "@/lib/clock/correct"
import { outcomeOf, recordsOf } from "@/lib/clock/correct"
import type { Stamp } from "@/lib/clock/day"
import { checkInRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import type { Observed, World } from "@/lib/clock/observed"
import { observed } from "@/lib/clock/observed"
import type { ClockRecord } from "@/lib/clock/record"
import type { CheckIn, Kind, Minute } from "@/lib/clock/types"

import { at, orderings, world } from "./world"

/**
 * CLE1 over its family (#3936), the promise's proof: every relative order of the root's first start r, a
 * report's start and its order beside the root's, the corrected span [F, U),
 * and an optional third open report. (a) nothing runs after the edit at a
 * minute it didn't run at before, but a report said going before the root
 * standing in for the root up to F; (b) the correction reads as said over
 * [F, U).
 */
const SAT = 5
const STEP = 10
const BASE = at(SAT, 12)
const POS = 9 // positions 0..8; r at 4, so up to four distinct points on each side
const R_POS = 4
const t = (p: number): Minute => BASE + p * STEP
const NOW = t(40)
const MINUTES: ReadonlyArray<Minute> = (() => {
  const out: Array<Minute> = []
  for (let m = BASE - 15; m < NOW; m += 5) out.push(m)
  return out
})()

let n = 0
const stamp = (): Stamp => ({
  id: `z${String(++n)}`,
  at: new Date(Date.UTC(2026, 11, 12, 0, 0, 0, n)).toISOString(),
  now: NOW,
})

type Who = "R" | "C" | "D"
const KIND: Record<Who, Exclude<Kind, "practice">> = {
  R: "rest",
  C: "other",
  D: "appointment",
}

const runner = (o: Observed | null): CheckIn | null =>
  o?.src === "said" ? o.checkIn : null
const same = (a: CheckIn | null, b: CheckIn | null): boolean =>
  a !== null && b !== null && a.recordedAt === b.recordedAt && a.seq === b.seq
const describeRun = (c: CheckIn | null): string =>
  c === null ? "-" : `${c.kind}@${String(c.from - BASE)}#${String(c.seq)}`

function check(
  starts: Partial<Record<Who, Minute>>,
  order: ReadonlyArray<Who>,
  F: Minute,
  U: Minute
): ReadonlyArray<string> {
  const records: Array<ClockRecord> = []
  for (const who of order) {
    const since = starts[who]
    if (since === undefined) continue
    records.push(
      checkInRecord(
        { kind: KIND[who], since, note: "", via: "tap" },
        records,
        stamp()
      )
    )
  }
  const w1: World = world(NOW, fold(records).happened)
  const root = w1.happened.checkIns.find((c) => c.kind === "rest") ?? null
  if (root === null) throw new Error("no root")
  const a: Answer = { since: F, until: U, kind: "rest", note: "", via: "tap" }
  const outcome = outcomeOf(a, null, w1, null, root)
  const after = [...records, ...recordsOf(outcome, a, records, stamp())]
  const w2: World = world(NOW, fold(after).happened)
  const fix = w2.happened.checkIns.find((c) => c.until !== undefined) ?? null
  if (fix === null) throw new Error("no correction")
  const r = root.from
  const beforeRoot = (c: CheckIn): boolean =>
    c.from < r || (c.from === r && c.seq < root.seq)
  const bad: Array<string> = []
  for (const m of MINUTES) {
    const was = runner(observed(m, w1))
    const now = runner(observed(m, w2))
    if (m >= F && m < U) {
      if (!same(now, fix))
        bad.push(`(b) at ${String(m - BASE)}: ${describeRun(now)}`)
      continue
    }
    if (now === null) continue
    if (same(now, fix)) {
      bad.push(`(a) correction shows at ${String(m - BASE)} outside [F,U)`)
      continue
    }
    if (same(now, was)) continue
    // A report going before the root may stand in for it up to F.
    const standsIn =
      beforeRoot(now) && F > r && m >= r && m < F && same(was, root)
    if (!standsIn)
      bad.push(
        `(a) at ${String(m - BASE)}: ${describeRun(now)} runs, was ${describeRun(was)}`
      )
  }
  return bad
}

describe("CLE1 over its family", () => {
  it("holds over every order of r, c, seq, [F, U) and a third report", () => {
    const failures: Array<string> = []
    let cases = 0
    const r = t(R_POS)
    for (let f = 0; f < POS; f++)
      for (let u = f + 1; u <= POS; u++)
        for (let c = 0; c < POS; c++)
          for (let d = -1; d < POS; d++) {
            const starts: Partial<Record<Who, Minute>> = {
              R: r,
              C: t(c),
              ...(d < 0 ? {} : { D: t(d) }),
            }
            const whos: Array<Who> = d < 0 ? ["R", "C"] : ["R", "C", "D"]
            for (const order of orderings(whos)) {
              cases++
              const bad = check(starts, order, t(f), t(u))
              if (bad.length > 0)
                failures.push(
                  `r=${String(R_POS)} c=${String(c)} d=${String(d)} F=${String(f)} U=${String(u)} said ${order.join("")}: ${bad.slice(0, 3).join("; ")}`
                )
            }
          }
    expect(cases).toBeGreaterThan(20_000)
    expect(failures.slice(0, 20)).toEqual([])
  }, 300_000)
})

describe("CLE1 along a chain of corrections", () => {
  const live = (
    kind: Exclude<Kind, "practice">,
    since: Minute,
    records: ReadonlyArray<ClockRecord>,
    now: Minute
  ): ClockRecord =>
    checkInRecord({ kind, since, note: "", via: "tap" }, records, {
      ...stamp(),
      now,
    })
  const edit = (
    records: ReadonlyArray<ClockRecord>,
    now: Minute,
    a: Answer
  ): ReadonlyArray<ClockRecord> => {
    const w = world(now, fold(records).happened)
    const said = w.happened.checkIns.find((c) => c.kind === "rest") ?? null
    const outcome = outcomeOf(a, null, w, null, said)
    return [...records, ...recordsOf(outcome, a, records, { ...stamp(), now })]
  }
  it("a going edit moved earlier, then ended, does not revive what it ended", () => {
    const other = live("other", at(SAT, 18), [], at(SAT, 18))
    const rest = live("rest", at(SAT, 19), [other], at(SAT, 19))
    const now1 = at(SAT, 19, 10)
    const k1 = edit([other, rest], now1, {
      since: at(SAT, 18, 30),
      until: now1,
      kind: "rest",
      note: "",
      via: "tap",
      going: true,
    })
    const w1 = world(at(SAT, 20), fold(k1).happened)
    expect(runner(observed(at(SAT, 18, 45), w1))?.kind).toBe("rest")
    const k2 = edit(k1, at(SAT, 20), {
      since: at(SAT, 17, 30),
      until: at(SAT, 17, 45),
      kind: "rest",
      note: "",
      via: "tap",
    })
    const w2 = world(at(SAT, 20), fold(k2).happened)
    expect(runner(observed(at(SAT, 18, 45), w2))).toBeNull()
  })

  it("an edit saved from an editor opened on an older version still leaves one", () => {
    const rest = live("rest", at(SAT, 18), [], at(SAT, 18))
    const w = (records: ReadonlyArray<ClockRecord>): World =>
      world(at(SAT, 21), fold(records).happened)
    const said = (records: ReadonlyArray<ClockRecord>): CheckIn | null =>
      w(records).happened.checkIns.find((c) => c.kind === "rest") ?? null
    const save = (
      records: ReadonlyArray<ClockRecord>,
      editing: CheckIn | null,
      from: Minute,
      until: Minute
    ): ReadonlyArray<ClockRecord> => {
      const a: Answer = {
        since: from,
        until,
        kind: "rest",
        note: "",
        via: "tap",
      }
      const outcome = outcomeOf(a, null, w(records), null, editing)
      return [
        ...records,
        ...recordsOf(outcome, a, records, { ...stamp(), now: at(SAT, 21) }),
      ]
    }
    const stale = said([rest])
    const b = save([rest], stale, at(SAT, 18), at(SAT, 19))
    const c = save(b, said(b), at(SAT, 18), at(SAT, 20))
    const d = save(c, stale, at(SAT, 18, 30), at(SAT, 18, 45))
    const rests = w(d).happened.checkIns.filter((x) => x.kind === "rest")
    expect(rests).toHaveLength(1)
    expect(rests[0]).toMatchObject({
      from: at(SAT, 18, 30),
      until: at(SAT, 18, 45),
    })
    expect(runner(observed(at(SAT, 19, 30), w(d)))).toBeNull()
  })

  it("two editors of one going entry: the later save from the older one stays going", () => {
    const now = at(SAT, 19, 35)
    const rest = live("rest", at(SAT, 19, 25), [], at(SAT, 19, 25))
    const w = (records: ReadonlyArray<ClockRecord>): World =>
      world(now, fold(records).happened)
    const opened =
      w([rest]).happened.checkIns.find((c) => c.kind === "rest") ?? null
    const save = (
      records: ReadonlyArray<ClockRecord>,
      from: Minute
    ): ReadonlyArray<ClockRecord> => {
      const a: Answer = {
        since: from,
        until: now,
        kind: "rest",
        note: "",
        via: "tap",
        going: true,
      }
      const outcome = outcomeOf(a, null, w(records), null, opened)
      expect(outcome).toMatchObject({ k: "said", going: true })
      return [
        ...records,
        ...recordsOf(outcome, a, records, { ...stamp(), now }),
      ]
    }
    const first = save([rest], at(SAT, 19, 30))
    const second = save(first, at(SAT, 19, 20))
    const rests = w(second).happened.checkIns.filter((x) => x.kind === "rest")
    expect(rests).toHaveLength(1)
    expect(rests[0]).toMatchObject({ from: at(SAT, 19, 20) })
    expect(rests[0]?.until).toBeUndefined()
    expect(runner(observed(now - 1, w(second)))?.kind).toBe("rest")
  })

  it("a stale editor's ended save keeps the end a newer going edit gave", () => {
    const other = live("other", at(SAT, 18), [], at(SAT, 18))
    const rest = live("rest", at(SAT, 19), [other], at(SAT, 19))
    const w = (records: ReadonlyArray<ClockRecord>, now: Minute): World =>
      world(now, fold(records).happened)
    const opened =
      w([other, rest], at(SAT, 19, 10)).happened.checkIns.find(
        (c) => c.kind === "rest"
      ) ?? null
    const save = (
      records: ReadonlyArray<ClockRecord>,
      now: Minute,
      a: Answer
    ): ReadonlyArray<ClockRecord> => {
      const outcome = outcomeOf(a, null, w(records, now), null, opened)
      return [
        ...records,
        ...recordsOf(outcome, a, records, { ...stamp(), now }),
      ]
    }
    const k1 = save([other, rest], at(SAT, 19, 10), {
      since: at(SAT, 18, 30),
      until: at(SAT, 19, 10),
      kind: "rest",
      note: "",
      via: "tap",
      going: true,
    })
    expect(runner(observed(at(SAT, 18, 45), w(k1, at(SAT, 20))))?.kind).toBe(
      "rest"
    )
    const k2 = save(k1, at(SAT, 20), {
      since: at(SAT, 17, 30),
      until: at(SAT, 17, 45),
      kind: "rest",
      note: "",
      via: "tap",
    })
    expect(runner(observed(at(SAT, 18, 45), w(k2, at(SAT, 20))))).toBeNull()
  })
})
