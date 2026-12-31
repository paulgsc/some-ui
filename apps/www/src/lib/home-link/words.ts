/**
 * Every word a record this phone drains to home shows (LA14, LA15): each
 * lane's mark in the header, its sheet, and Settings' readout of what is
 * kept where and what waits; the clear of finished sessions home holds
 * (`./clear`); the study list's "Let it go" (`./study-let-go`); and
 * Korean's look at the routine's files. Pure, and the one
 * place those words live, so they stay in the person's terms (what is kept
 * where, and what waits) and never the machinery's: no request, status
 * code, address or state name reaches the screen (`__tests__/words.test.ts`).
 */
import { assertNever, counted, listed } from "@some-ui/core-utils"

import type { HomeBlockedReason } from "@/lib/device-backend/native-http/no-answer"
import { dayAndTime } from "@/lib/format"
import { whenSaid } from "@/lib/journey"
import { OFFLINE_SET_WORDS } from "@/lib/session-reflection/policy"
import type { How, Where } from "@/lib/sharing-marks"
import type { Unsendable, VoiceRefusal } from "@/lib/voice-home/model"

import type { ClearEnd } from "./clear"
import type { KeptState } from "./kept-model"
import type { LaneWait } from "./lane-wait"
import type { LaneCounts, LaneId, LaneKind } from "./lanes"
import type { Pairing } from "./model"
import type { RefusedKind } from "./refused-records"
import type { LastRead } from "./routine-model"
import type { Serves } from "./serves-model"
import type { LetGoEnd, LetGoPromise } from "./study-let-go"

/** One row of a lane's sheet: what one kind is called, and one of it. */
type Row = {
  readonly kind: LaneKind
  readonly label: string
  /** What is in it, where its label can't say. */
  readonly what?: string
  /**
   * What is counted as held is only a part of what home has, so the row says
   * no number, and never that none is there.
   */
  readonly isPart?: true
}

/** One lane's own words; `SHEET` holds the ones every lane shares. */
export type LaneWords = {
  /** The mark's spoken name. */
  readonly markLabel: string
  readonly title: string
  readonly rows: ReadonlyArray<Row>
  /** What waits on this phone, counted, as a sentence's start. */
  readonly waits: (n: number) => string
  /** Not paired, with nothing of it on home. */
  readonly phoneOnly: string
  /** Not paired, with some of it on home. */
  readonly partly: string
  /** What never leaves, or stays put. */
  readonly footnote: string
  /** Changes, waiting or refused, that clash with home's record, so not shown (aph). */
  readonly clash: ((n: number) => string) | null
  /** Paired, before home's record has been read since the app opened (aph). */
  readonly unread: string | null
}

const waits =
  (noun: string, many?: string) =>
  (n: number): string =>
    `${counted(n, noun, many)} wait${n === 1 ? "s" : ""}`

const PAIR = "Pair this phone with home in Settings to keep a copy there."

