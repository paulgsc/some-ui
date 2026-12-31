/**
 * Rust Rounds' ports on the phone (`@some-ui/rust-rounds`, #2235): its kept
 * records in this device's storage, its voice notes on a takes desk of their
 * own (`lib/takes-desk`), the clipboard, the clock and the page. Nothing here
 * reaches the network: every card plays from what is on the phone.
 * Phone-only (`build.paths.ts`).
 *
 * The voice notes are taken on the take pattern (`patternDesk`), each named
 * by id in the log; a Redo's earlier note and one set aside stay too. Each
 * goes home as a voice note said for `rust-round` (RR6, #2237), through the
 * voice lane (`lib/home-link/voice-copy`), named as `homeRef` says
 * (`rustRoundRef`); Let go owes home its set-aside mark. Once home holds a
 * note, its audio leaves this phone and the note stays listed (LG1,
 * `lib/home-link/voice-let-go`), which makes room; it plays from home after
 * (`lib/home-link/voice-audio`), as a refine card's earlier note does. The
 * desk has no count of its own: only the device's measured room
 * (`withRoom`) refuses a note, which the session then says, never letting
 * one go before home holds it.
 */
import type { RustAskBody } from "@some-ui/core-utils"
import { createListeners } from "@some-ui/core-utils"
import { engage } from "@some-ui/engagement"
import type {
  EventAtHome,
  HomeWork,
  NotesPort,
  OpenSpan,
  RoundsStore,
  RustRoundsPorts,
  RustWeekPorts,
  WeeksStore,
  WorkPorts,
} from "@some-ui/rust-rounds"
import {
  createWorkTracker,
  currentWeek,
  homeRef,
  keptRounds,
  keptWeeks,
  roundAsks,
  settleFoundAgain,
  takeOf,
  waitsOnServed,
  weekBefore,
  WEEK_TAKES_KEY,
  workSpans,
} from "@some-ui/rust-rounds"
import { SERVER_CONTRACT_EPOCH } from "@some-ui/server-routes"
import { audioPlayer, ONE_TAKE, onPageVisibility } from "@some-ui/voice-capture"

import { copyText } from "@/lib/clipboard"
import { bandPace } from "@/lib/interview-week/store"
import type { PatternDesk } from "@/lib/takes-desk"
import { patternDesk } from "@/lib/takes-desk"
import type { DeskShape } from "@/lib/takes-desk/pattern"
import { browserLocalStorage } from "@/lib/tenant/storage"

export type { Take as RustRoundTake } from "@/lib/takes-desk"

/** A note runs up to a minute (#2235: "up to 60 s"). */
const NOTE_MAX_MS = 60_000

const desk = patternDesk({
  key: "some-ui:rust-rounds.notes",
  screen: "rust-rounds.note",
  from: "rust-round",
  dbName: "some-ui.rust-rounds-notes",
  // No count of its own: only the device's room refuses a note.
  limits: { max: Number.POSITIVE_INFINITY, maxMs: NOTE_MAX_MS },
})

export const WEEK_SHAPE: DeskShape = {
  ...ONE_TAKE,
  send: "on-confirm",
  // A pasted error names its note as it is kept, and never after.
  mayComeLate: (line) => takeOf(line)?.kind !== "paste",
}

/**
 * A week's takes (RR13): one per ticket, each waiting on this phone until
 * the week is sent (`send: "on-confirm"`), then going home as a Rust Rounds
 * voice note named by its line, `<week>:<ticket>` (`lib/home-link/voice-out`).
 * Up to three minutes a take, under home's ceiling for a note. No count of
 * its own, as the notes' desk: only the device's room refuses a take. A
 * take here is let go only by the week's Delete, Redo or clean-up before
 * Send, for good, and only while it waits; the clean-up sets aside, with its
 * mark owed, one a start brought back instead (C2929). Once home holds a
 * take, its audio leaves this phone, the take staying listed and playing from
 * home after (LG1, `lib/home-link/voice-let-go`).
 */
const weekDesk = patternDesk({
  key: WEEK_TAKES_KEY,
  screen: "rust-rounds.week",
  from: "rust-round",
  dbName: "some-ui.rust-week-takes",
  limits: { max: Number.POSITIVE_INFINITY, maxMs: 180_000 },
  shape: WEEK_SHAPE,
})

/**
 * Finishes letting go of audio cut short (SWP1), lets go of a take without
 * any, and sends home those of a week a start brought back that no screen
 * reaches (`settleFoundAgain`, C3019), once that start has read them.
 */
