/**
 * What the lan web says of how a paired phone is running (#4345), in the
 * person's terms: which version of the app it has, what on it still waits to
 * come home, what home didn't take, and what it can't do. One pure table:
 * every kind a phone counts has its words here, and one a newer phone names
 * is said as another thing, never by its name.
 */
import { formatDay } from "@some-ui/core-utils"

import { ROW_WORDS } from "@/lib/phone-permissions/words"

import type { RunningKind, RunningPermission } from "@/lib/phone-running/model"

/** A phone's report as home gives it back; its names may be a newer app's. */
export type RunningSeen = {
  readonly build: string | null
  readonly builtAt: string | null
  readonly waiting: Readonly<Record<string, number>>
  readonly refused: Readonly<Record<string, number>>
  readonly uncounted: ReadonlyArray<string>
  readonly room: {
    readonly usedPercent: number | null
    readonly notKept: ReadonlyArray<string>
  }
  readonly off: ReadonlyArray<string> | null
  readonly failures: Readonly<Record<string, number>>
  /** How many of the names it told home didn't know, when there were some. */
  readonly leftOut?: number | undefined
  /** The UTC day the report last changed. */
  readonly changedOn: string
  /** Of each kind left there once it last tried to send, the UTC day the oldest began to wait. */
  readonly oldest?: Readonly<Record<string, string>> | undefined
}

const AND = new Intl.ListFormat("en", { type: "conjunction" })

type Noun = readonly [one: string, many: string]

const KIND_WORDS: Readonly<Record<RunningKind, Noun>> = {
  clock: ["Clock record", "Clock records"],
  jobs: ["step in Jobs", "steps in Jobs"],
  aph: ["aph entry", "aph entries"],
  ideas: ["Studio idea", "Studio ideas"],
  episodeNotes: ["note on an episode", "notes on episodes"],
  studioVideos: ["Studio video", "Studio videos"],
  appEvents: ["note of how the app was used", "notes of how the app was used"],
  quickfirePicks: ["Quickfire pick", "Quickfire picks"],
  rustRounds: ["Rust round", "Rust rounds"],
  workSpans: ["stretch of Rust work", "stretches of Rust work"],
  rustWeekSends: ["Rust week you sent", "Rust weeks you sent"],
  interviewWeekSends: [
    "interview week with takes",
    "interview weeks with takes",
  ],
  practiceSessions: ["finished session", "finished sessions"],
  shelf: ["shelf item", "shelf items"],
  korean: ["Korean practice record", "Korean practice records"],
  leetype: ["LeetType session", "LeetType sessions"],
  studioSittings: ["Studio sitting", "Studio sittings"],
  studioFriction: [
    "answer on how a sitting went",
    "answers on how a sitting went",
  ],
  roundLog: ["sitting with the Rust cards", "sittings with the Rust cards"],
  reflections: ["written reflection", "written reflections"],
  prompts: ["ask for the routine", "asks for the routine"],
  sessionNotes: ["note around a session", "notes around sessions"],
  studyNotes: ["study note", "study notes"],
  hunches: ["hunch from the shop", "hunches from the shop"],
  rustPastes: ["paste from your Rust code", "pastes from your Rust code"],
  "voiceNotes:reflection": ["spoken reflection", "spoken reflections"],
  "voiceNotes:jobs": ["Jobs recording", "Jobs recordings"],
  "voiceNotes:jobs-answer": ["reason said for a no", "reasons said for a no"],
  "voiceNotes:scene": ["scene recording", "scene recordings"],
  "voiceNotes:game": ["game bite", "game bites"],
  "voiceNotes:studio": ["Studio recording", "Studio recordings"],
  "voiceNotes:soundbite": ["soundbite", "soundbites"],
  "voiceNotes:lens": ["grammar recording", "grammar recordings"],
  "voiceNotes:leetype": ["LeetType recording", "LeetType recordings"],
  "voiceNotes:rust-round": ["Rust recording", "Rust recordings"],
  "voiceNotes:interview": ["interview recording", "interview recordings"],
  "voiceNotes:hunch": ["spoken hunch", "spoken hunches"],
  "voiceNotes:quickfire": ["Quickfire recording", "Quickfire recordings"],
  "voiceNotes:day": ["spoken day", "spoken days"],
}

/** The part of the app a phone counts these in only once it has been opened. */
const OPENED: Readonly<Record<string, string | undefined>> = {
  aph: "aph",
  ideas: "Studio",
  studioVideos: "Studio",
  studioSittings: "Studio",
  studioFriction: "Studio",
  "voiceNotes:studio": "Studio",
  "voiceNotes:soundbite": "soundbites",
  studyNotes: "soundbites",
} satisfies Readonly<Partial<Record<RunningKind, string>>>

const OTHER: Noun = ["other thing", "other things"]

const isKind = (name: string): name is RunningKind => name in KIND_WORDS