export const WORDS: Readonly<Record<LaneId, LaneWords>> = {
  practice: {
    markLabel: "Where Practice is kept",
    title: "Practice and home",
    rows: [
      {
        kind: "sessions",
        label: "Finished sessions",
      },
      {
        kind: "shelf",
        label: "Kept shelf items",
      },
      {
        kind: "reflections",
        label: "Written reflections",
      },
      {
        kind: "prompts",
        label: "Asks for the next scene",
      },
      {
        kind: "sessionNotes",
        label: "Notes around sessions",
        what: "When a session was stopped and why, how often it was opened and picked up, and your answers to the three quick questions.",
      },
      { kind: "hunches", label: "Hunches from the shop" },
    ],
    waits: waits("item"),
    phoneOnly: `Practice is only on this phone. ${PAIR}`,
    partly:
      "Some of Practice is on home. New sessions stay on this phone until it is paired again.",
    footnote: `Finished sessions, kept items, LeetType sessions and spoken answers, Studio sittings, soundbites, written reflections, asks for the next scene, when you stopped a session, why, and how often you opened and picked it up, and your answers to the three quick questions go to home while the app is open. An ask, and how you said a Studio sitting went, leave this phone once home has them. Once home has had a finished session for a day, it leaves this phone when it's past your newest twenty, and still shows in your list, from home. You can clear the others in Settings. What was noted around one that left leaves this phone too, most of it, once home has it: the newest stays. ${OFFLINE_SET_WORDS}`,
    clash: null,
    unread: null,
  },
  aph: {
    markLabel: "Where aph is kept",
    title: "aph and home",
    rows: [
      {
        kind: "aph",
        label: "Entries and settings",
      },
    ],
    waits: waits("change"),
    phoneOnly: `aph is only on this phone. ${PAIR}`,
    partly:
      "Home holds aph; this phone holds what home hadn't confirmed, until it is paired again.",
    footnote:
      "Home keeps every revision. This phone keeps the settings and what home hasn't confirmed, and sends while aph is open.",
    clash: (n) =>
      `${counted(n, "change")} on this phone ${n === 1 ? "clashes" : "clash"} with home's record and ${n === 1 ? "isn't" : "aren't"} shown.`,
    unread:
      "Until home answers, this shows only what this phone hasn't sent yet.",
  },
  jobs: {
    markLabel: "Where the Jobs record is kept",
    title: "Jobs and home",
    rows: [
      { kind: "jobs", label: "Steps in the record" },
      {
        kind: "jobFiles",
        label: "Decisions and scouts for the morning run",
      },
      {
        kind: "interviewWeeks",
        label: "Interview weeks you said something in",
      },
    ],
    waits: waits("item"),
    phoneOnly: `The Jobs record is only on this phone. ${PAIR}`,
    partly:
      "Some of the Jobs record is on home. New events stay on this phone until it is paired again.",
    footnote:
      "This phone keeps its whole record. Its voice notes go to home too, and its decisions and scouts go to the morning run through home. What you say in an interview week goes to home on its own: the takes, and which questions and reads you answered; what home has at the week's deadline is kept for good. Home's interview weeks come to this phone.",
    clash: null,
    unread: null,
  },
  voice: {
    markLabel: "Where voice notes are kept",
    title: "Voice notes and home",
    rows: [
      {
        kind: "voice",
        label: "Recordings",
        what: "Spoken reflections, soundbites, lens and LeetType takes, Jobs, game, scene and Rust Rounds notes, interview takes and Studio takes.",
      },
      { kind: "ideas", label: "Studio ideas, each sent whole" },
      {
        kind: "episodeNotes",
        label: "Notes left on episodes",
      },
      { kind: "videos", label: "Studio videos for home to make" },
    ],
    waits: waits(
      "voice note, idea, episode note or video",
      "voice notes, ideas, episode notes and videos"
    ),
    phoneOnly: `Voice notes are only on this phone, and in Drive when you share them. ${PAIR}`,
    partly:
      "Some voice notes are on home. New ones stay on this phone until it is paired again.",
    footnote:
      "Home keeps every recording and turns it into text for the morning routines. This phone keeps a note until home has it, even after you let it go here, and then plays it from home.",
    clash: null,
    unread: null,
  },
  "rust-rounds": {
    markLabel: "Where Rust Rounds is kept",
    title: "Rust Rounds and home",
    rows: [
      { kind: "rustWeeks", label: "Weeks you sent" },
      {
        kind: "rustPastes",
        label: "Errors pasted from your code",
      },
      { kind: "rounds", label: "Rounds" },
      {
        kind: "roundLog",
        label: "What you did on the cards, each time you opened them",
      },
      {
        kind: "prompts",
        label: "What you asked the routine for",
      },
      { kind: "workSpans", label: "Stretches of work you timed" },
    ],
    waits: waits("item"),
    phoneOnly: `Rust Rounds is only on this phone, and its rounds have no runs from home. ${PAIR}`,
    partly:
      "Some of Rust Rounds is on home. What you send or paste stays on this phone until it is paired again.",
    footnote:
      "Each week you send goes to home, which keeps it for good: which tickets you answered and when. A week you didn't send by its deadline is kept there as not answered, and the takes you said for it stay on this phone. Each paste of what rustc said, what you did on the cards, and each round you paste go too, and home runs each round's programs through rustc and keeps what it printed. Each time you ask the routine to fold a focus in sooner than Monday, that ask goes home too, and home starts the routine when it is due. What you did on the cards leaves this phone once home has it, and the last of it is kept here to read away from home. This phone keeps its own copy of the rest.",
    clash: null,
    unread: null,
  },
  "app-events": {
    markLabel: "Where the notes of how the app was used are kept",
    title: "How the app was used, and home",
    rows: [
      {
        kind: "endings",
        label: "Notes of how the app was used",
      },
    ],
    waits: waits("note"),
    phoneOnly: `The notes of how the app was used are only on this phone. ${PAIR}`,
    partly:
      "Some notes of how the app was used are on home. New ones stay on this phone until it is paired again.",
    footnote:
      "Each recording leaves a short note: which screen it was on, whether it was kept, stopped or failed, how long the microphone took to open, how long it ran and how loud it got. Never the sound or what you said. What the app offers you leaves one too, as does opening or leaving a practice or a screen: which it was, where, when and how you got there, and whether you took it or passed it over, never what was in it. A note leaves this phone once home has it.",
    clash: null,
    unread: null,
  },
  clock: {
    markLabel: "Where Clock's record is kept",
    title: "Clock and home",
    rows: [
      {
        kind: "clock",
        label: "What you told Clock, and each plan it made",
      },
    ],
    waits: waits("entry", "entries"),
    phoneOnly: `Clock's record is only on this phone. ${PAIR}`,
    partly:
      "Some of Clock's record is on home. What you tell Clock stays on this phone until it is paired again.",
    footnote:
      "Each thing you tell Clock (what you were doing, an hour you skipped and why, a shift or an appointment) and each plan it made for a day goes to home, which keeps it for good. A correction is kept beside what it corrects. This phone keeps its own copy of all of it.",
    clash: null,
    unread: null,
  },
  quickfire: {
    markLabel: "Where your Quickfire picks are kept",
    title: "Quickfire and home",
    rows: [
      {
        kind: "quickfirePicks",
        label: "Your picks",
        isPart: true,
      },
    ],
    waits: waits("pick"),
    phoneOnly: `Quickfire picks you make now stay on this phone. ${PAIR}`,
    partly:
      "Some of your Quickfire picks are on home. New ones stay on this phone until it is paired again.",
    footnote:
      "Each pick you make goes to home, which keeps every one, a changed one beside the one before. It leaves this phone once home has it. What you say about a pick goes with your voice notes.",
    clash: null,
    unread: null,
  },
}