export function sweepRustRoundsNotes(): void {
  desk.sweep()
  weekDesk.sweep()
  weekDesk.whenRead((read) => {
    if (read)
      settleFoundAgain(
        weekDesk.phone(),
        phoneWeeks().held().weeks,
        browserLocalStorage,
        Date.now()
      )
  })
}

/** The week's desk, for the copy home (`lib/home-link/voice-copy`). */
export const rustWeekDesk = weekDesk

/** The desk, for the copy home (`lib/home-link/voice-copy`). */
export const rustRoundsDesk = desk

/**
 * What home is told each note was said on (`homeRef`), read against the
 * rounds this phone holds now, so a refine card names the note it brings
 * back. Read once per look; null while a note can't be named truly (home
 * doesn't hold its round as played here, or its card isn't among the
 * rounds read) or for a line no card makes, and the note waits on this
 * phone.
 */
export function rustRoundRef(): (line: string) => string | null {
  const { held } = keptRounds(browserLocalStorage).open()
  return (line) => homeRef(line, held)
}

/**
 * A desk as the session's microphone: its take pattern and the notes it
 * keeps. The phone's is `desk`; tests give theirs over the simulated
 * microphone.
 */
export function notesPort(
  on: Pick<PatternDesk, "phone" | "keptOn" | "whenRead">
): NotesPort {
  const { pattern, takes } = on.phone()
  return { pattern, takes, keptOn: on.keptOn, whenRead: on.whenRead }
}

let rounds: RoundsStore | null = null

/**
 * What plays, kept in this device's storage, for the exchange with home
 * (`lib/home-link/rust-rounds`, RR4b): one per page load. The session makes
 * its own over the same storage on each mount, and each hears the other's
 * writes (`subscribe`).
 */
export function phoneRounds(): RoundsStore {
  rounds ??= keptRounds(browserLocalStorage)
  return rounds
}

let weeks: WeeksStore | null = null

/**
 * The weeks this phone holds (RR13), kept in this device's storage, which
 * the reads of home fill (`lib/home-link/rust-reads`) and the week's
 * screens read: one per page load.
 */
export function phoneWeeks(): WeeksStore {
  weeks ??= keptWeeks(browserLocalStorage)
  return weeks
}

/**
 * The contract epoch from which home keeps a take per speak-to point (RR24,
 * paulgsc/some-ui#3248): `<week>:<ticket>:<n>` notes and a week sent with
 * `point`s. A home before it refuses both, and a note refused is never sent
 * again, so a build records per point only once its route snapshot says
 * home serves this epoch: this build asks home for its own epoch
 * (`home-link/serves`) and is served only by a home at least as new.
 */
const POINT_TAKES_EPOCH = 20

/**
 * Whether a week's take may go only to a home that serves this build
 * (`waitsOnServed`, C2551): one point's (RR24), an opening answer's
 * (#3269), one of what's in the way (RR33) or a reflection on a reading
 * (RR40), whose `ref` an older home refuses. A whole ticket's take and a paste's note go to any home.
 */
export function waitsOnHome(line: string): boolean {
  const of = takeOf(line)
  return of !== null && waitsOnServed(of)
}

/** Whether this build records a take per point: its snapshot's epoch is new enough. */
// Widened from the snapshot's literal, which moves with each sync.
const SNAPSHOT_EPOCH: number = SERVER_CONTRACT_EPOCH
const RECORDS_PER_POINT = SNAPSHOT_EPOCH >= POINT_TAKES_EPOCH

/**
 * The contract epoch from which home keeps the decision at each fork with
 * a week sent (RR29, paulgsc/some-ui#3257): `verdicts`, each named
 * `<week>:<ticket>:<n>:verdict`. A home before it refuses a send that
 * carries them, so a build sends them only once its route snapshot says
 * home serves this epoch, and a send holding them waits on the phone until
 * home says it serves this build (`lib/kept-home`).
 */
const VERDICTS_EPOCH = 24

/** Whether this build sends the decisions: its snapshot's epoch is new enough. */
const SENDS_VERDICTS = SNAPSHOT_EPOCH >= VERDICTS_EPOCH

/**
 * The contract epoch from which home keeps the takes of the essay's opening
 * (#3269, C736): notes named `<week>:opening:<n>` and a week sent with
 * `opening`. A home before it refuses both (422), so a build reads and
 * records the opening only once its route snapshot says home serves this
 * epoch, and its takes and a send holding them wait on the phone until home
 * says it serves this build (`lib/home-link/voice-candidates`, `lib/kept-home`).
 */
