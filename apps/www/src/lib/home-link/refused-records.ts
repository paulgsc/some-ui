/**
 * What this phone keeps that home didn't take, other than recordings
 * (`./voice`'s `useRefusalsUntold` says those), and which of it the person
 * was told of (RFA1, `./sent`): for the app shell's one notice of it. Told
 * once for each, kept with the refusals under the pairing.
 */
import { assertNever, localStorageOrNull } from "@some-ui/core-utils"

import { ideasMoved } from "@/lib/idea-keeping"
import { phoneJobs } from "@/lib/jobs"
import { movesSignal } from "@/lib/moves"
import { hunchOutbox } from "@/lib/shop-home/outbox"

import { appEventsLane, appEventsRefused } from "./app-events"
import { episodeNotesMoved, episodeNotesWaiting } from "./episode-notes"
import { ideasRefused } from "./ideas"
import { homeLink, pairing } from "./index"
import { jobsLane } from "./jobs"
import { laneRun } from "./lanes"
import type { Pairing } from "./model"
import { practiceLane, settledNotes } from "./practice"
import { rustRoundsLane } from "./rust-rounds"
import { spansRefused } from "./rust-spans"
import type { Sent } from "./sent"
import { fingerprintOf, heldUnder, readSent, rememberSent } from "./sent"
import { sessionNoteKey, sessionNotesRefused } from "./session-notes"
import { videoAnswers, videosMoved } from "./videos"
import { voiceLane } from "./voice"

export type RefusedKind =
  | "shelf"
  | "ideas"
  | "episodeNotes"
  | "videos"
  | "spans"
  | "jobs"
  | "sessionNotes"
  | "hunches"
  | "appEvents"

const KINDS: ReadonlyArray<RefusedKind> = [
  "shelf",
  "ideas",
  "episodeNotes",
  "videos",
  "spans",
  "jobs",
  "sessionNotes",
  "hunches",
  "appEvents",
]

/**
 * The app events home didn't take, as last read with their lane not running,
 * and the pairing and version of home that was `under`.
 */
let settledEvents: { under: string; ids: ReadonlySet<string> } = {
  under: "",
  ids: new Set(),
}

/**
 * The app events home didn't take, but for those this run of their lane has
 * added so far: a run's batch is said, and put away, whole, once it ends.
 * What another version refused settles nothing for this one.
 */
function eventsRefused(pairing: Pairing): ReadonlyArray<string> {
  const refused = appEventsRefused(pairing)
  const sent = heldUnder(localStorageOrNull(), pairing)
  const under = `${sent?.pairing ?? ""} ${sent?.home ?? ""}`
  if (laneRun(appEventsLane).getSnapshot().running) {
    return settledEvents.under === under
      ? refused.filter((id) => settledEvents.ids.has(id))
      : []
  }
  settledEvents = { under, ids: new Set(refused) }
  return refused
}

/** Of `kind`, what is kept here that home didn't take, each by what no other of its kind is ever called. */
function refusedOf(kind: RefusedKind): ReadonlyArray<string> {
  const storage = localStorageOrNull()
  const under = pairing()
  switch (kind) {
    case "shelf": {
      // Its name can be another lesson's once it is removed, so its bytes'
      // digest, the entry's first word, says which it is (#4343).
      return Object.entries(heldUnder(storage, under)?.refused ?? {}).map(
        ([key, digest]) => `${key} ${digest.split(" ")[0]}`
      )
    }
    case "ideas": {
      return ideasRefused(storage, under)
    }
    case "episodeNotes": {
      return [...episodeNotesWaiting(storage, under).refused]
    }
    case "videos": {
      return Object.entries(videoAnswers(storage, under)).flatMap(
        ([key, answer]) => (answer.kind === "refused" ? [key] : [])
      )
    }
    case "spans": {
      return spansRefused(storage, under)
    }
    case "jobs": {
      return phoneJobs()
        .keeping.state()
        .home.refused.map(({ id }) => id)
    }
    case "sessionNotes": {
      // Each as it is: one refused, changed and refused again is told again.
      const sent = heldUnder(storage, under)
      return sent === null
        ? []
        : sessionNotesRefused(settledNotes(), sent).map(
            (note) => `${sessionNoteKey(note)} ${fingerprintOf(note.note)}`
          )
    }
    case "hunches": {
      return hunchOutbox.refused()
    }
    case "appEvents": {
      return eventsRefused(under)
    }
    default: {
      return assertNever(kind)
    }
  }
}

