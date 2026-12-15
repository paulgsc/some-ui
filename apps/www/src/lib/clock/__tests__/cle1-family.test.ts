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

/**
 * CLE1 along chains (#3936): up to three successive edits of one entry, each
 * saved going or ended, the last saved from the current version or from an
 * editor still open on an older one. What holds: (a) for the first edit, the
 * going ones included; one version per entry after every save; a stale save
 * reads as the same save made fresh, whenever both come out going or both
 * ended; and a chain of ended edits reads as one edit of the live entry with
 * the last answer. Property (a) against the version just before is not one of
 * them: moving a start later lets what came before run to it (C2264).
 */
describe("CLE1 along every chain of three edits", () => {
  const CPOS = 4
  const CR = 3
  const CNOW = t(CPOS + 1) + 3
  const CMIN: ReadonlyArray<Minute> = (() => {
    const out: Array<Minute> = []
    for (let m = BASE - 15; m < CNOW; m += 5) out.push(m)
    return out
  })()
  type Ed = { readonly f: number; readonly u: number; readonly going: boolean }
  const eds: ReadonlyArray<Ed> = (() => {
    const out: Array<Ed> = []
    for (let f = 0; f < CPOS; f++) {
      for (let u = f + 1; u <= CPOS; u++) out.push({ f, u, going: false })
      out.push({ f, u: 0, going: true })
    }
    return out
  })()
  const sig = (c: CheckIn | null): string =>
    c === null
      ? "-"
      : `${c.kind}@${String(c.from - BASE)}${c.until === undefined ? "" : `-${String(c.until - BASE)}`}`
  const label = (e: Ed): string =>
    e.going ? `go${String(e.f)}` : `[${String(e.f)},${String(e.u)})`
  const W = (rs: ReadonlyArray<ClockRecord>): World =>
    world(CNOW, fold(rs).happened)
  const rests = (w: World): ReadonlyArray<CheckIn> =>
    w.happened.checkIns.filter((c) => c.kind === "rest")
  const apply = (
    rs: ReadonlyArray<ClockRecord>,
    editing: CheckIn,
    e: Ed
  ): ReadonlyArray<ClockRecord> => {
    const a: Answer = {
      since: t(e.f),
      until: e.going ? CNOW : t(e.u),
      kind: "rest",
      note: "",
      via: "tap",
      ...(e.going ? { going: true } : {}),
    }
    const outcome = outcomeOf(a, null, W(rs), null, editing)
    return [...rs, ...recordsOf(outcome, a, rs, { ...stamp(), now: CNOW })]
  }
  const diff = (a: World, b: World): ReadonlyArray<string> =>
    CMIN.flatMap((m) => {
      const x = sig(runner(observed(m, a)))
      const y = sig(runner(observed(m, b)))
      return x === y ? [] : [`at ${String(m - BASE)}: ${x} vs ${y}`]
    })
  const firstEdit = (
    w1: World,
    w2: World,
    root: CheckIn,
    F: Minute
  ): ReadonlyArray<string> => {
    const fix = rests(w2).at(0) ?? null
    const U = fix?.until ?? CNOW
    const beforeRoot = (c: CheckIn): boolean =>
      c.from < root.from || (c.from === root.from && c.seq < root.seq)
    return CMIN.flatMap((m) => {
      const now = runner(observed(m, w2))
      if (m >= F && m < U)
        return same(now, fix) ? [] : [`(b) at ${String(m - BASE)}: ${sig(now)}`]
      const was = runner(observed(m, w1))
      if (now === null || same(now, was)) return []
      if (same(now, fix))
        return fix?.until === undefined
          ? []
          : [`(a) correction shows at ${String(m - BASE)}`]
      const standsIn =
        beforeRoot(now) && F > root.from && m >= root.from && m < F
      return standsIn && same(was, root)
        ? []
        : [`(a) at ${String(m - BASE)}: ${sig(now)} runs, was ${sig(was)}`]
    })
  }

  it("holds for one version, stale saves and ended chains", () => {
    const failures: Array<string> = []
    let cases = 0
    for (let c = 0; c < CPOS; c++)
      for (const order of orderings<Who>(["R", "C"])) {
        const base: Array<ClockRecord> = []
        for (const who of order)
          base.push(
            checkInRecord(
              {
                kind: KIND[who],
                since: who === "R" ? t(CR) : t(c),
                note: "",
                via: "tap",
              },
              base,
              { ...stamp(), now: CNOW }
            )
          )
        const w0 = W(base)
        const R = rests(w0).at(0)
        if (R === undefined) throw new Error("no root")
        const at0 = `c=${String(c)} said ${order.join("")}`
        for (const e1 of eds) {
          const k1 = apply(base, R, e1)
          const w1 = W(k1)
          const C1 = rests(w1).at(0)
          if (C1 === undefined) continue
          const bad1 = firstEdit(w0, w1, R, t(e1.f))
          if (bad1.length > 0)
            failures.push(
              `${at0} e1=${label(e1)}: ${bad1.slice(0, 2).join("; ")}`
            )
          for (const e2 of eds) {
            const k2 = apply(k1, C1, e2)
            const C2 = rests(W(k2)).at(0)
            if (C2 === undefined) continue
            const ended = C1.until !== undefined && C2.until !== undefined
            for (const e3 of eds) {
              cases++
              const at3 = `${at0} e1=${label(e1)} e2=${label(e2)} e3=${label(e3)}`
              const direct = W(apply(base, R, e3))
              const directGoing = rests(direct).at(0)?.until === undefined
              let fresh: World | null = null
              let freshGoing = false
              for (const [who, editing] of [
                ["fresh", C2],
                ["stale on the middle", C1],
                ["stale on the first", R],
              ] as const) {
                const w3 = W(apply(k2, editing, e3))
                const kept = rests(w3)
                const only = kept.at(0)
                if (kept.length !== 1 || only === undefined) {
                  failures.push(
                    `${at3} ${who}: ${String(kept.length)} versions`
                  )
                  continue
                }
                const going = only.until === undefined
                if (fresh === null) {
                  fresh = w3
                  freshGoing = going
                } else if (going === freshGoing) {
                  const d = diff(w3, fresh)
                  if (d.length > 0)
                    failures.push(
                      `${at3} ${who} vs fresh: ${d.slice(0, 2).join("; ")}`
                    )
                }
                if (ended && going === directGoing) {
                  const d = diff(w3, direct)
                  if (d.length > 0)
                    failures.push(
                      `${at3} ${who} vs one edit: ${d.slice(0, 2).join("; ")}`
                    )
                }
              }
            }
          }
        }
      }
    expect(cases).toBeGreaterThan(20_000)
    expect(failures.slice(0, 20)).toEqual([])
  }, 600_000)
})
