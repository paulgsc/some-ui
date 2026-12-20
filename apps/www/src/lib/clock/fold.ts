/**
 * What Clock knows, read from its records (#3706, CLK3): every record kept,
 * none edited, so what holds now is the newest of each. A day's shift is the
 * newest shift record for it (a correction or a day off over the timesheet's);
 * an event is the newest record of its id, unless that removes it (C1757); a day's plan is its newest
 * version; a planned hour's skip is the newest skip record of that hour and
 * practice, unless it takes the skip back (`undone`, C1756). Check-ins (a
 * task dialled is one, #3845) and dropped guesses are all kept, but for a
 * saying an edit replaced (`replaces`, CLE1), and `observed` reads which of
 * them holds at a minute. A guess's number holds the newest tune the owner accepted for it,
 * and the newest tune of each, either answer, is what Clock asks again by
 * (CLK11, `propose.ts`). Pure.
 */
import { assertNever } from "@some-ui/core-utils"

import { alarmOn, alarmReadings } from "@/lib/clock/alarm"
import { isContext } from "@/lib/clock/day-kind"
import type { TreeBody } from "@/lib/clock/mode-basket"
import type { Refusal } from "@/lib/clock/mode-schema"
import { pathsOf, treeBodyOf, unreadBy } from "@/lib/clock/mode-schema"
import { SEED, seedStepped } from "@/lib/clock/mode-seed"
import type { ModeTree } from "@/lib/clock/modes"
import { practiceOf, SEED_TREE, treeOf } from "@/lib/clock/modes"
import { cellsOf } from "@/lib/clock/record"
import type { ClockRecord } from "@/lib/clock/record"
import type { SensedStretch, Sensor } from "@/lib/clock/sensors"
import type {
  CheckIn,
  PlanAnswer,
  ClockEvent,
  Day,
  Facts,
  Game,
  Happened,
  Minute,
  PlanVersion,
  Recorded,
  SaidAt,
  Shift,
  Tune,
} from "@/lib/clock/types"

/** An answer as kept, read against this phone's tree and contexts; null when it names one this phone doesn't know. */
function answerOf(r: Of<"answer">, modes: ModeTree): PlanAnswer | null {
  const b = r.body
  const task = modes.taskOfPath(b.path)
  if (task === null) return null
  const common = {
    decision: b.decision,
    policy: b.policy,
    recordedAt: b.recordedAt,
    seq: b.seq,
  }
  switch (b.of) {
    case "split": {
      const { context } = b
      return isContext(context)
        ? {
            ...common,
            of: "split",
            task,
            context,
            as: b.as,
            minutes: b.minutes,
            usual: b.usual,
            otherwise: b.otherwise,
            seen: b.seen,
            ofDays: b.ofDays,
          }
        : null
    }
    case "remind": {
      return {
        ...common,
        of: "remind",
        task,
        missed: b.missed,
        ofRuns: b.ofRuns,
      }
    }
    default: {
      return assertNever(b)
    }
  }
}

/** A tune as kept: what was said, and the day it was said on. */
type KeptTune = Tune & { readonly day: Day }

export type Known = {
  readonly facts: Facts
  readonly happened: Happened
  /** The day's newest kept plan, or null when none was made. */
  readonly planOn: (day: Day) => PlanVersion | null
  /** Each guess's number the owner has answered a proposal for, by its policy path. */
  readonly tunes: {
    /** The newest answer of each, accepted or declined. */
    readonly newest: ReadonlyMap<string, KeptTune>
    /** The newest accepted of each: the number Clock guesses with now (`policyOf`). */
    readonly accepted: ReadonlyMap<string, KeptTune>
  }
  /**
   * The owner's answers to splits and reminders (C2203), in the order said.
   * One whose task or context this phone doesn't know is left as kept and
   * read by nothing here.
   */
  readonly answers: ReadonlyArray<PlanAnswer>
  /** The owner's tree of modes: the newest version they saved that the schema takes, or the seed (#3965). */
  readonly modes: ModeTree
  /**
   * Each version of the tree saved and not read, in the order saved, with
   * why: kept, never dropped. An editor must save nothing while one is, as
   * each version after it is held to the paths it holds (#3965's editor).
   */
  readonly unread: ReadonlyArray<Unread>
}

/** A version of the owner's tree kept and not read, and why. */
export type Unread = {
  readonly id: string
  readonly recordedAt: string
  readonly refusals: ReadonlyArray<Refusal>
}

/**
 * A task dialled, as the check-in `observed` reads (#3845): open or closed as
 * it was kept, its `kind` the task's. A path the tree has since grown under
 * reads as the step it meant (`ModeTree.taskOfPath`); one it no longer has at all
 * reads as `other`, so no kept record goes unread.
 */