/** `minutes` as a person says how long: whole minutes, or hours past ninety. */
function aboutSaid(minutes: number): string {
  if (minutes <= 1) return "a minute"
  if (minutes < 90) return `${String(minutes)} minutes`
  return counted(Math.round(minutes / 60), "hour")
}

/**
 * Since when the oldest of what waits has, and about how long all of it takes
 * (HERD10, `./lane-wait`), in the mark's sheet: always words, so the line
 * never leaves a gap. `goes`: it can go now, with home there to take it, so a
 * time means something.
 */
export function waitLine(
  wait: LaneWait | null,
  goes: boolean,
  now: Date
): string {
  if (wait === null) return WAIT.none
  const { since, isAll, minutes } = wait
  const said = [
    ...(since === null
      ? []
      : [
          `The oldest ${isAll ? "" : "counted so far "}is from ${whenSaid(since, now)}.`,
        ]),
    ...(minutes === null || !goes
      ? []
      : [`All of it takes about ${aboutSaid(minutes)} with the app open.`]),
  ]
  return said.length === 0 ? WAIT.unknown : said.join(" ")
}

/** What a mark's sheet says of the wait where it gives no date or time. */
export const WAIT = {
  reading: "Checking how long this has waited…",
  sending: "Sending now. What is left is counted again after.",
  unknown: "How long this has waited isn't known.",
  none: "Nothing waits now.",
} as const

/** How a lane stands where what waits can go: not away, turned back or unpaired. */
const GOING: ReadonlySet<How> = new Set(["waiting", "its-turn"])
export const canGoNow = ({ how }: Pick<LaneView, "how">): boolean =>
  how !== null && GOING.has(how)

/** The words every lane's sheet shares. */
export const SHEET = {
  sendNow: "Send now",
  pairFirst: PAIR,
  settings: "Pairing, and what home keeps: Settings, Home",
} as const

/** What Settings says of the voice notes this phone holds and can't send home, if any (LA14). */
export function unsentLines({ gone }: Unsendable): Array<string> {
  if (gone <= 0) return []
  const one = gone === 1
  return [
    `${counted(gone, "voice note")} ${one ? "isn't" : "aren't"} on this phone any more, so ${one ? "it" : "they"} can't go to home.`,
  ]
}

/**
 * The voice notes home will never take, as Settings lists them (GWB23): what
 * each is, when it was recorded, why in the person's terms (home's own words
 * stay off the screen), and what can be done: try again, or delete it where
 * it was recorded. Nothing here deletes.
 */
