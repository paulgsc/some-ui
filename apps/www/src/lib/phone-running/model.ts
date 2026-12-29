/**
 * How this phone is running, as it tells its paired home (#4345, C2975;
 * paulgsc/server `PUT /phone/running`): one closed, versioned report, written
 * over at home, one row for each paired phone. Pure: what a report is made of,
 * and whether the one read now is to be sent.
 *
 * It holds the build, counts and closed names. It never holds a record's
 * words, title or id, a failure's own text, the device's model or a place, and
 * the type is where that is held: each member is a number, a name of a closed
 * list or the build.
 */
import type { IntentErrorKind, NotKept, TakeScreen } from "@some-ui/intent-kit"

import type { HOME_KINDS } from "@/lib/home-link/kinds"
import type { PhoneAsk, PhoneSpecial } from "@/lib/phone-permissions/table"
import type { VoiceOf } from "@/lib/voice-home/model"

type Kinds = typeof HOME_KINDS

/**
 * The kinds a record of which can wait on this phone: those it keeps its own
 * of. Which of the routine's lessons were opened is left out: home is told the
 * whole list each time, and nothing here says whether it took it.
 */
export type CountedKind = Exclude<
  {
    [K in keyof Kinds]: Kinds[K]["keeps"]["own"]["by"] extends "nothing"
      ? never
      : K
  }[keyof Kinds],
  "routineOpened"
>

/**
 * What this phone sends home and counts; a recording by what it was said for.
 * A hunch's words, typed or heard, are a question to home, not a kind of `HOME_KINDS`,
 * but they wait here for an answer as a record does (`lib/shop-home/outbox`).
 */
export type RunningKind =
  | Exclude<CountedKind, "voiceNotes">
  | "hunches"
  | `voiceNotes:${VoiceOf}`

export type KindCounts = Readonly<Partial<Record<RunningKind, number>>>

/** A permission the person can turn off; the others come with the install. */
export type RunningPermission = PhoneAsk | PhoneSpecial

/**
 * What this phone refused to keep, as home is told it: a take is one thing,
 * whichever screen it was said on, and a scene the person opened is part of
 * the drama. Home takes no name with a dot, as a
 * screen's has, and refuses the whole report for one.
 */
type RunningNotKept = Exclude<NotKept, `take:${TakeScreen}` | "scene"> | "take"

const isTake = (thing: NotKept): thing is `take:${TakeScreen}` =>
  thing.startsWith("take:")

const toldAs = (thing: NotKept): RunningNotKept =>
  isTake(thing) ? "take" : thing === "scene" ? "drama" : thing

const RUNNING_SCHEMA = "some-ui.phone-running/1"

/** What home is told, key by key as home takes it. */
export type PhoneRunning = {
  readonly schema: typeof RUNNING_SCHEMA
  /** The commit this build is made from; null when the build knew none. */
  readonly build: string | null
  /** When that commit was made, UTC to the second; null with `build`. */
  readonly builtAt: string | null
  /** Of each kind, how many wait to go home. */
  readonly waiting: KindCounts
  /** Of each kind, how many home didn't take that are still here. */
  readonly refused: KindCounts
  /** Kinds this phone can't count just now, so none counted isn't none waiting. */
  readonly uncounted: ReadonlyArray<RunningKind>
  readonly room: {
    /** Of what the app may keep here, in steps of `ROOM_STEP`; past 100, over it. Null when it couldn't be measured. */
    readonly usedPercent: number | null
    /** What this phone refused to keep since the app opened. */
    readonly notKept: ReadonlyArray<RunningNotKept>
  }
  /** The permissions that are off; null when they couldn't be read. */
  readonly off: ReadonlyArray<RunningPermission> | null
  /** Failures the app has counted (`lib/failure-log`), by what kind each was. */
  readonly failures: Readonly<Partial<Record<IntentErrorKind, number>>>
}

/** Coarse, so a take kept or let go isn't a report of its own. */
const ROOM_STEP = 10

/** The most home takes. */
const ROOM_MOST = 1_000

/** `used` of `quota` bytes, in whole steps rounded down: 100 is full. */
export const usedPercent = (used: number, quota: number): number =>
  quota > 0
    ? Math.min(
        ROOM_MOST,
        Math.floor((used / quota) * (100 / ROOM_STEP)) * ROOM_STEP
      )
    : 0

/** The most home takes of one count. */
const COUNT_MOST = 1_000_000

const byName = <K extends string>(
  counts: Readonly<Partial<Record<K, number>>>
): Readonly<Partial<Record<K, number>>> => {
  const some: Partial<Record<K, number>> = {}
  for (const name in counts) {
    const count = counts[name]
    if (count !== undefined && count > 0)
      some[name] = Math.min(count, COUNT_MOST)
  }
  return some
}

export type RunningParts = Omit<PhoneRunning, "schema" | "room"> & {
  readonly room: {
    readonly usedPercent: number | null
    readonly notKept: ReadonlyArray<NotKept>
  }
}

/** `parts` as home takes them: a count of none left out, each list sorted, so the same state is always the same bytes. */
export function reportOf(parts: RunningParts): PhoneRunning {
  const { build, builtAt } = parts
  return {
    schema: RUNNING_SCHEMA,
    build,
    builtAt: build === null ? null : builtAt,
    waiting: byName(parts.waiting),
    refused: byName(parts.refused),
    uncounted: [...new Set(parts.uncounted)].sort(),
    room: {
      usedPercent: parts.room.usedPercent,
      notKept: [...new Set(parts.room.notKept.map(toldAs))].sort(),
    },
    off: parts.off === null ? null : [...new Set(parts.off)].sort(),
    failures: byName(parts.failures),
  }
}

/** The report the home of `pairing` last kept, as its bytes. */
export type Told = { readonly pairing: string; readonly kept: string }

/** Whether `body` isn't what the home of `pairing` last kept. */
export const isNews = (
  told: Told | null,
  body: string,
  pairing: string
): boolean => told?.pairing !== pairing || told.kept !== body

/** How a send ended: home's status, or why home gave none. */
export type Ended =
  | { readonly kind: "answered"; readonly status: number }
  | { readonly kind: "unpaired" }
  | { readonly kind: "busy" }
  | { readonly kind: "unreachable" }

/** What came of a send: home has it, home won't take it, or it is still to go. */
export function outcomeOf(ended: Ended): "kept" | "refused" | "owed" {
  if (ended.kind !== "answered") return "owed"
  const { status } = ended
  if (status >= 200 && status < 300) return "kept"
  // Signed out, or home busy or failing: nothing was said of the report.
  if (status === 401 || status === 429 || status >= 500) return "owed"
  return "refused"
}
