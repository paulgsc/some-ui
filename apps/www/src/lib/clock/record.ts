/**
 * What Clock keeps (#3705, CLK2): one record per thing said or made, never
 * edited (CLAUDE.md, "Never lose the record"). A correction is a new record
 * and a re-plan a new version; what holds at a moment is read from them all.
 * Home keeps each as the phone does (paulgsc/server `clock_record`), so the
 * wire is the record.
 */
import { canonicalJson, isRecord } from "@some-ui/core-utils"
import { isId } from "@some-ui/engagement"

import type { Sensor } from "@/lib/clock/sensors"
import { ENDS_UNHEARD, isSensor, SENSORS } from "@/lib/clock/sensors"
import type {
  Cell,
  CheckIn,
  ClockEvent,
  Day,
  DayPlan,
  Kind,
  Minute,
  PracticeId,
  PredictorId,
  SaidAt,
  Shift,
  Skip,
  Span,
  Tune,
} from "@/lib/clock/types"
import { DAY, KINDS, PRACTICES, STEPS } from "@/lib/clock/types"

/** A run of equal cells: how a kept plan is written, about a dozen to a day. */
type Run = readonly [count: number, cell: Cell]

/** A plan as kept: the version, the policy it was made under, its cells in runs. */
type KeptPlan = {
  readonly v: number
  readonly madeAt: number
  readonly policy: number
  readonly cells: ReadonlyArray<Run>
}

/**
 * A task dialled (#3845, C2132): open (no `until`: still going, until the
 * next kept one) or a closed window. Or, `via` a sensor (`./sensors`), a
 * stretch the phone sensed the owner at that sensor's place: home answering
 * (`link`, C2133) or the car's Bluetooth connected (`bluetooth`, C2240). The
 * newest record of a place's stretch's `from` holds; one with no `until` ended
 * unheard, its end unknown (C2243). `path` is read as a word, never
 * checked against today's tree here, so a task renamed or retired later never
 * turns a kept record away (`isClockRecord`).
 */
export type ModeBody =
  | {
      readonly path: string
      readonly from: Minute
      readonly until?: Minute
      readonly via: "dial"
      readonly recordedAt: Minute
      readonly seq: number
      /** The saying this one corrects (#3932, CLE1), as a check-in names it. */
      readonly replaces?: SaidAt
    }
  | SensedBody

/** A stretch sensed: each sensor's record names that sensor's place. */
type SensedBody = {
  readonly [S in Sensor]: {
    readonly path: (typeof SENSORS)[S]
    readonly from: Minute
    readonly via: S
    readonly recordedAt: Minute
    readonly seq: number
  } & ((typeof ENDS_UNHEARD)[S] extends true
    ? {
        /** Absent: the stretch ended unheard, its end unknown (the owner's ruling, C2243). */
        readonly until?: Minute
      }
    : { readonly until: Minute })
}[Sensor]

/**
 * A routine step marked with no time of its own (#3845, C2187): done, or
 * skipped, in the run that started at `routine`. `path` is read as a word,
 * as a mode record's is; `why` is read only as a word when set. Home holds
 * the same shape (paulgsc/server#1466, `Kind::Step`).
 */
type StepBody = {
  readonly path: string
  readonly routine: Minute
  readonly mark: "done" | "skipped"
  readonly why?: string
  readonly recordedAt: Minute
  readonly seq: number
}

/**
 * The owner's answer to a split or a reminder (#3845, C2203), as the wire
 * carries it: the task's path, and a split's context, as words read by
 * `fold` against the phone's own sets; the evidence it was asked on kept
 * with it. Home holds the same shape (paulgsc/server `Kind::Answer`).
 */
type AnswerBody = {
  readonly decision: "accepted" | "declined"
  readonly policy: number
  readonly recordedAt: Minute
  readonly seq: number
} & (
  | {
      readonly of: "split"
      readonly path: string
      readonly context: string
      readonly as: "target" | "expectation"
      readonly minutes: number
      readonly usual: number
      readonly otherwise: number
      readonly seen: number
      readonly ofDays: number
    }
  | {
      readonly of: "remind"
      readonly path: string
      readonly missed: number
      readonly ofRuns: number
    }
)

/**
 * A reading of a phone's next alarm: `next` absent when none is set, and
 * `off`, never with `next`, when the owner turned the phone's alarm off in
 * Settings. `phone` is the reading phone's own random id.
 */