export const REFUSED = {
  title: "Voice notes home didn't take",
  kinds: {
    reflection: "A reflection",
    jobs: "A Jobs note",
    "jobs-answer": "Why you said no to an employer",
    scene: "An ask for the next scene",
    game: "A game bite",
    studio: "A Studio recording",
    soundbite: "A soundbite",
    lens: "A grammar line read aloud",
    leetype: "A LeetType answer",
    "rust-round": "A Rust Rounds answer",
    interview: "An interview answer",
    hunch: "A hunch",
    quickfire: "A Quickfire recording",
    day: "Your day, said for Clock",
  },
  /** A refusal an earlier build kept, without the note it was. */
  unknownKind: "A voice note",
  because: {
    gone: "its copy for home wasn't on this phone.",
    "too-long": "it's longer than home keeps.",
    "other-recording": "home keeps another recording under its name.",
    fields: "home couldn't read what it's about.",
  },
  /** The same, naming what home couldn't read (`fieldsRefused`). */
  fieldsNamed: (what: ReadonlyArray<string>): string =>
    `home couldn't read ${what.join(" or ")}.`,
  /** Each thing a note says of itself, by home's name for it (`why`). */
  fields: {
    of: "what kind of recording it is",
    ref: "what it was recorded for",
    at: "when it was recorded",
    contentType: "its kind of sound file",
    how: "how it was said",
    scenario: "which moment it's about",
    seq: "the number of the offer that was on screen",
    strip: "the score that was on screen",
    context: "the detail that was on screen",
    watching: "whether you were watching",
    started: "when you started talking",
    offset: "how far this phone's clock is from home's",
    mode: "how much the screen was set to show",
    catalog: "which list of moments it's from",
    unit: "which unit it's about",
    unitSide: "which team it's about",
    tz: "this phone's time zone",
  },
  /** An earlier build's refusal, or a kind this build doesn't know. */
  unknownBecause: "home didn't take it.",
  /** Said over any screen, once for each, until put away (VO4). */
  notice: (n: number): string =>
    `Home didn't take ${counted(n, "recording")}. ${n === 1 ? "It stays" : "They stay"} on this phone.`,
  /** The notice's way to them. */
  see: (n: number): string => (n === 1 ? "See it" : "See them"),
  tryAgain: "Try again",
  /** Tried again: it goes with the next send, copied or straight from where it was recorded. */
  retrying: "Goes again with the next send.",
  remove:
    "Each stays listed here. To remove a recording for good, delete it where you recorded it.",
} as const

const countedKind = (
  n: number,
  [one, many]: readonly [one: string, many?: string]
): string => counted(n, one, many)

/** What home didn't take that isn't a recording, said once for each (RFA1). */
export const REFUSED_RECORDS = {
  kinds: {
    shelf: ["kept item"],
    ideas: ["Studio idea"],
    episodeNotes: ["note on an episode", "notes on episodes"],
    videos: ["Studio video"],
    spans: ["stretch of work", "stretches of work"],
    jobs: ["entry in your Jobs record", "entries in your Jobs record"],
    sessionNotes: ["note around a session", "notes around sessions"],
    hunches: ["hunch from the shop", "hunches from the shop"],
    appEvents: [
      "note of how the app was used",
      "notes of how the app was used",
    ],
    rustWeeks: ["Rust week you sent", "Rust weeks you sent"],
    interviewWeeks: ["interview week you sent", "interview weeks you sent"],
  } satisfies Record<RefusedKind, readonly [one: string, many?: string]>,
  notice: (of: ReadonlyArray<readonly [RefusedKind, number]>): string => {
    const what = of.map(([kind, n]) =>
      countedKind(n, REFUSED_RECORDS.kinds[kind])
    )
    const n = of.reduce((sum, [, each]) => sum + each, 0)
    return `Home didn't take ${listed(what)}. ${n === 1 ? "It stays" : "They stay"} on this phone.`
  },
  /** The notice's way to what this phone keeps on home. */
  see: "See what home has",
} as const

const FIELD_WORDS: ReadonlyMap<string, string> = new Map(
  Object.entries(REFUSED.fields)
)

/**
 * What home couldn't read of a note it refused for its fields, from home's
 * own reason (`why`, "<field> <what is wrong>; …"), in the person's terms;
 * one this build has no words for is left out.
 */
const fieldsRefused = ({ why }: VoiceRefusal): ReadonlyArray<string> => [
  ...new Set(
    why.split("; ").flatMap((each) => {
      const words = FIELD_WORDS.get(each.split(" ")[0] ?? "")
      return words === undefined ? [] : [words]
    })
  ),
]

/** Why home didn't take a note, in the person's terms. */
export function refusedWhy(refusal: VoiceRefusal): string {
  const what = refusal.because === "fields" ? fieldsRefused(refusal) : []
  if (what.length > 0) return REFUSED.fieldsNamed(what)
  return refusal.because === undefined
    ? REFUSED.unknownBecause
    : REFUSED.because[refusal.because]
}

/** One refused note's line: what it is, when it was recorded, and why. */
export function refusedLine(refusal: VoiceRefusal): string {
  const what =
    refusal.note === undefined
      ? REFUSED.unknownKind
      : REFUSED.kinds[refusal.note.of]
  const at = Date.parse(refusal.note?.at ?? "")
  const when = Number.isNaN(at) ? "" : ` recorded ${dayAndTime(at)}`
  return `${what}${when}: ${refusedWhy(refusal)}`
}

/** Settings' Home server block, once paired: what home is, and when things go. The kinds are `./kinds`', and what doesn't go is `KEPT_ON_HOME.never`. */
export const HOME_BLOCK = {
  lead: "Home is where your record is kept. What this phone keeps goes there on its own while the app is open, and what Clock senses even while it's closed; aph goes while it is open, and a Studio idea once you send it. Rust Rounds also brings home's rounds and their runs here. Nothing leaves this phone until home has read it back. Dragging a page down from its top sends what waits and checks home again. This phone also tells home its version of the app and how it is running, in names and numbers only: what waits, what home didn't take, what this phone couldn't count or keep, how full it is, which permissions are off and how often something went wrong.",
} as const