/**
 * What says the person was told that home didn't take `id`, as `sent` stands.
 * A note of how the app was used is made by the app, not by them, and more
 * keep coming: those are told of once under each version of home that refused
 * them, not one by one (C2976).
 */
const toldKey = (kind: RefusedKind, id: string, sent: Sent): string =>
  kind === "appEvents"
    ? `${kind} under ${sent.home ?? "none"}`
    : `${kind}/${id}`

/**
 * Those whose run holds the notice back. Not the app events', which runs as
 * the app is used: the notice would come and go with it. While it runs, the
 * notice says of them what it said before (`eventsRefused`).
 */
const LANES = [practiceLane, voiceLane, rustRoundsLane, jobsLane]

const told = movesSignal()
/** What was told this page load, by pairing, for a phone too full to keep it. */
const toldHere = new Set<string>()

/** Each kind with something untold, and what; none while a lane that sends one runs. */
function untold(): ReadonlyArray<
  readonly [RefusedKind, ReadonlyArray<string>]
> {
  // Said once the runs have ended, so a batch refused is counted as one.
  if (LANES.some((lane) => laneRun(lane).getSnapshot().running)) return []
  const sent = heldUnder(localStorageOrNull(), pairing())
  if (sent === null) return []
  return KINDS.flatMap((kind) => {
    const ids = refusedOf(kind).filter((id) => {
      const key = toldKey(kind, id, sent)
      return (
        !(key in sent.refusedTold) && !toldHere.has(`${sent.pairing} ${key}`)
      )
    })
    return ids.length === 0 ? [] : [[kind, ids] as const]
  })
}

/** How many of each kind the person hasn't been told of, `<kind>:<n>` by commas: one value while nothing moved. */
export const untoldKey = (): string =>
  untold()
    .map(([kind, ids]) => `${kind}:${String(ids.length)}`)
    .join(",")

export const untoldIn = (
  key: string
): ReadonlyArray<readonly [RefusedKind, number]> =>
  KINDS.flatMap((kind) => {
    const found = key.split(",").find((each) => each.startsWith(`${kind}:`))
    return found === undefined ? [] : [[kind, Number(found.split(":")[1])]]
  })

/** Whether Settings, Home counts what home didn't take of `kind`. */
export const isCountedAtHome = (kind: RefusedKind): boolean =>
  kind !== "videos" && kind !== "spans" && kind !== "hunches"

/**
 * How many marks of being told are kept, the newest: at 60 to 150 characters
 * each, under 75,000 in all. One is written for each thing home didn't take,
 * which is rare, and one for the app events under each version of home that
 * refused some. Past this the oldest is forgotten, and a refusal that old,
 * still here, is told again; with more than this many still here, some are
 * told again each time the app starts.
 */
export const TOLD_CAP = 500

/** The person put the notice away. */
export function toldRefused(): void {
  const under = pairing()
  if (under.kind !== "paired") return
  const storage = localStorageOrNull()
  const sent = readSent(storage, under.id)
  const keys = untold().flatMap(([kind, ids]) =>
    ids.map((id) => toldKey(kind, id, sent))
  )
  for (const key of keys) toldHere.add(`${under.id} ${key}`)
  const marks = new Set(
    [...new Set([...Object.keys(sent.refusedTold), ...keys])].slice(-TOLD_CAP)
  )
  rememberSent(
    storage,
    sent,
    { refusedTold: Object.fromEntries(keys.map((key) => [key, ""])) },
    { refusedTold: (key) => marks.has(key) }
  )
  told.moved()
}

export function onUntold(listener: () => void): () => void {
  const stops = [
    homeLink().subscribe(listener),
    ...[...LANES, appEventsLane].map((lane) =>
      laneRun(lane).subscribe(listener)
    ),
    ideasMoved.subscribe(listener),
    episodeNotesMoved.subscribe(listener),
    videosMoved.subscribe(listener),
    told.moves.subscribe(listener),
  ]
  return () => {
    for (const stop of stops) stop()
  }
}