type AlarmBody = {
  readonly next?: Minute
  readonly off?: true
  readonly phone: string
  readonly recordedAt: Minute
  readonly seq: number
}

/** An app and the whole minutes it was in front in a stretch. */
type AppMinutes = readonly [name: string, minutes: number]

/** A stretch of phone use: at most a day, its apps the most used first. */
type UsageBody = Span & {
  readonly apps: ReadonlyArray<AppMinutes>
  /** The reading phone's own random id, as an alarm reading names it. */
  readonly phone: string
  readonly recordedAt: Minute
  readonly seq: number
}

/** Why an offer fit: an hour today's plan held, or a stop said with room left. */
type OfferBecause = "planned-hour" | "reported-stop"

/** An offer as kept: `from` and `until` are ISO 8601 instants, `from` first. */
type OfferBody = {
  readonly practice: PracticeId
  readonly from: string
  readonly until: string
  readonly because: OfferBecause
}

/**
 * One node of a version of the owner's tree of modes, as kept (#3965): its
 * glyph, hue, kind and practice as words, since which of them a tree may use
 * is the basket's, read when the version is folded (`./mode-schema`), never
 * here (a record kept stays readable, C1753).
 */
type KeptNode = {
  readonly id: string
  readonly name: string
  readonly glyph: string
  readonly hue: string
  readonly kind?: string
  readonly practice?: string
  readonly routine?: true
  readonly hidden?: true
  readonly cycle?: ReadonlyArray<KeptNode>
}

/** One version of the owner's tree of modes, as kept: `TreeBody`'s shape, its words unread. */
export type ModesBody = {
  readonly v: 1
  readonly places: ReadonlyArray<KeptNode>
  readonly was: Readonly<Partial<Record<string, string>>>
}

/** Each kind of record and what it carries. */
type Bodies = {
  /** Said on a sheet (`checkInRecord`); a task dialled is a `mode` record. */
  readonly "check-in": CheckIn
  readonly mode: ModeBody
  /**
   * A planned hour skipped, or with `undone` the skip taken back (C1756):
   * the newest skip record of an hour and practice holds. `undone` is read
   * only as `=== true`, never checked here, so no record kept before it reads
   * any differently.
   */
  readonly skip: Skip & { readonly undone?: true }
  /** The day's shift as corrected, or `off` for a day with none. */
  readonly shift: Shift | { readonly off: true }
  /**
   * An appointment or errand, or with `removed` the owner's removal of it
   * (C1757): the newest record of an event's id holds. `removed` is read only
   * as `=== true`, never checked here.
   */
  readonly event: ClockEvent & { readonly removed?: true }
  /** A guess a correction contradicted (`around`), and which predictor made it. */
  readonly dropped: Span & { readonly predictor: PredictorId }
  readonly plan: KeptPlan
  /**
   * The owner's answer to a proposal to move a guess's number (CLK11): the
   * newest of a `param` holds (`fold`), and only an accepted one moves it.
   */
  readonly tune: Tune
  readonly step: StepBody
  readonly answer: AnswerBody
  /** A phone's next alarm as it read it: when the owner plans to wake (`./alarm`). */
  readonly alarm: AlarmBody
  /**
   * A stretch of use on a phone, by the minutes each app was in front, as
   * the phone read it (`./usage`, C2256): app names only, never what was
   * done in them. Each closed stretch is kept once.
   */
  readonly usage: UsageBody
  /**
   * A practice Clock offered (`keepOffer`, RD3b), under an id of the
   * record's own: which practice, its window as instants, and why it fit.
   */
  readonly offer: OfferBody
  /**
   * One version of the owner's tree of modes, as saved in Settings (#3965,
   * C2398): the newest one the schema takes holds (`fold`).
   */
  readonly modes: ModesBody
}

type RecordKind = keyof Bodies

/**
 * One record: its id, the day it is about, when it was said, and what. Home
 * keeps exactly these five fields, so a new one is a new contract with home,
 * as a new kind of record is.
 */
export type ClockRecord = {
  [K in RecordKind]: {
    readonly id: string
    readonly kind: K
    readonly day: Day
    /** When it was recorded, as an ISO 8601 instant. */
    readonly recordedAt: string
    readonly body: Bodies[K]
  }
}[RecordKind]