/** The ways from Settings to pages of home's web app: Cooking (C1163) and Dashboards (#4562). */
export const HOME_WEB = {
  cooking: {
    path: "/cooking",
    link: "What Claude is working on",
    note: "Opens the Cooking page of home's web app in your browser.",
  },
  dashboards: {
    path: "/dashboards",
    link: "Home's dashboards",
    note: "Opens the Dashboards page of home's web app in your browser, on the home network.",
  },
  /** From Practice's menu (RR46, #4684), whose entry has no room for a note. */
  readings: {
    path: "/readings",
    link: "Readings",
  },
} as const

/** What a drag down names when this phone couldn't get in step with home (PULL3). */
export const PULL_HOME = { what: "home" } as const

/** Settings' readout of what this phone keeps on home, and what waits. */
export const KEPT_ON_HOME = {
  title: "What this phone keeps on home",
  lead: "What home has, it keeps.",
  names: {
    practice: "Practice",
    aph: "aph",
    jobs: "The Jobs record",
    voice: "Voice notes",
    "rust-rounds": "Rust Rounds",
    "app-events": "How the app was used",
    clock: "Clock",
    quickfire: "Quickfire",
  } satisfies Record<LaneId, string>,
  neverTitle: "What doesn't go to home",
  never: [
    {
      label: "Lessons and dramas home publishes",
      text: "Come from home when you ask for them. Nothing goes the other way.",
    },
    {
      label: "What you set in Settings, and your profile",
      text: "Stay on this phone.",
    },
  ],
  /** What to open for each record: its wing's own name. */
  opens: {
    practice: "Practice",
    aph: "aph",
    jobs: "Jobs",
    voice: "Settings",
    "rust-rounds": "Rust Rounds",
    "app-events": "Settings",
    clock: "Clock",
    quickfire: "Practice",
  } satisfies Record<LaneId, string>,
} as const

const sessions = (n: number): string => counted(n, "finished session")

/** Settings' clear of finished sessions home holds (`./clear`). */
export const CLEAR = {
  button: "Clear finished sessions home holds...",
  /** The first press's question, given how many would be asked about and the host. */
  question: (n: number, host: string): string =>
    `Clear ${sessions(n)} from this phone? Each is asked about first, and only one ${host} holds exactly as this phone does leaves. The rest stay.`,
  yes: "Clear them",
  no: "Keep them",
  nothing: "No finished session to clear.",
  /** How a clear ended, given the host. */
  ended: (end: ClearEnd, host: string): string => {
    switch (end.kind) {
      case "cleared": {
        const left =
          end.freed === 0
            ? "Nothing left this phone"
            : `Cleared ${sessions(end.freed)} from this phone`
        return end.kept === 0
          ? `${left}.`
          : `${left}. ${counted(end.kept, "stays", "stay")} here: ${host} doesn't hold ${end.kept === 1 ? "it" : "them"} as ${end.kept === 1 ? "it is" : "they are"} yet.`
      }
      case "nothing": {
        return CLEAR.nothing
      }
      case "unreachable": {
        return `Couldn't reach ${host}. Are you on the home network? Nothing left this phone.`
      }
      case "forgotten": {
        return `${host} no longer knows this phone: pair again from Settings, Home. Nothing left this phone.`
      }
      case "busy": {
        return "Home is busy right now. Try again in a minute; nothing left this phone."
      }
      case "stopped": {
        return "Stopped. Nothing left this phone."
      }
      case "not-cleared": {
        return "Home holds them, but this phone couldn't clear them. Try again."
      }
      default: {
        return assertNever(end)
      }
    }
  },
} as const

/**
 * The study list's "Let it go" (`./study-let-go`): its confirm, given what
 * it promises, and how it ended, given the host ("home" while the pairing
 * is unsure). Said in the session's own row. `room` is the phone-full
 * offer's ask of the same let-go (PF1), whose ends are these too.
 */
