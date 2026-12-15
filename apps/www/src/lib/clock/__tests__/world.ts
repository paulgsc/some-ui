/** A sample week: shifts 09:00–17:00 on weekdays, the weekend off, a Niners game on Sunday at 13:25. */
import { SEED } from "@/lib/clock/mode-seed"
import type { ModeTree } from "@/lib/clock/modes"
import { treeOf } from "@/lib/clock/modes"
import type { World } from "@/lib/clock/observed"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type {
  CheckIn,
  Day,
  Facts,
  Happened,
  Minute,
  Shift,
} from "@/lib/clock/types"
import { DAY, weekday } from "@/lib/clock/types"

/** Minute `hh:mm` of `day`. */
export const at = (day: Day, hh: number, mm = 0): Minute =>
  day * DAY + hh * 60 + mm

export const SUNDAY: Day = 6

export function facts(over: Partial<Facts> = {}): Facts {
  return {
    alarmOn: () => null,
    shiftOn: (day: Day): Shift | null => {
      return weekday(day) < 5
        ? { from: at(day, 9), until: at(day, 17), source: "timesheet" }
        : null
    },
    events: [],
    games: [
      {
        id: "g1",
        label: "Niners game",
        kickoff: at(SUNDAY, 13, 25),
        minutes: 210,
      },
    ],
    ...over,
  }
}

const NOTHING: Happened = {
  recorded: [],
  checkIns: [],
  skips: [],
  dropped: [],
  sensed: { car: [], home: [] },
  marks: [],
  phoneUse: [],
}

export function world(
  now: Minute,
  happened: Partial<Happened> = {},
  over: Partial<Facts> = {}
): World {
  return {
    facts: facts(over),
    happened: { ...NOTHING, ...happened },
    policy: CLOCK_POLICY,
    now,
  }
}

let seq = 0
/** A check-in, given a fresh `seq` unless one is passed. */
export function said(
  c: Omit<CheckIn, "seq" | "via" | "recordedAt"> & Partial<CheckIn>
): CheckIn {
  return { via: "tap", recordedAt: c.from, seq: ++seq, ...c }
}

/** Every ordering of `xs`. */
export function orderings<T>(xs: ReadonlyArray<T>): Array<Array<T>> {
  if (xs.length <= 1) return [[...xs]]
  return xs.flatMap((x, i) =>
    orderings([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [
      x,
      ...rest,
    ])
  )
}

/** The seed with each of Getting ready for bed's steps named hidden. */
export const hiding = (...ids: ReadonlyArray<string>): ModeTree =>
  treeOf({
    ...SEED,
    places: SEED.places.map((p) =>
      p.id === "home"
        ? {
            ...p,
            cycle: (p.cycle ?? []).map((n) =>
              n.id === "sleep"
                ? {
                    ...n,
                    cycle: (n.cycle ?? []).map((c) =>
                      c.id === "prepare"
                        ? {
                            ...c,
                            cycle: (c.cycle ?? []).map((s) =>
                              ids.includes(s.id)
                                ? { ...s, hidden: true as const }
                                : s
                            ),
                          }
                        : c
                    ),
                  }
                : n
            ),
          }
        : p
    ),
  })