/** A day's cells as runs. */
export function runsOf(cells: DayPlan): Array<Run> {
  const runs: Array<[number, Cell]> = []
  for (const cell of cells) {
    const last = runs.at(-1)
    if (last !== undefined && sameCell(last[1], cell)) last[0] += 1
    else runs.push([1, cell])
  }
  return runs
}

/** Runs back to a day's cells, or null when they don't make one day. */
export function cellsOf(runs: ReadonlyArray<Run>): DayPlan | null {
  if (runs.reduce((n, [count]) => n + count, 0) !== STEPS) return null
  return runs.flatMap(([n, cell]) => Array.from({ length: n }, () => cell))
}

const sameCell = (a: Cell, b: Cell): boolean =>
  canonicalJson(a) === canonicalJson(b)

/** A guard for one closed set of words. */
export function oneOf<T extends string>(
  values: ReadonlyArray<T>
): (v: unknown) => v is T {
  const set: ReadonlySet<string> = new Set(values)
  return (v): v is T => typeof v === "string" && set.has(v)
}

export const isKind = oneOf<Kind>(KINDS)
const isPractice = oneOf<PracticeId>(PRACTICES)
const isPredictor = oneOf<PredictorId>(["sleep", "windDown", "around", "shows"])
const isVia = oneOf(["tap", "text", "voice"])
const isDecision = oneOf(["accepted", "declined"])
const isSource = oneOf([
  "timesheet",
  "corrected",
  "shift",
  "schedule",
  "event",
  "alarm",
])

const int = (v: unknown): v is number => Number.isSafeInteger(v)
const str = (v: unknown): v is string => typeof v === "string"
/** A correction's `replaces`: absent, or the minute and order of a saying. */
const replaces = (v: unknown): boolean =>
  v === undefined || (isRecord(v) && int(v.recordedAt) && int(v.seq))
const span = (v: Record<string, unknown>): boolean =>
  int(v.from) && int(v.until) && v.until > v.from

function isCell(v: unknown): v is Cell {
  if (v === null) return true
  if (!isRecord(v)) return false
  if (v.k === "planned") return isPractice(v.practice)
  if (!isKind(v.kind) || !str(v.label)) return false
  if (v.k === "guess") return isPredictor(v.predictor)
  return v.k === "fact" && isSource(v.source)
}

const isRuns = (v: unknown): v is ReadonlyArray<Run> =>
  Array.isArray(v) &&
  v.every(
    (run: unknown) =>
      Array.isArray(run) &&
      run.length === 2 &&
      int(run[0]) &&
      run[0] > 0 &&
      isCell(run[1])
  )

