/**
 * What Clock knows, read from its records (#3706, CLK3): every record kept,
 * none edited, so what holds now is the newest of each. A day's shift is the
 * newest shift record for it (a correction or a day off over the timesheet's);
 * an event is the newest record of its id; a day's plan is its newest
 * version. Check-ins, skips and dropped guesses are all kept, and
 * `observed` reads which of them holds at a minute. Pure.
 */
import { cellsOf } from "@/lib/clock/record"
import type { ClockRecord } from "@/lib/clock/record"
import type {
  ClockEvent,
  Day,
  Facts,
  Game,
  Happened,
  PlanVersion,
  Shift,
} from "@/lib/clock/types"

export type Known = {
  readonly facts: Facts
  readonly happened: Happened
  /** The day's newest kept plan, or null when none was made. */
  readonly planOn: (day: Day) => PlanVersion | null
}

/** Whether `a` was recorded after `b`; the later id breaks a tie, as home orders them. */
const newer = (a: ClockRecord, b: ClockRecord): boolean =>
  a.recordedAt !== b.recordedAt ? a.recordedAt > b.recordedAt : a.id > b.id

/** The newest of `records` under each key `keyOf` gives. */
function newestBy<R extends ClockRecord, K>(
  records: ReadonlyArray<R>,
  keyOf: (record: R) => K
): Map<K, R> {
  const out = new Map<K, R>()
  for (const r of records) {
    const was = out.get(keyOf(r))
    if (was === undefined || newer(r, was)) out.set(keyOf(r), r)
  }
  return out
}

type Of<K extends ClockRecord["kind"]> = Extract<ClockRecord, { kind: K }>
const ofKind =
  <K extends ClockRecord["kind"]>(kind: K) =>
  (r: ClockRecord): r is Of<K> =>
    r.kind === kind

/** What `records` hold, with `games`, the season as home last gave it (`season-home`). */
export function fold(
  records: ReadonlyArray<ClockRecord>,
  games: ReadonlyArray<Game> = []
): Known {
  const shifts = newestBy(records.filter(ofKind("shift")), (r) => r.day)
  const events = newestBy(records.filter(ofKind("event")), (r) => r.body.id)
  // A day's newest plan: the highest version, the later record on a tie.
  const plans = new Map<Day, { record: Of<"plan">; plan: PlanVersion }>()
  for (const r of records.filter(ofKind("plan"))) {
    const was = plans.get(r.day)?.record
    const cells = cellsOf(r.body.cells)
    if (
      cells !== null &&
      (was === undefined ||
        r.body.v > was.body.v ||
        (r.body.v === was.body.v && newer(r, was)))
    )
      plans.set(r.day, {
        record: r,
        plan: { day: r.day, v: r.body.v, madeAt: r.body.madeAt, cells },
      })
  }
  const shiftOn = (day: Day): Shift | null => {
    const body = shifts.get(day)?.body
    return body === undefined || "off" in body ? null : body
  }
  return {
    facts: {
      shiftOn,
      events: [...events.values()].map((r): ClockEvent => r.body),
      games,
    },
    happened: {
      recorded: [],
      checkIns: records.filter(ofKind("check-in")).map((r) => r.body),
      skips: records.filter(ofKind("skip")).map((r) => r.body),
      dropped: records
        .filter(ofKind("dropped"))
        .map(({ body: { from, until } }) => ({ from, until })),
    },
    planOn: (day) => plans.get(day)?.plan ?? null,
  }
}