const nounOf = (kind: string): Noun => (isKind(kind) ? KIND_WORDS[kind] : OTHER)

/** `counts` in words, the most first; and how many in all. */
function told(counts: Readonly<Record<string, number>>): {
  readonly total: number
  readonly list: string
} {
  // Kinds said by the same words (a newer app's) are one.
  const by = new Map<Noun, number>()
  for (const [kind, count] of Object.entries(counts)) {
    const noun = nounOf(kind)
    if (count > 0) by.set(noun, (by.get(noun) ?? 0) + count)
  }
  const most = [...by].sort(([, a], [, b]) => b - a)
  return {
    total: most.reduce((sum, [, count]) => sum + count, 0),
    list: AND.format(
      most.map(
        ([[one, many], count]) => `${String(count)} ${count === 1 ? one : many}`
      )
    ),
  }
}

/** How this phone's app stands beside the others': null where they are the same, or there is no other to tell. */
export type Beside = "older" | "different" | null

/** `one` beside every other phone's report. */
export function besideOf(
  one: RunningSeen,
  others: ReadonlyArray<RunningSeen>
): Beside {
  const unlike = others.filter(
    ({ build }) => build !== null && one.build !== null && build !== one.build
  )
  if (unlike.length === 0) return null
  if (one.builtAt === null || unlike.some(({ builtAt }) => builtAt === null))
    return "different"
  const mine = Date.parse(one.builtAt)
  return unlike.some(({ builtAt }) => Date.parse(builtAt ?? "") > mine)
    ? "older"
    : null
}

const BESIDE: Readonly<Record<Exclude<Beside, null>, string>> = {
  older: ", older than on another of your phones",
  different: ", not the same as on another of your phones",
}

/** From here on the room left is worth saying. */
const ROOM_WORTH_SAYING = 90

const isPermission = (name: string): name is RunningPermission =>
  name === "microphone" ||
  name === "notifications" ||
  name === "nearby" ||
  name === "usage"

export const RUNNING = {
  untold: "It hasn't said which version of the app it has.",

  version: (seen: RunningSeen, beside: Beside): string => {
    if (seen.build === null) return "It doesn't know its version of the app."
    const after = beside === null ? "" : BESIDE[beside]
    return `App version ${seen.build.slice(0, 7)}${after}`
  },

  /** What there is to say of it past its version, a line each. */
  lines: (seen: RunningSeen): ReadonlyArray<string> => {
    const waiting = told(seen.waiting)
    const refused = told(seen.refused)
    const uncounted = [
      ...new Set(seen.uncounted.map((kind) => OPENED[kind] ?? nounOf(kind)[1])),
    ]
    // Home not reached is every trip out, nothing gone wrong.
    const failed = Object.entries(seen.failures).reduce(
      (sum, [kind, count]) => (kind === "unreachable" ? sum : sum + count),
      0
    )
    const { usedPercent, notKept } = seen.room
    const { leftOut = 0 } = seen
    const off = (seen.off ?? []).flatMap((name) =>
      isPermission(name) ? [ROW_WORDS[name].name] : []
    )
    // Only of what still waits: a day stands until the phone next tries.
    const since = Object.entries(seen.oldest ?? {})
      .filter(([kind]) => (seen.waiting[kind] ?? 0) > 0)
      .map(([, day]) => day)
      .sort()
      .at(0)
    return [
      waiting.total > 0
        ? `Waiting to come home: ${waiting.list}.${since === undefined ? "" : ` The oldest since ${formatDay(since)}.`}`
        : uncounted.length === 0
          ? "Nothing waits to come home."
          : "Nothing it could count waits to come home.",
      ...(refused.total > 0
        ? [`Home didn't take ${refused.list}. Still on the phone.`]
        : []),
      ...(uncounted.length > 0
        ? [`Not counted yet: ${AND.format(uncounted)}.`]
        : []),
      ...(usedPercent === null
        ? ["It couldn't tell how full it is."]
        : usedPercent >= 100
          ? ["The app has no room left on it."]
          : usedPercent >= ROOM_WORTH_SAYING
            ? [`About ${String(usedPercent)}% of the app's room is used.`]
            : []),
      ...(notKept.length > 0
        ? ["It couldn't keep something since the app was opened."]
        : []),
      ...(off.length > 0 ? [`Turned off: ${AND.format(off)}.`] : []),
      ...(failed > 0
        ? [
            `${String(failed)} ${failed === 1 ? "thing has" : "things have"} gone wrong in the app since it began counting.`,
          ]
        : []),
      ...(leftOut > 0
        ? [
            `It told home ${String(leftOut)} more ${leftOut === 1 ? "thing" : "things"} home can't read yet: its app is newer than home.`,
          ]
        : []),
      `This is what it last told home, which last changed ${formatDay(seen.changedOn)}.`,
    ]
  },
} as const
