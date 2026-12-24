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

import { episodeNotesMoved, episodeNotesWaiting } from "./episode-notes"
import { ideasRefused } from "./ideas"
import { homeLink, pairing } from "./index"
import { jobsLane } from "./jobs"
import { laneRun } from "./lanes"
import { practiceLane } from "./practice"
import { rustRoundsLane } from "./rust-rounds"
import { spansRefused } from "./rust-spans"
import { heldUnder, readSent, rememberSent } from "./sent"
import { videoAnswers, videosMoved } from "./videos"
import { voiceLane } from "./voice"

export type RefusedKind =
  | "shelf"
  | "ideas"
  | "episodeNotes"
  | "videos"
  | "spans"
  | "jobs"
  | "hunches"

const KINDS: ReadonlyArray<RefusedKind> = [
  "shelf",
  "ideas",
  "episodeNotes",
  "videos",
  "spans",
  "jobs",
  "hunches",
]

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
    case "hunches": {
      return hunchOutbox.refused()
    }
    default: {
      return assertNever(kind)
    }
  }
}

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
      const key = `${kind}/${id}`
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

/** The person put the notice away. */
export function toldRefused(): void {
  const under = pairing()
  if (under.kind !== "paired") return
  const storage = localStorageOrNull()
  const keys = untold().flatMap(([kind, ids]) =>
    ids.map((id) => `${kind}/${id}`)
  )
  for (const key of keys) toldHere.add(`${under.id} ${key}`)
  rememberSent(storage, readSent(storage, under.id), {
    refusedTold: Object.fromEntries(keys.map((key) => [key, ""])),
  })
  told.moved()
}

export function onUntold(listener: () => void): () => void {
  const stops = [
    homeLink().subscribe(listener),
    ...LANES.map((lane) => laneRun(lane).subscribe(listener)),
    ideasMoved.subscribe(listener),
    episodeNotesMoved.subscribe(listener),
    videosMoved.subscribe(listener),
    told.moves.subscribe(listener),
  ]
  return () => {
    for (const stop of stops) stop()
  }
}
