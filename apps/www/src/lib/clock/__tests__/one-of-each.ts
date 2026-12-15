/** One record of each kind Clock keeps, about days 0 and 1 (CLK2). */
import { SEED } from "@/lib/clock/mode-seed"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { runsOf } from "@/lib/clock/record"

import { at, facts, said } from "./world"

const AT = "2026-12-07T09:00:00.000Z"
const kept = freeze(0, facts(), CLOCK_POLICY, at(0, 6))

export const ONE_OF_EACH: ReadonlyArray<ClockRecord> = [
  {
    id: "c1",
    kind: "check-in",
    day: 0,
    recordedAt: "2026-12-07T10:00:00.000Z",
    body: said({ from: at(0, 19), kind: "practice", practice: "topik" }),
  },
  {
    id: "s1",
    kind: "skip",
    day: 0,
    recordedAt: AT,
    body: { hour: at(0, 19), practice: "topik", why: "Too tired" },
  },
  {
    id: "w1",
    kind: "shift",
    day: 0,
    recordedAt: AT,
    body: { from: at(0, 9), until: at(0, 15), source: "corrected" },
  },
  { id: "w2", kind: "shift", day: 1, recordedAt: AT, body: { off: true } },
  {
    id: "e1",
    kind: "event",
    day: 0,
    recordedAt: AT,
    body: {
      id: "e1",
      from: at(0, 14),
      until: at(0, 15),
      kind: "appointment",
      note: "Dentist",
    },
  },
  {
    id: "d1",
    kind: "dropped",
    day: 0,
    recordedAt: AT,
    body: { from: at(0, 7), until: at(0, 7, 30), predictor: "sleep" },
  },
  {
    id: "p1",
    kind: "plan",
    day: 0,
    recordedAt: AT,
    body: {
      v: kept.v,
      madeAt: kept.madeAt,
      policy: CLOCK_POLICY.version,
      cells: runsOf(kept.cells),
    },
  },
  {
    id: "t1",
    kind: "tune",
    day: 0,
    recordedAt: AT,
    body: {
      predictor: "sleep",
      param: "sleep.workdayMinutes",
      from: 360,
      to: 420,
      policy: CLOCK_POLICY.version,
      weeks: 3,
      bias: 62,
      decision: "accepted",
    },
  },
  {
    id: "m1",
    kind: "mode",
    day: 0,
    recordedAt: AT,
    body: {
      path: "home/study/topik",
      from: at(0, 20),
      via: "dial",
      recordedAt: at(0, 20),
      seq: 0,
    },
  },
  {
    id: "m2",
    kind: "mode",
    day: 0,
    recordedAt: AT,
    body: {
      path: "home",
      from: at(0, 18),
      until: at(0, 23),
      via: "link",
      recordedAt: at(0, 23),
      seq: 1,
    },
  },
  {
    id: "st1",
    kind: "step",
    day: 0,
    recordedAt: AT,
    body: {
      path: "home/sleep/prepare/teeth",
      routine: at(0, 22),
      mark: "skipped",
      recordedAt: at(0, 22, 30),
      seq: 2,
    },
  },
  {
    id: "a1",
    kind: "answer",
    day: 0,
    recordedAt: AT,
    body: {
      of: "split",
      path: "home/wake/in-bed",
      context: "first-off",
      as: "target",
      minutes: 120,
      usual: 120,
      otherwise: 25,
      seen: 6,
      ofDays: 6,
      decision: "accepted",
      policy: 8,
      recordedAt: at(0, 14, 50),
      seq: 3,
    },
  },
  {
    id: "al1",
    kind: "alarm",
    day: 1,
    recordedAt: AT,
    body: { next: at(1, 6, 30), phone: "s21", recordedAt: at(0, 21), seq: 4 },
  },
  {
    id: "u1",
    kind: "usage",
    day: 1,
    recordedAt: AT,
    body: {
      from: at(1, 7),
      until: at(1, 7, 45),
      apps: [
        ["YouTube", 32],
        ["X", 8],
      ],
      phone: "s21",
      recordedAt: at(1, 8, 10),
      seq: 0,
    },
  },
  {
    id: "2f1c9b7e-0a4d-4f6e-9b31-7d2a6c8e5f10",
    kind: "offer",
    day: 1,
    recordedAt: AT,
    body: {
      practice: "topik",
      from: "2026-12-08T19:00:00.000Z",
      until: "2026-12-08T20:00:00.000Z",
      because: "planned-hour",
    },
  },
  { id: "md1", kind: "modes", day: 1, recordedAt: AT, body: SEED },
]