const OPENING_EPOCH = 25

/** Whether this build reads and records the opening: its snapshot's epoch is new enough. */
const RECORDS_OPENING = SNAPSHOT_EPOCH >= OPENING_EPOCH

/**
 * The contract epoch from which home keeps a take of what's in the way at
 * a step (RR33, #4055, C2551): notes named `<week>:<ticket>:<step>:friction`,
 * listed in the week's record for the routine. A home before it refuses
 * the note's `ref`, so a build offers one only once its route snapshot says
 * home serves this epoch, and the take waits on the phone until home says
 * it serves this build (`lib/home-link/voice-candidates`).
 */
const FRICTION_EPOCH = 41

/** Whether this build offers a take of what's in the way: its snapshot's epoch is new enough. */
const RECORDS_FRICTION = SNAPSHOT_EPOCH >= FRICTION_EPOCH

/**
 * The contract epoch from which home keeps a focus said on the week and the
 * ask that folds it in (RR34, #4056; paulgsc/server#1584): notes named
 * `<week>:FOCUS:<at>`, and `PUT /routine/prompts/:stamp`. A home
 * before it refuses both, so a build offers a focus only once its route
 * snapshot says home serves this epoch, and the take and the ask wait on
 * the phone until home says it serves this build
 * (`lib/home-link/voice-candidates`, `@some-ui/rust-rounds`' `keptGoing`).
 */
const FOCUS_EPOCH = 42

/** Whether this build offers a focus: its snapshot's epoch is new enough. */
const RECORDS_FOCUS = SNAPSHOT_EPOCH >= FOCUS_EPOCH

/**
 * The contract epoch from which home keeps the hand-offs to a chat with a
 * week sent (RR35, paulgsc/some-ui#4057, C2581; paulgsc/server#1587): `handOffs`, each a ticket
 * copied for a chat and what it came back with. A home before it refuses a
 * send that carries them, so a build offers "Work it through with any
 * model" only once its route snapshot says home serves this epoch, and a
 * send holding them waits on the phone until home says it serves this
 * build (`lib/kept-home`).
 */
const HAND_OFFS_EPOCH = 43

/** Whether this build offers the copy for any chat: its snapshot's epoch is new enough. */
const OFFERS_HAND_OFFS = SNAPSHOT_EPOCH >= HAND_OFFS_EPOCH

/**
 * The contract epoch from which home keeps a reflection said on a reading
 * (RR40, #4156; paulgsc/server#1639): notes named
 * `<week>:<ticket>:reading:<n>:<at>`, listed in the week's record. A home
 * before it refuses the note's `ref`, so a build offers one only once its
 * route snapshot says home serves this epoch, and the take waits on the
 * phone until home says it serves this build (`lib/home-link/voice-candidates`).
 */
const REFLECTIONS_EPOCH = 44

/** Whether this build offers a reflection on a reading: its snapshot's epoch is new enough. */
const RECORDS_REFLECTIONS = SNAPSHOT_EPOCH >= REFLECTIONS_EPOCH

/**
 * The contract epoch from which home takes an ask for a reply to a
 * reflection and serves the routine's replies (RR40, #4156;
 * paulgsc/server#1643): an ask of kind `reading`, and
 * `GET /rust-weeks/:id/replies`. A home before it refuses the ask, so a
 * build asks for one only once its route snapshot says home serves this
 * epoch, and the ask waits on the phone until home says it serves this build
 * (`@some-ui/rust-rounds`' `keptGoing`).
 */
const REPLIES_EPOCH = 45

/** Whether this build asks for replies: its snapshot's epoch is new enough. */
const ASKS_REPLIES = SNAPSHOT_EPOCH >= REPLIES_EPOCH

/**
 * The week's ports (RR13), with the week open now among those this phone
 * holds, or null while it holds none; `home` and `heard` are handed in by
 * the route, which may reach home and, for a week's published readings
 * (`./readings`), the web.
 */