export const LET_GO = {
  title: "Let this session go?",
  confirm: "Let it go",
  /** The confirm's line, given the session's name. */
  question: (name: string, promise: LetGoPromise, host: string): string =>
    promise === "home"
      ? `"${name}" leaves this phone, and ${host} keeps it. If ${host} can't, it stays here.`
      : `"${name}" leaves this phone, and can't be brought back.`,
  /** The confirm's line for one home alone has, which this phone only lists. */
  offList: (name: string, host: string): string =>
    `"${name}" leaves this phone's list. Nothing is deleted on ${host}, which had it when it last answered.`,
  /** The phone-full offer of the oldest finished session. */
  room: {
    /** The save that didn't fit, said first. */
    full: "Phone full. Not saved.",
    /** With no session to offer: its key is the page that makes room (KEY1). */
    make: "Make room on this phone, then try again.",
    /**
     * Its ask, given the session's name and the day it was finished. The
     * host never opens a sentence: it may be the word "home".
     */
    question: (
      name: string,
      finished: string,
      promise: LetGoPromise,
      host: string
    ): string =>
      promise === "home"
        ? `Remove “${name}” (finished ${finished}) to make room? It leaves this phone, and ${host} keeps it. If ${host} can't, it stays here.`
        : `Remove “${name}” (finished ${finished}) to make room? It leaves this phone, and can't be brought back.`,
    confirm: "Remove it",
    working: "Removing...",
  },
  working: (host: string): string => `Keeping it on ${host}...`,
  /** The way out while it goes (WT1, C2456): stop, and it stays here. */
  keepHere: "Keep it here",
  ended: (end: LetGoEnd, host: string): string => {
    const stays = "it stays on this phone"
    switch (end.kind) {
      case "kept-home": {
        return `Gone from this phone. ${host} keeps it.`
      }
      case "off-list": {
        return `Off this phone's list. Nothing was deleted on ${host}, which had it when it last answered.`
      }
      case "still-listed": {
        return "This phone is full, so it's still here, on this phone's list. Make room, then try again."
      }
      case "deleted": {
        return "Gone from this phone."
      }
      case "missing": {
        return "It's no longer on this phone."
      }
      case "not-held": {
        return `${host} doesn't hold it as it is here yet, so ${stays}.`
      }
      case "changed": {
        return `It changed while ${host} was checking, so ${stays}. Try again.`
      }
      case "unreachable": {
        return `Couldn't reach ${host}. Are you on the home network? It stays on this phone.`
      }
      case "forgotten": {
        return `${host} no longer knows this phone: pair again from Settings, Home. It stays on this phone.`
      }
      case "busy": {
        return `${host} is busy just now. Try again in a minute; ${stays}.`
      }
      case "phone-busy": {
        return `This phone is busy sending to ${host}. Try again in a minute; ${stays}.`
      }
      case "stopped": {
        return "Stopped. It stays on this phone."
      }
      case "refused": {
        return `${host} didn't take it, so ${stays}.`
      }
      case "unpaired": {
        return "This phone isn't paired with home right now, so it stays here. Pair it in Settings, or try again."
      }
      case "unreadable": {
        return "This phone couldn't read its pairing with home just now, so it stays here. Try again."
      }
      case "not-let-go": {
        return end.held
          ? `${host} keeps it, and it's still here: this phone couldn't let it go. Try again.`
          : "This phone couldn't let it go. It's still here; try again."
      }
      default: {
        return assertNever(end)
      }
    }
  },
} as const

export type LaneFacts = LaneCounts & {
  /** Whether the phone is paired with home, so the lane drains; `reading` while it reads its own record of that (PO1). */
  pairing: Pairing["kind"]
  run: KeptState
  /** Whether home works with this version of the app (`./serves-model`). */
  serves: Serves | null
  /** Away from home since `since` (AW1, `./away`), read at `now`; null at home. */
  away: { readonly since: number; readonly now: number } | null
  /** Why the last request couldn't reach home, if the phone can name it (NA1). */
  blocked: HomeBlockedReason | null
}

/**
 * Why the phone couldn't reach home, though home may be right there (NA1,
 * #3099): never "away", since the phone may well be at home. A name only
 * says what the phone knows: its lookup found no address. It never guesses
 * why (#3411: the router answered the name, other apps on the phone found
 * it, and this phone's lookups still failed).
 */
export const BLOCKED_LINE: Readonly<Record<HomeBlockedReason, string>> = {
  name: "This phone couldn't look up home's name on this network, though home may be fine. It tries again on its own.",
  trust: "This phone doesn't trust home's certificate.",
  door: "Home's address answers, but home itself isn't answering just now. It may be restarting, as it does to update. This phone tries again on its own.",
  // NA2 (#3411): Android says it keeps this app off the network; the
  // phone's own settings for the app decide that, so they are named.
  held: "This phone isn't letting this app go online just now. The phone's settings for this app (mobile data, Wi-Fi, battery) decide that.",
}

/** One kind of a lane's record, as its row says it. */
export type LaneRow = {
  readonly kind: LaneKind
  readonly label: string
  /** How many are on home, or where it is kept when that isn't counted. */
  readonly value: string
  /** What that says: some on home, none yet, this phone alone, or not read yet. */
  readonly on: "home" | "none" | "phone" | "unread"
  /** How many home didn't take, still on this phone. */
  readonly refused: number
  /** Said under it: what is in it, where new ones stay, how many didn't go. */
  readonly more: ReadonlyArray<string>
}