/** Whether `body` is what a record of `kind` carries. */
const BODY: {
  readonly [K in RecordKind]: (v: Record<string, unknown>) => boolean
} = {
  "check-in": (v) =>
    int(v.from) &&
    (v.until === undefined || (int(v.until) && v.until > v.from)) &&
    isKind(v.kind) &&
    (v.kind === "practice"
      ? isPractice(v.practice)
      : v.practice === undefined) &&
    (v.note === undefined || str(v.note)) &&
    isVia(v.via) &&
    int(v.recordedAt) &&
    int(v.seq) &&
    replaces(v.replaces),
  mode: (v) =>
    str(v.path) &&
    v.path.length > 0 &&
    v.path.length <= WORD_MAX &&
    int(v.from) &&
    (v.via === "dial"
      ? (v.until === undefined || (int(v.until) && v.until > v.from)) &&
        replaces(v.replaces)
      : v.replaces === undefined &&
        isSensor(v.via) &&
        v.path === SENSORS[v.via] &&
        (v.until === undefined
          ? ENDS_UNHEARD[v.via]
          : int(v.until) && v.until > v.from)) &&
    int(v.recordedAt) &&
    int(v.seq),
  skip: (v) => int(v.hour) && isPractice(v.practice) && str(v.why),
  step: (v) =>
    str(v.path) &&
    v.path.length > 0 &&
    v.path.length <= WORD_MAX &&
    int(v.routine) &&
    (v.mark === "done" || v.mark === "skipped") &&
    (v.why === undefined || str(v.why)) &&
    int(v.recordedAt) &&
    int(v.seq),
  shift: (v) =>
    (v.off === true && Object.keys(v).length === 1) ||
    (span(v) && (v.source === "timesheet" || v.source === "corrected")),
  event: (v) =>
    span(v) &&
    str(v.id) &&
    (v.kind === "appointment" || v.kind === "errand") &&
    str(v.note),
  dropped: (v) => span(v) && isPredictor(v.predictor),
  plan: (v) =>
    int(v.v) &&
    int(v.madeAt) &&
    int(v.policy) &&
    isRuns(v.cells) &&
    cellsOf(v.cells) !== null,
  tune: (v) =>
    isPredictor(v.predictor) &&
    str(v.param) &&
    v.param.length > 0 &&
    int(v.from) &&
    int(v.to) &&
    v.from !== v.to &&
    int(v.policy) &&
    v.policy >= 1 &&
    // Any whole number of weeks up to ten years, so the policy's `tune.weeks`
    // can move. The phone only ever sends the policy's, three today; home's
    // shape holds 3..520, with 3 as its own floor, so a policy lowered below
    // it is refused on home, never here.
    int(v.weeks) &&
    v.weeks >= 1 &&
    v.weeks <= 520 &&
    int(v.bias) &&
    isDecision(v.decision),
  alarm: (v) =>
    int(v.recordedAt) &&
    int(v.seq) &&
    word(v.phone) &&
    (v.off === undefined || (v.off === true && v.next === undefined)) &&
    // An alarm still to ring when it was read, as home holds it.
    (v.next === undefined || (int(v.next) && v.next >= v.recordedAt)),
  usage: (v) =>
    int(v.from) &&
    int(v.until) &&
    v.until > v.from &&
    v.until - v.from <= DAY &&
    isApps(v.apps, v.until - v.from) &&
    word(v.phone) &&
    int(v.recordedAt) &&
    int(v.seq),
  // Exactly its three fields; `v` is 1 as a number home reads as one (an
  // `1.0` the phone never writes reads the same here, and is refused there).
  modes: (v) =>
    Object.keys(v).length === 3 &&
    v.v === 1 &&
    isRing(v.places, 0) &&
    isRecord(v.was) &&
    Object.entries(v.was).every(([from, to]) => word(from) && word(to)),
  offer: (v) =>
    Object.keys(v).length === 4 &&
    isPractice(v.practice) &&
    isInstant(v.from) &&
    isInstant(v.until) &&
    Date.parse(v.until) > Date.parse(v.from) &&
    (v.because === "planned-hour" || v.because === "reported-stop"),
  answer: (v) =>
    isDecision(v.decision) &&
    int(v.policy) &&
    v.policy >= 1 &&
    int(v.recordedAt) &&
    int(v.seq) &&
    isAnswered(v),
}

/**
 * The most UTF-16 units a word holds, as home counts them (paulgsc/server
 * `MAX_WORD_UNITS`): a record's id, a mode's path, and each word of a tree
 * of modes (a name, glyph and hue).
 */
export const WORD_MAX = 64

/** Home's cap on one record, in UTF-8 bytes (paulgsc/server `clock_record`). */
export const HOME_RECORD_BYTES = 64 * 1024

/** How many bytes `record` is as home measures it against `HOME_RECORD_BYTES`. */
export const bytesOf = (record: ClockRecord): number =>
  new TextEncoder().encode(canonicalJson(record)).length

/** A word: as a mode's path is, 1 to `WORD_MAX` UTF-16 units. */
const word = (v: unknown): v is string =>
  str(v) && v.length > 0 && v.length <= WORD_MAX

/** The fields a node of a tree of modes carries, and no other. */
const NODE_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "name",
  "glyph",
  "hue",
  "kind",
  "practice",
  "routine",
  "hidden",
  "cycle",
])

/**
 * Whether `v` is a ring of a tree of modes under a path `prefix` UTF-16
 * units long, its `/` included (0 for the places), as home holds it
 * (paulgsc/server `clock_repo::ring_is`): at least one node, each a node,
 * no two with one id.
 */
function isRing(v: unknown, prefix: number): v is ReadonlyArray<KeptNode> {
  if (!Array.isArray(v) || v.length === 0) return false
  const ids = new Set<unknown>()
  return v.every((node: unknown) => {
    if (!isNode(node, prefix) || ids.has(node.id)) return false
    ids.add(node.id)
    return true
  })
}