function dialled(r: Of<"mode">, modes: ModeTree): ReadonlyArray<CheckIn> {
  const b = r.body
  if (b.via !== "dial") return []
  const task = modes.taskOfPath(b.path)
  const practice = task === null ? null : practiceOf(task)
  return [
    {
      from: b.from,
      ...(b.until === undefined ? {} : { until: b.until }),
      kind: task === null ? "other" : modes.kindOf(task),
      ...(practice === null ? {} : { practice }),
      via: "dial",
      recordedAt: b.recordedAt,
      seq: b.seq,
      ...(task === null ? {} : { mode: task }),
    },
  ]
}

const keptTune = (r: Of<"tune">): KeptTune => ({ ...r.body, day: r.day })

/**
 * A saying's place in what was said, as a key: its minute and its order.
 * It is what a correction names (`replaces`), and it is unique on one
 * phone, whose `seq` counts on from every saying it knows. Two phones that
 * said something in the same minute before either read the other can share
 * one (TP1, #4048), so a correction is resolved to a saying, by record,
 * preferring one of its own origin: a correction made on this phone names a
 * saying of this phone's, one from home's copy one of home's. Before TP1 a
 * phone could only correct its own sayings, so that is exact for every
 * correction kept before it on a phone that still holds its own. TP1's
 * tolerance, which #4062 raises: a phone correcting the other's saying of
 * the same minute and order resolves to its own saying; a reset phone,
 * which holds both from home and so can't tell origin, takes the lowest
 * record id, alike whatever order home holds them in, which can differ
 * from what the two phones that made them show; and a correction whose
 * own-origin saying isn't held here falls back to the one that is. The
 * editor's preview and its current saying (`./correct`, `./shown`) still
 * know a line by its root's place.
 */
const placeOf = (s: SaidAt): string =>
  `${String(s.recordedAt)}:${String(s.seq)}`

type Saying = Of<"check-in"> | Of<"mode">

const replacesOf = (r: Saying): SaidAt | undefined =>
  "replaces" in r.body ? r.body.replaces : undefined

/** Each saying's line of corrections: its root's place, and the line it is in, by record. */
type Lines = ReadonlyMap<
  string,
  { readonly root: SaidAt; readonly line: string }
>

/**
 * Each saying's root (CLE1), by record: the place of the first saying of its
 * line of corrections, through any chain, even when that saying is not
 * here, and the line it is in (the root's record when it is here, else its
 * place). A place two sayings share resolves as `placeOf` says. A chain is
 * walked with the places it has seen, so a malformed one that loops ends.
 */
function linesOf(
  sayings: ReadonlyArray<Saying>,
  isOwn: (r: Saying) => boolean
): Lines {
  const byPlace = new Map<string, Array<Saying>>()
  for (const r of sayings) {
    const at = byPlace.get(placeOf(r.body)) ?? []
    at.push(r)
    byPlace.set(placeOf(r.body), at)
  }
  // Of several at one place, the correction's own origin's first, then the
  // lowest id, so a phone resolves alike whatever order it holds them in.
  const resolve = (place: string, from: Saying): Saying | undefined => {
    const at = [...(byPlace.get(place) ?? [])].sort((x, y) =>
      x.id < y.id ? -1 : x.id > y.id ? 1 : 0
    )
    return at.find((c) => isOwn(c) === isOwn(from)) ?? at[0]
  }
  const out = new Map<string, { root: SaidAt; line: string }>()
  for (const r of sayings) {
    let root: SaidAt = { recordedAt: r.body.recordedAt, seq: r.body.seq }
    let rootRecord: Saying | undefined = r
    let here: Saying | undefined = r
    const seen = new Set([placeOf(root)])
    for (;;) {
      const target: SaidAt | undefined =
        here === undefined ? undefined : replacesOf(here)
      if (target === undefined || seen.has(placeOf(target))) break
      seen.add(placeOf(target))
      root = { recordedAt: target.recordedAt, seq: target.seq }
      here = here === undefined ? undefined : resolve(placeOf(target), here)
      rootRecord = here
    }
    out.set(r.id, {
      root,
      line: rootRecord === undefined ? `@${placeOf(root)}` : rootRecord.id,
    })
  }
  return out
}

/**
 * The sayings a correction replaced (#3932, CLE1), by record: in each line
 * of corrections, all but its newest correction, so a correction saved twice,
 * or saved from an editor opened on an older version, still leaves one.
 */