export type LaneView = {
  where: Where
  /** How the last exchange went; null when there is none to tell. */
  how: How | null
  /** Beside the mark. */
  word: string
  /** What the sheet says first, and the mark's spoken label. */
  line: string
  rows: Array<LaneRow>
  /** Said under the rows. */
  notes: Array<string>
}

/** What a row says when `held` is a part of what home has (`isPart`). */
function partOnHome(
  { pairing }: LaneFacts,
  held: number
): Pick<LaneRow, "value" | "on"> {
  if (pairing !== "unpaired") return { value: "Kept on home", on: "home" }
  return held > 0
    ? { value: "Some on home", on: "home" }
    : { value: "New ones stay here", on: "phone" }
}

/** How many of `row` are on home, as far as `facts` can say. */
function onHome(row: Row, facts: LaneFacts): Pick<LaneRow, "value" | "on"> {
  // Before any count: which of them home holds is kept under the pairing.
  if (facts.pairing === "reading") return { value: "Checking", on: "unread" }
  const held = facts.held[row.kind]
  if (row.isPart) return partOnHome(facts, held ?? 0)
  if (held !== undefined && held > 0)
    return { value: `${String(held)} on home`, on: "home" }
  if (facts.pairing === "unpaired")
    return { value: "Only on this phone", on: "phone" }
  return held === undefined
    ? { value: "Kept on home", on: "home" }
    : { value: "None on home yet", on: "none" }
}

function rowOf(row: Row, facts: LaneFacts): LaneRow {
  const refused = facts.refused[row.kind] ?? 0
  const said = onHome(row, facts)
  return {
    kind: row.kind,
    label: row.label,
    ...said,
    refused,
    more: [
      ...(row.what === undefined ? [] : [row.what]),
      ...(facts.pairing !== "paired" && said.on === "home"
        ? ["New ones stay on this phone."]
        : []),
      ...(refused > 0 ? [`Home didn't take ${String(refused)}.`] : []),
    ],
  }
}

/**
 * How a lane is kept, in `words`, from `facts`.
 *
 * **UTD1 (promise): a record is said to be up to date only once home has
 * answered for it.**
 * - _Claim:_ `laneView` gives the mark `current`, and the words "Up to date",
 *   only where the lane's last run ended `synced`, with nothing waiting and
 *   nothing refused.
 * - _Family:_ every way a run ends (`KeptRun`), or none yet × what waits ×
 *   what home refused × which lane.
 * - _Proof:_ `__tests__/words.test.ts` runs every such state of every lane;
 *   the last switch is exhaustive over `KeptRun`, so a new ending doesn't
 *   compile without its words.
 * - _Tolerance:_ it is up to date as of that run: what another phone sent
 *   home since isn't known here.
 */