/**
 * Whether `v` is a node under a path `prefix` units long, as home holds it
 * (`node_is`): only its own fields; an id with no `/` whose path is at most
 * 64 units; a name, glyph and hue, each a word; `routine` and `hidden`
 * absent or true; and either a `kind` (a leaf, maybe with a `practice`) or
 * a ring under it (maybe a routine), never both. A path is checked before
 * the ring under it is read, so a tree is at most 32 levels deep.
 */
function isNode(v: unknown, prefix: number): v is KeptNode {
  if (!isRecord(v) || !Object.keys(v).every((k) => NODE_FIELDS.has(k)))
    return false
  const { id } = v
  if (!str(id) || id === "" || id.includes("/")) return false
  const path = prefix + id.length
  const maybe = (f: unknown): boolean => f === undefined || word(f)
  const yes = (f: unknown): boolean => f === undefined || f === true
  if (!(
    path <= WORD_MAX &&
    word(v.name) &&
    word(v.glyph) &&
    word(v.hue) &&
    maybe(v.kind) &&
    maybe(v.practice) &&
    yes(v.routine) &&
    yes(v.hidden)
  ))
    return false
  return v.cycle === undefined
    ? v.kind !== undefined && v.routine === undefined
    : v.kind === undefined &&
        v.practice === undefined &&
        isRing(v.cycle, path + 1)
}

/** The most apps a stretch of phone use names, as home holds it. */
const MAX_APPS = 24

/**
 * A stretch's apps as home holds them: 1 to 24 `[name, minutes]`, names
 * distinct, each 1 to the stretch's minutes, together no more than it.
 */
function isApps(v: unknown, minutes: number): boolean {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_APPS) return false
  const names = new Set<string>()
  let total = 0
  for (const app of v) {
    if (!Array.isArray(app) || app.length !== 2) return false
    const [name, used]: ReadonlyArray<unknown> = app
    if (!word(name) || names.has(name) || !within(used, 1, minutes))
      return false
    names.add(name)
    total += used
  }
  return total <= minutes
}

/** A whole number from `lo` to `hi`. */
const within = (v: unknown, lo: number, hi: number): v is number =>
  int(v) && v >= lo && v <= hi

/** A count of `n` out of `of`, as an answer's evidence keeps one: 1 ≤ n ≤ of ≤ 520. */
const counted = (n: unknown, of: unknown): boolean =>
  within(of, 1, 520) && within(n, 1, of)

/** What an answer is to: its member's own fields; any other `of` is no answer. */
const isAnswered = (v: Record<string, unknown>): boolean =>
  v.of === "split"
    ? word(v.path) &&
      word(v.context) &&
      (v.as === "target" || v.as === "expectation") &&
      within(v.minutes, 1, 1440) &&
      within(v.usual, 0, 1440) &&
      within(v.otherwise, 0, 1440) &&
      counted(v.seen, v.ofDays)
    : v.of === "remind" && word(v.path) && counted(v.missed, v.ofRuns)

/** An ISO 8601 instant as `Date.prototype.toISOString` writes one. */
const isInstant = (v: unknown): v is string =>
  str(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v

const isRecordKind = (v: unknown): v is RecordKind =>
  typeof v === "string" && Object.hasOwn(BODY, v)

/** Whether `v` is a version of a tree of modes as kept, the shape home holds (`modes_is`). */
export const isModesBody = (v: unknown): v is ModesBody =>
  isRecord(v) && BODY.modes(v)

/**
 * Whether `value` is a record Clock keeps, read back from storage or home.
 * Never make it stricter: a record kept under it that a stricter one refuses
 * leaves the list on the next read, copied aside (`appendList`), so it is no
 * longer shown or sent. A new rule is a new kind of record.
 */
export function isClockRecord(value: unknown): value is ClockRecord {
  return (
    isRecord(value) &&
    str(value.id) &&
    value.id.length > 0 &&
    value.id.length <= WORD_MAX &&
    isRecordKind(value.kind) &&
    // An offer's id is what a way in into its practice names (RD3b), so it
    // is an id home takes there too.
    (value.kind !== "offer" || isId(value.id)) &&
    int(value.day) &&
    isInstant(value.recordedAt) &&
    isRecord(value.body) &&
    BODY[value.kind](value.body)
  )
}
