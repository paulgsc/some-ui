import { describe, expect, it } from "vitest"

import type { Answer } from "@/lib/clock/correct"
import { outcomeOf, recordsOf } from "@/lib/clock/correct"
import type { Stamp } from "@/lib/clock/day"
import { checkInRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import type { Observed, World } from "@/lib/clock/observed"
import { checkInEnd, observed } from "@/lib/clock/observed"
import type { ClockRecord } from "@/lib/clock/record"
import type { CheckIn, Kind, Minute } from "@/lib/clock/types"

import { at, orderings, world } from "./world"

/**
 * CLE1 over its family (#3936), the promise's proof: every relative order of the root's first start r, a
 * report's start and its order beside the root's, the corrected span [F, U),
 * and an optional third open report. (a) nothing runs after the edit at a
 * minute it didn't run at before, but a report said going before the root
 * standing in for the root up to F; (b) the correction reads as said over
 * [F, U); (c) each report ends exactly where it did without the root, or
 * where the root's live start was ending it: at F if F is after its start,
 * else at that start (C2264).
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
  // (c) every report ends exactly where C2264 says: where it ended with no
  // root, or, if the root's live start was ending it, at F when F is after
  // the report's start, else at that live start.
  const noRoot: World = world(
    NOW,
    fold(
      records.filter((x) => !(x.kind === "check-in" && x.body.kind === "rest"))
    ).happened
  )
  for (const c of w2.happened.checkIns) {
    if (c.kind === "rest") continue
    const alone = noRoot.happened.checkIns.find((x) => x.kind === c.kind)
    if (alone === undefined) throw new Error("no report")
    const byRoot = beforeRoot(c) ? (F > c.from ? F : r) : Infinity
    const want = Math.min(checkInEnd(alone, noRoot), byRoot)
    const got = checkInEnd(c, w2)
    if (got !== want)
      bad.push(
        `(c) ${describeRun(c)} ends at ${String(got - BASE)}, not ${String(want - BASE)}`
      )
  }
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
 * CLE1 along chains (#3936): three successive edits of one entry, each
 * answered going or ended (a going answer on an entry already ended saves
 * ended, to now), the third saved from the current version or from a screen
 * still open on an older one. What holds: (a) and (b) for the first edit; one
 * version of the entry after every save; a stale save reads as the fresh one
 * (the same runs and starts when one comes out going and the other ended);
 * an ended third save reads as one edit, with the same answer, of the entry
 * as last said going (C2264): a rest said at its newest version saved going,
 * or, when no correction was saved going, the entry as first said;
 * and so a chain of ended edits reads as one edit of the live entry. Property
 * (a) against the version just before is not one of them: moving a start
 * later lets what came before run to it (C2264).
 */
describe("CLE1 along every chain of three edits", () => {
  const CPOS = 4
  const CR = 2 // positions 0..3, so a report and a start fall on each side of r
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
  const start = (c: CheckIn | null): string =>
    c === null ? "-" : `${c.kind}@${String(c.from - BASE)}`
  const sig = (c: CheckIn | null): string =>
    c?.until === undefined ? start(c) : `${start(c)}-${String(c.until - BASE)}`
  const label = (e: Ed): string =>
    e.going ? `go${String(e.f)}` : `[${String(e.f)},${String(e.u)})`
  const W = (rs: ReadonlyArray<ClockRecord>): World =>
    world(CNOW, fold(rs).happened)
  const rests = (w: World): ReadonlyArray<CheckIn> =>
    w.happened.checkIns.filter((c) => c.kind === "rest")
  const answer = (e: Ed): Answer => ({
    since: t(e.f),
    until: e.going ? CNOW : t(e.u),
    kind: "rest",
    note: "",
    via: "tap",
    ...(e.going ? { going: true } : {}),
  })
  const apply = (
    rs: ReadonlyArray<ClockRecord>,
    editing: CheckIn,
    e: Ed | Answer
  ): ReadonlyArray<ClockRecord> => {
    const a = "f" in e ? answer(e) : e
    const outcome = outcomeOf(a, null, W(rs), null, editing)
    return [...rs, ...recordsOf(outcome, a, rs, { ...stamp(), now: CNOW })]
  }
  const diff = (
    a: World,
    b: World,
    read: (c: CheckIn | null) => string
  ): ReadonlyArray<string> =>
    CMIN.flatMap((m) => {
      const x = read(runner(observed(m, a)))
      const y = read(runner(observed(m, b)))
      return x === y ? [] : [`at ${String(m - BASE)}: ${x} vs ${y}`]
    })
  const one = (w: World): CheckIn | string => {
    const kept = rests(w)
    const only = kept.at(0)
    return kept.length === 1 && only !== undefined
      ? only
      : `${String(kept.length)} versions`
  }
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

  it("holds for one version, stale saves and ended saves", () => {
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
        const other = base.find(
          (r) => r.kind === "check-in" && r.body.kind === "other"
        )
        if (R === undefined || other === undefined) throw new Error("no base")
        const at0 = `c=${String(c)} said ${order.join("")}`
        // An ended third save reads as one edit of the entry as last said
        // going: the live entry, or a rest said at its newest going version.
        const asSaidGoing = (live: CheckIn): ReadonlyArray<ClockRecord> => {
          if (same(live, R)) return base
          const said: Array<ClockRecord> = [other]
          said.push(
            checkInRecord(
              { kind: "rest", since: live.from, note: "", via: "tap" },
              said,
              { ...stamp(), now: CNOW }
            )
          )
          return said
        }
        for (const e1 of eds) {
          const k1 = apply(base, R, e1)
          const w1 = W(k1)
          const C1 = one(w1)
          if (typeof C1 === "string") {
            failures.push(`${at0} e1=${label(e1)}: ${C1}`)
            continue
          }
          const bad1 = firstEdit(w0, w1, R, t(e1.f))
          if (bad1.length > 0)
            failures.push(
              `${at0} e1=${label(e1)}: ${bad1.slice(0, 2).join("; ")}`
            )
          for (const e2 of eds) {
            const k2 = apply(k1, C1, e2)
            const C2 = one(W(k2))
            const at2 = `${at0} e1=${label(e1)} e2=${label(e2)}`
            if (typeof C2 === "string") {
              failures.push(`${at2}: ${C2}`)
              continue
            }
            const live =
              C2.until === undefined ? C2 : C1.until === undefined ? C1 : R
            const liveBase = asSaidGoing(live)
            const liveEntry = rests(W(liveBase)).at(0)
            if (liveEntry === undefined) throw new Error("no live entry")
            for (const e3 of eds) {
              cases++
              const at3 = `${at2} e3=${label(e3)}`
              // An ended save of a going answer saves to now.
              const { going: _, ...toNow } = answer(e3)
              const ended = W(apply(liveBase, liveEntry, toNow))
              let fresh: { readonly w: World; readonly going: boolean } | null =
                null
              for (const [who, editing] of [
                ["fresh", C2],
                ["stale on the middle", C1],
                ["stale on the first", R],
              ] as const) {
                const w3 = W(apply(k2, editing, e3))
                const kept = one(w3)
                if (typeof kept === "string") {
                  failures.push(`${at3} ${who}: ${kept}`)
                  continue
                }
                const going = kept.until === undefined
                if (fresh === null && who === "fresh") fresh = { w: w3, going }
                else if (fresh !== null) {
                  const d = diff(
                    w3,
                    fresh.w,
                    going === fresh.going ? sig : start
                  )
                  if (d.length > 0)
                    failures.push(
                      `${at3} ${who} vs fresh: ${d.slice(0, 2).join("; ")}`
                    )
                }
                if (!going) {
                  const d = diff(w3, ended, sig)
                  if (d.length > 0)
                    failures.push(
                      `${at3} ${who} vs one edit as last said going: ${d.slice(0, 2).join("; ")}`
                    )
                }
              }
            }
          }
        }
      }
    expect(cases).toBe(2 * CPOS * eds.length ** 3)
    expect(failures.slice(0, 20)).toEqual([])
  }, 600_000)

  it("an ended correction moved later lets what came before run to it (C2264)", () => {
    const records: Array<ClockRecord> = []
    records.push(
      checkInRecord(
        { kind: "other", since: t(0), note: "", via: "tap" },
        records,
        { ...stamp(), now: CNOW }
      )
    )
    records.push(
      checkInRecord(
        { kind: "rest", since: t(1), note: "", via: "tap" },
        records,
        { ...stamp(), now: CNOW }
      )
    )
    const R = rests(W(records)).at(0)
    if (R === undefined) throw new Error("no root")
    const w = W(apply(records, R, { f: 3, u: 4, going: false }))
    expect(start(runner(observed(t(1), w)))).toBe("other@0")
    expect(start(runner(observed(t(2) + 5, w)))).toBe("other@0")
    expect(start(runner(observed(t(3), w)))).toBe("rest@30")
    expect(runner(observed(t(4), w))).toBeNull()
  })
})