export function laneView(words: LaneWords, facts: LaneFacts): LaneView {
  const rows = words.rows.map((row) => rowOf(row, facts))
  const notes = [
    ...(facts.pairing === "paired" && facts.hidden > 0 && words.clash
      ? [words.clash(facts.hidden)]
      : []),
    ...(facts.pairing === "paired" &&
    !facts.pulled &&
    words.unread &&
    facts.run.last?.kind !== "synced"
      ? [words.unread]
      : []),
  ]
  const show = (
    where: Where,
    how: How | null,
    word: string,
    line: string
  ): LaneView => ({
    where,
    how,
    word,
    line,
    rows,
    notes,
  })

  if (facts.pairing === "reading") {
    return show("checking", null, "Checking", "Checking where this is kept.")
  }
  if (facts.pairing !== "paired") {
    const some = Object.values(facts.held).some((n) => n > 0)
    return some
      ? show("partly", null, "Partly on home", words.partly)
      : show(
          "phone",
          null,
          words.rows.some(({ isPart }) => isPart) ? "Not paired" : "Phone only",
          words.phoneOnly
        )
  }

  const later =
    facts.waiting > 0
      ? ` ${words.waits(facts.waiting)} on this phone and go${facts.waiting === 1 ? "es" : ""} next time.`
      : ""
  if (facts.run.running) {
    return show("kept", "sending", "Sending", "Sending to home.")
  }

  const last = facts.run.last
  if (last?.kind === "forgotten") {
    return show(
      "kept",
      "forgotten",
      "Pair again",
      "Home no longer knows this phone. Pair it again in Settings."
    )
  }
  if (last?.kind === "unpaired") {
    return show(
      "kept",
      "unpaired",
      "Not paired",
      `This phone isn't paired with home now. Pair it in Settings.${later}`
    )
  }
  // Before how the last send went, no answer included (home restarts as it
  // updates): nothing goes properly until home works with this version
  // (#2843). After pairing again, which is the person's own step whatever
  // home runs.
  if (facts.serves === "updating") {
    return show(
      "kept",
      "updating",
      "Home updating",
      `Home is updating to work with this version of the app.${later}`
    )
  }
  if (facts.serves === "not-yet") {
    return show(
      "kept",
      "not-yet",
      "Not yet",
      `Home can't work with this version of the app yet.${later}`
    )
  }
  if (facts.serves === "too-old") {
    return show(
      "kept",
      "too-old",
      "Update the app",
      `This app is older than home. Install the newest version.${later}`
    )
  }
  if (last?.kind === "unreachable") {
    // Stopped by a name or a certificate the phone can name (NA1): said as
    // itself, never as away, though the link holds it as one.
    if (facts.blocked !== null) {
      return show(
        "kept",
        "blocked",
        "Can't reach",
        `${BLOCKED_LINE[facts.blocked]}${later}`
      )
    }
    if (facts.away !== null) {
      const since = whenSaid(
        new Date(facts.away.since).toISOString(),
        new Date(facts.away.now)
      )
      return show(
        "kept",
        "no-answer",
        "Away",
        `Away from home since ${since}.${later}`
      )
    }
    return show("kept", "no-answer", "No answer", `Home didn't answer.${later}`)
  }
  if (last?.kind === "failed") {
    if (last.why === "busy") {
      return show(
        "kept",
        "busy",
        "Home busy",
        `Home is busy right now.${later}`
      )
    }
    if (last.why === "full") {
      return show(
        "kept",
        "full",
        "Shelf full",
        "Home's shelf is full, so some kept items didn't fit."
      )
    }
    if (last.why === "name-taken") {
      return show(
        "kept",
        "refused",
        "Not all taken",
        "Your other phone keeps something else under the same name, so what this phone kept there stays here."
      )
    }
    if (last.why === "refused") {
      return show(
        "kept",
        "refused",
        "Not all taken",
        "Home didn't take some of it."
      )
    }
    if (last.why === "fault") {
      return show(
        "kept",
        "fault",
        "Didn't go",
        `Something on this phone went wrong.${later}`
      )
    }
    return show(
      "kept",
      "failed",
      "Didn't go",
      `Something went wrong sending to home.${later}`
    )
  }
  if (facts.waiting > 0) {
    return show(
      "kept",
      "waiting",
      `${facts.waiting} waiting`,
      `${words.waits(facts.waiting)} on this phone. ${facts.waiting === 1 ? "It goes" : "They go"} to home while the app is open.`
    )
  }
  // Never all clear over what the lane counts as refused (WOR1). The header
  // warns only as a run ends so, not each time this is read.
  const refused = Object.values(facts.refused).reduce((sum, n) => sum + n, 0)
  if (refused > 0) {
    return show(
      "kept",
      "refused",
      "Not all taken",
      `Kept on home, but home didn't take ${String(refused)}.`
    )
  }
  if (last === null) {
    return show("kept", null, "Kept on home", "Kept on home.")
  }
  // What is left once every trouble has been said: up to date only after home
  // answered (UTD1), so a new way for a run to end needs its own words here.
  switch (last.kind) {
    case "synced": {
      return show("kept", "current", "On home", "Kept on home. Up to date.")
    }
    case "busy": {
      return show(
        "kept",
        "its-turn",
        "Waiting its turn",
        "Waiting its turn. This phone and home go through one record at a time."
      )
    }
    case "stopped": {
      return show(
        "kept",
        "its-turn",
        "Not finished",
        "Stopped part way. It goes on while the app is open."
      )
    }
    default: {
      return assertNever(last)
    }
  }
}

/**
 * Korean's look at what the reflections routine left on home: Settings'
 * readout of it, and how the last look went.
 */
export const ROUTINE_LOOK = {
  title: "From the routine",
  lead: "Korean lists the word sets and dramas the routine leaves on home, and tells home which you open, by name, so the routine keeps three ready.",
  /** How the last look went, given when. */
  last: {
    read: (when: string): string => `Last looked at home ${when}.`,
    busy: (when: string): string =>
      `Home was busy when Korean last looked, ${when}.`,
    unreachable: (when: string): string =>
      `Home didn't answer when Korean last looked, ${when}.`,
    forgotten: (when: string): string =>
      `Home no longer knows this phone (${when}). Pair it again.`,
    failed: (when: string): string =>
      `Something went wrong when Korean last looked, ${when}.`,
  } satisfies Record<LastRead["kind"], (when: string) => string>,
  notYet: "Korean looks the next time its list opens on this phone.",
} as const

/** What Settings says of the last look, or that none was made yet. */
export function lastLook(
  last: LastRead | null,
  when: (t: number) => string = dayAndTime
): string {
  return last === null
    ? ROUTINE_LOOK.notYet
    : ROUTINE_LOOK.last[last.kind](when(last.at))
}