function replacedOf(
  sayings: ReadonlyArray<Saying>,
  lines: Lines
): ReadonlySet<string> {
  const lineOf = (r: Saying): string => lines.get(r.id)?.line ?? r.id
  const newest = new Map<string, Saying>()
  for (const r of sayings) {
    if (replacesOf(r) === undefined) continue
    const was = newest.get(lineOf(r))
    if (was === undefined || newer(r, was)) newest.set(lineOf(r), r)
  }
  const out = new Set<string>()
  for (const r of sayings) {
    const kept = newest.get(lineOf(r))
    if (kept !== undefined && kept !== r) out.add(r.id)
  }
  return out
}

/**
 * The ended corrections of something said as it happened (CLE1), each with
 * the start and order of the newest version of its entry, on any branch of
 * its line, that was still going: the live start in force when it was saved,
 * since a correction saved still going is itself a live start. By record.
 */
function startedLiveOf(
  sayings: ReadonlyArray<Saying>,
  lines: Lines
): ReadonlyMap<string, { from: Minute; seq: number }> {
  const lineOf = (r: Saying): string => lines.get(r.id)?.line ?? r.id
  const going = new Map<string, Array<Saying>>()
  for (const r of sayings)
    if (r.body.until === undefined) {
      const line = going.get(lineOf(r)) ?? []
      line.push(r)
      going.set(lineOf(r), line)
    }
  const out = new Map<string, { from: Minute; seq: number }>()
  for (const r of sayings) {
    if (r.body.until === undefined || replacesOf(r) === undefined) continue
    let last: Saying | null = null
    for (const g of going.get(lineOf(r)) ?? [])
      if (newer(r, g) && (last === null || newer(g, last))) last = g
    if (last !== null)
      out.set(r.id, { from: last.body.from, seq: last.body.seq })
  }
  return out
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

/**
 * The stretches `sensor` sensed its place in: the newest record of each
 * `from` holds. One whose newest record has no end ended unheard (C2243):
 * it holds to the latest end any record of it gave, the last known.
 */
function sensedOf(
  records: ReadonlyArray<ClockRecord>,
  sensor: Sensor
): ReadonlyArray<SensedStretch> {
  const of = records.filter(ofKind("mode")).filter((r) => r.body.via === sensor)
  const known = new Map<number, number>()
  for (const { body } of of)
    if (body.until !== undefined)
      known.set(
        body.from,
        Math.max(known.get(body.from) ?? body.from, body.until)
      )
  return [...newestBy(of, (r) => r.body.from).values()]
    .map(({ body: { from, until } }): SensedStretch =>
      until === undefined
        ? { from, until: known.get(from) ?? from, unended: true }
        : { from, until }
    )
    .sort((a, b) => a.from - b.from)
}

/**
 * The owner's tree (#3965, C2398, C2400): each version they saved, in the
 * order saved, read as saved with the seed's steps taken (`seedStepped`),
 * and held when the rules that keep the record and every reader safe take
 * it after the one held before (the seed, for the first) and every path a
 * version before it held (`unreadBy`). One that breaks them, or one saved
 * by a phone whose basket has more, is kept and listed unread, with why;
 * the seed holds while none is taken.
 */
function modesOf(records: ReadonlyArray<ClockRecord>): {
  readonly modes: ModeTree
  readonly unread: ReadonlyArray<Unread>
} {
  let held: TreeBody = SEED
  let read = false
  const ever = new Map<string, string>()
  const unread: Array<Unread> = []
  for (const r of records
    .filter(ofKind("modes"))
    .sort(
      (a, b) =>
        Date.parse(a.recordedAt) - Date.parse(b.recordedAt) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    )) {
    const body = treeBodyOf(r.body)
    const next = body === null ? null : seedStepped(body)
    const refusals: ReadonlyArray<Refusal> =
      next === null ? [{ k: "basket" }] : unreadBy(held, next, ever)
    if (next !== null && refusals.length === 0) {
      held = next
      read = true
    } else unread.push({ id: r.id, recordedAt: r.recordedAt, refusals })
    for (const [path, name] of pathsOf(r.body)) ever.set(path, name)
  }
  return { modes: read ? treeOf(held) : SEED_TREE, unread }
}

/**
 * This phone's records and home's it lacks, by id, oldest of each first:
 * every record Clock knows, for what reads them whole (Over time's first
 * plan, the headline's nudge).
 */
export function withHome(
  own: ReadonlyArray<ClockRecord>,
  fromHome: ReadonlyArray<ClockRecord>
): ReadonlyArray<ClockRecord> {
  if (fromHome.length === 0) return own
  const ids = new Set(own.map((r) => r.id))
  return [...own, ...fromHome.filter((r) => !ids.has(r.id))]
}

/**
 * What `records` hold, with `games`, the season as home last gave it
 * (`season-home`), and `recorded`, the practice the apps recorded
 * (`recordedOf`, CLK15).
 */
export function fold(
  kept: ReadonlyArray<ClockRecord>,
  games: ReadonlyArray<Game> = [],
  recorded: ReadonlyArray<Recorded> = [],
  /** Every record home holds from every phone (`./home-records`, TP1); this phone's own come back among them. */
  fromHome: ReadonlyArray<ClockRecord> = []
): Known {
  const records = withHome(kept, fromHome)
  const { modes, unread } = modesOf(records)
  const alarms = alarmReadings(records)
  // What the owner said, less each saying a correction replaced (CLE1).
  const sayings = [
    ...records.filter(ofKind("check-in")),
    ...records.filter(ofKind("mode")).filter((r) => r.body.via === "dial"),
  ]
  const own = new Set(kept.map((r) => r.id))
  const lines = linesOf(sayings, (r) => own.has(r.id))
  const replaced = replacedOf(sayings, lines)
  const said = sayings.filter((r) => !replaced.has(r.id))
  const startedLive = startedLiveOf(sayings, lines)
  const marked = (r: Saying, c: CheckIn): CheckIn => {
    const first = startedLive.get(r.id)
    const root = lines.get(r.id)?.root
    const line =
      root === undefined || placeOf(root) === placeOf(c) ? {} : { line: root }
    return {
      ...c,
      ...line,
      ...(first === undefined ? {} : { startedLive: first }),
    }
  }
  const shifts = newestBy(records.filter(ofKind("shift")), (r) => r.day)
  const events = newestBy(records.filter(ofKind("event")), (r) => r.body.id)
  const skips = newestBy(
    records.filter(ofKind("skip")),
    (r) => `${String(r.body.hour)} ${r.body.practice}`
  )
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
  const tunes = records.filter(ofKind("tune"))
  const newestTunes = newestBy(tunes, (r) => r.body.param)
  const acceptedTunes = newestBy(
    tunes.filter((r) => r.body.decision === "accepted"),
    (r) => r.body.param
  )
  const shiftOn = (day: Day): Shift | null => {
    const body = shifts.get(day)?.body
    return body === undefined || "off" in body ? null : body
  }
  return {
    facts: {
      shiftOn,
      alarmOn: (day: Day): Minute | null => alarmOn(alarms, day),
      events: [...events.values()]
        .filter((r) => r.body.removed !== true)
        .map(({ body: { id, kind, from, until, note } }): ClockEvent => ({
          id,
          kind,
          from,
          until,
          note,
        })),
      games,
    },
    happened: {
      recorded,
      phoneUse: records
        .filter(ofKind("usage"))
        .map(({ body: { from, until, apps } }) => ({
          from,
          until,
          apps: apps.map(([name, minutes]) => ({ name, minutes })),
        }))
        .sort((a, b) => a.from - b.from),
      checkIns: [
        ...said.filter(ofKind("check-in")).map((r) => marked(r, r.body)),
        ...said
          .filter(ofKind("mode"))
          .flatMap((r) => dialled(r, modes).map((c) => marked(r, c))),
      ],
      skips: [...skips.values()]
        .filter((r) => r.body.undone !== true)
        .map(({ body: { hour, practice, why } }) => ({ hour, practice, why })),
      dropped: records
        .filter(ofKind("dropped"))
        .map(({ body: { from, until } }) => ({ from, until })),
      marks: records.filter(ofKind("step")).flatMap(({ body }) => {
        const task = modes.taskOfPath(body.path)
        return task === null
          ? []
          : [
              {
                task,
                routine: body.routine,
                mark: body.mark,
                ...(body.why === undefined ? {} : { why: body.why }),
                recordedAt: body.recordedAt,
                seq: body.seq,
              },
            ]
      }),
      sensed: {
        car: sensedOf(records, "bluetooth"),
        home: sensedOf(records, "link"),
      },
    },
    planOn: (day) => plans.get(day)?.plan ?? null,
    tunes: {
      newest: new Map(
        [...newestTunes].map(([param, r]) => [param, keptTune(r)])
      ),
      accepted: new Map(
        [...acceptedTunes].map(([param, r]) => [param, keptTune(r)])
      ),
    },
    modes,
    unread,
    answers: records
      .filter(ofKind("answer"))
      .flatMap((r) => {
        const a = answerOf(r, modes)
        return a === null ? [] : [a]
      })
      .sort((a, b) => a.recordedAt - b.recordedAt || a.seq - b.seq),
  }
}