export function phoneRustWeekPorts(
  reach: Pick<
    RustWeekPorts,
    | "home"
    | "heard"
    | "homeHolds"
    | "onHomeHolds"
    | "work"
    | "homeRecord"
    | "homeAudio"
    | "askReadings"
    | "askReplies"
  > &
    // Never left out: a page that says so and tells no one leaves it counted (WL1).
    Required<Pick<RustWeekPorts, "onLate">>
): RustWeekPorts | null {
  const { weeks: held } = phoneWeeks().held()
  const week = currentWeek(held, Date.now())
  const { askReplies, ...others } = reach
  return week === null
    ? null
    : {
        ...others,
        ...(ASKS_REPLIES && askReplies !== undefined ? { askReplies } : {}),
        week,
        lastWeek: weekBefore(held, week),
        takes: weekDesk.phone(),
        storage: browserLocalStorage,
        now: () => Date.now(),
        newId: () => crypto.randomUUID(),
        onVisibility: onPageVisibility,
        engage,
        perPoint: RECORDS_PER_POINT,
        verdicts: SENDS_VERDICTS,
        opening: RECORDS_OPENING,
        friction: RECORDS_FRICTION,
        reflections: RECORDS_REFLECTIONS,
        focus: RECORDS_FOCUS,
        // Kept here and sent home with the rest of Rust Rounds' lane (C2563).
        askRoutine,
        copy: OFFERS_HAND_OFFS ? copyText : null,
        player: audioPlayer,
        // The interview week's pace (C734): the owner sets it once.
        pace: bandPace(browserLocalStorage),
      }
}

/** The ports the session reads once, on mount. */
export function phoneRustRoundsPorts(): RustRoundsPorts {
  return {
    store: keptRounds(browserLocalStorage),
    notes: notesPort(desk),
    copy: copyText,
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
    onVisibility: onPageVisibility,
    engage,
    home: true,
  }
}

const keptAtOnce = createListeners()

/**
 * Calls `listener` each time this phone keeps something that should go home
 * at once: a start or a close the work tracker keeps (RR26), or an ask of
 * the routine (RR34, C2563; RR40), so home has it by the time it is due.
 * The Rust Rounds lane's ask for a run. Returns the stop.
 */
export const onKeptAtOnce = (listener: () => void): (() => void) =>
  keptAtOnce.add(listener)

/** Something kept here is to go home again (LG2): the lane's ask for a run. */
export const sendAtOnce = (): void => keptAtOnce.notify()

/** Keeps `ask` of the routine on this phone, and asks the lane for a run. */
function askRoutine(ask: RustAskBody): boolean {
  const kept = roundAsks(browserLocalStorage).add(ask)
  if (kept) keptAtOnce.notify()
  return kept
}

/**
 * What the tracker hears of home, handed in by the route from the Rust
 * Rounds lane (`lib/home-link/rust-spans`), which imports this module.
 */
export type WorkReach = {
  readonly homeOpen: () => OpenSpan | null | undefined
  readonly onHome: (listener: () => void) => () => void
  readonly homeWeek: (week: string) => HomeWork
  readonly atHome: (key: string) => EventAtHome
}

/**
 * The device's name on the spans it starts. One phone today; a second
 * device names itself once the owner names devices.
 */
const DEVICE = "Phone"

let work: WorkPorts | null = null

/**
 * The work tracker and the week's time on this phone (RR26): one tracker
 * per page load, whichever screen shows it, since one span is open at a
 * time. Its spans are kept in this device's storage before they go home.
 */
export function phoneWork(reach: WorkReach): WorkPorts {
  if (work !== null) return work
  const record = workSpans(browserLocalStorage)
  let revision = 0
  const changed = new Set<() => void>()
  const change = (): void => {
    revision += 1
    for (const listener of changed) listener()
  }
  reach.onHome(change)
  const tracker = createWorkTracker({
    record,
    homeOpen: reach.homeOpen,
    onHome: reach.onHome,
    atHome: reach.atHome,
    send: (): void => {
      change()
      keptAtOnce.notify()
    },
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
    device: DEVICE,
    onVisibility: onPageVisibility,
    after: (ms, run): (() => void) => {
      const handle = setTimeout(run, ms)
      return () => clearTimeout(handle)
    },
  })
  work = {
    tracker,
    spansOf: (week): ReturnType<WorkPorts["spansOf"]> => {
      const { spans, desk } = reach.homeWeek(week)
      return {
        phone: record.list() ?? [],
        home: spans,
        desk,
        refused: (key): boolean => reach.atHome(key) === "refused",
      }
    },
    revision: (): number => revision,
    onChange: (listener): (() => void) => {
      changed.add(listener)
      return () => {
        changed.delete(listener)
      }
    },
  }
  return work
}
