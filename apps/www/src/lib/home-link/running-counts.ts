/**
 * How many of each kind of record wait on this phone to go home, and how many
 * home didn't take, read outside React for the phone's report
 * (`./running`, #4345). One reader for each kind the phone keeps its own of,
 * by a total map, so a new kind says how it is counted before it compiles.
 * Each asks what the lane that sends it asks (`xToSend`, a lane's counts), but
 * leaves out a refused recording that is gone.
 *
 * A kind whose store says it can't be read whole just now (its screens
 * haven't handed it in, it won't open, it hangs) is said uncounted, never as
 * none waiting. What a store has moved aside as unreadable is out of every
 * lane's way, and out of this: most stores then read as empty, and say no more.
 *
 * Reads only this phone; sends nothing and lets nothing go.
 */
import { isRecord, localStorageOrNull } from "@some-ui/core-utils"
import type { KeptItem } from "@some-ui/rust-rounds"
import {
  keptGoing,
  pasteStores,
  roundAsks,
  roundsCounts,
  weeksSent,
  workSpans,
} from "@some-ui/rust-rounds"

import { clockRecords } from "@/lib/clock/records"
import { ideaKeeping } from "@/lib/idea-keeping"
import { interviewsToGo } from "@/lib/interview-week"
import { interviewGoing } from "@/lib/interview-week/home"
import { phoneJobs } from "@/lib/jobs"
import { filesCounts } from "@/lib/jobs/files"
import { homeOutbox } from "@/lib/jobs/sent"
import { leetypeNotes } from "@/lib/leetype-takes"
import { orNull } from "@/lib/phone-running/bounded"
import type {
  KindCounts,
  KindDays,
  RunningKind,
} from "@/lib/phone-running/model"
import { dayOf } from "@/lib/phone-running/model"
import { phoneRounds } from "@/lib/rust-rounds"
import { hunchOutbox } from "@/lib/shop-home/outbox"
import { soundbiteKeeping } from "@/lib/soundbite-keeping"
import { studioKeeping } from "@/lib/studio-keeping"
import { phoneVoiceHome } from "@/lib/voice-home"
import type { VoiceOf } from "@/lib/voice-home/model"
import { isGone, VOICE_OFS } from "@/lib/voice-home/model"

import { aphOnPhone } from "./aph"
import { appEventsCounts } from "./app-events"
import { clockCounts } from "./clock"
import { episodeNotesWaiting } from "./episode-notes"
import {
  koreanWaiting,
  lensWaiting,
  logGoing,
  promptsWaiting,
  readPhone,
  reflectionsWaiting,
  studioGoing,
} from "./going"
import { ideasWaiting } from "./ideas"
import { interviewCounts } from "./interview"
import { jobsFiles } from "./jobs"
import { leetypeRequests } from "./leetype-log"
import type { Pairing } from "./model"
import { notesOf, notesToSend } from "./notes"
import { quickfireCounts } from "./quickfire"
import { heldNow } from "./rust-kept"
import { spansCounts } from "./rust-spans"
import type { Sent } from "./sent"
import { readSent, sessionsToSend, shelfToSend } from "./sent"
import {
  sessionNotesOf,
  sessionNotesRefused,
  sessionNotesToSend,
} from "./session-notes"
import { removalsWaiting } from "./shelf-removals"
import { sittingRequests } from "./studio-log"
import { videosCounts, videosKnown } from "./videos"
import { notCopied, sendable } from "./voice"
import { candidates, listedNow } from "./voice-candidates"
import { copyPasses } from "./voice-copy"
import { isLate, weeksLate } from "./week-late"

/** The pairing the counts are under. */
type Paired = Extract<Pairing, { kind: "paired" }>

export type Counted = {
  readonly waiting: number
  readonly refused?: number
  /** Some of it can't be counted now. */
  readonly partly?: true
  /**
   * When each that waits was made or last changed here, as an instant; absent
   * where its record doesn't say of every one, so the oldest isn't known.
   */
  readonly since?: ReadonlyArray<string>
  /** How many requests all that waits takes, where one each isn't it. */
  readonly requests?: number
}

const UNREAD: Counted = { waiting: 0, partly: true }

type At = {
  readonly pairing: Paired
  readonly sent: Sent
  readonly storage: ReturnType<typeof localStorageOrNull>
  /** This phone's sessions and kept items, read once for both. */
  readonly phone: () => ReturnType<typeof readPhone>
}

/** What home is too old for yet waits all the same, so all of it is counted. */
const rustKept = (
  kind: KeptItem["kind"],
  { sent, storage }: At
): ReadonlyArray<KeptItem> =>
  keptGoing(storage, Date.now(), true).filter(
    (item) => item.kind === kind && !heldNow(sent, item)
  )

/** What waits, each made when `when` says; not known of all, of none. */
function counted<T>(
  waits: ReadonlyArray<T>,
  when: (item: T) => string | null | undefined
): Pick<Counted, "waiting" | "since"> {
  const since = waits.flatMap((item) => when(item) ?? [])
  return {
    waiting: waits.length,
    ...(since.length === waits.length ? { since } : {}),
  }
}

/** The field of a record home keeps as this phone wrote it, where it is text. */
const textIn = (wire: unknown, field: string): string | null => {
  const value = isRecord(wire) ? wire[field] : null
  return typeof value === "string" ? value : null
}

/** What `count` finds once Studio has handed its record in; until then, unread. */
const ofStudio = async (count: () => Promise<Counted>): Promise<Counted> =>
  studioKeeping() === null ? UNREAD : count()

/**
 * What is counted apart: each kind home is told of (`RunningKind`), but what
 * one asks its routine for by the lane that sends it, Practice's scenes and
 * Rust Rounds' asks, which home is told of as one.
 */
export type CountedApart =
  | Exclude<RunningKind, "prompts">
  | "sceneAsks"
  | "rustAsks"

/** Every one of them but the recordings, which one store counts (`voiceCounts`). */
type StoredKind = Exclude<CountedApart, `voiceNotes:${VoiceOf}`>

const COUNTS: Readonly<
  Record<StoredKind, (at: At) => Counted | Promise<Counted>>
> = {
  clock: ({ pairing }) => clockCounts(clockRecords(), pairing),
  jobs: () => {
    const { state } = phoneJobs().getSnapshot()
    const files = filesCounts(state, jobsFiles())
    const outbox = counted(homeOutbox(state), ({ at }) => at)
    return {
      // A file waits only once nothing of the record does (`filesCounts`).
      ...(files.waiting > 0 ? { waiting: files.waiting } : outbox),
      refused: state.home.refused.length + files.refused,
    }
  },
  aph: () => aphOnPhone() ?? UNREAD,
  ideas: ({ storage, pairing }) =>
    (ideaKeeping()?.forHome() ?? null) === null
      ? UNREAD
      : ideasWaiting(storage, pairing),
  episodeNotes: ({ storage, pairing }) => {
    const { waiting, refused } = episodeNotesWaiting(storage, pairing)
    return { waiting, refused: refused.size }
  },
  studioVideos: ({ storage, pairing }) => ({
    ...videosCounts(storage, pairing),
    ...(videosKnown() ? {} : { partly: true }),
  }),
  appEvents: ({ pairing }) => appEventsCounts(pairing),
  quickfirePicks: ({ pairing }) => quickfireCounts(pairing),
  rustRounds: () => roundsCounts(phoneRounds().held()),
  workSpans: ({ storage, pairing }) => {
    if (workSpans(storage).list() === null) return UNREAD
    const counts = spansCounts(storage, pairing)
    // A span's start and its close each go by themselves.
    return { ...counts, requests: counts.since.length }
  },
  rustWeekSends: (at) =>
    weeksSent(at.storage).list() === null
      ? UNREAD
      : {
          ...counted(
            keptGoing(at.storage, Date.now(), true).filter(
              (item) =>
                item.kind === "rustWeeks" &&
                !heldNow(at.sent, item) &&
                !isLate(at.sent, "rustWeeks", item.wire)
            ),
            ({ wire }) => textIn(wire, "at")
          ),
          refused: weeksLate("rustWeeks", at.storage, at.pairing).length,
        },
  interviewWeekSends: ({ storage, sent, pairing }) => ({
    waiting: interviewCounts(
      interviewGoing(storage, Date.now()),
      sent,
      interviewsToGo()
    ).waiting,
    refused: weeksLate("interviewWeeks", storage, pairing).length,
  }),
  practiceSessions: async ({ phone, sent }) => {
    const going = sessionsToSend((await phone()).local, sent)
    return {
      // One changed since it finished waits from the change.
      ...counted(going, ({ updatedAt }) => updatedAt),
      // Made on home, then given what it holds.
      requests: going.length * 2,
    }
  },
  shelf: async ({ phone, sent, storage, pairing }) => {
    const { kept } = await phone()
    const { changed, turnedAway } = await shelfToSend(kept, sent)
    const removed = removalsWaiting(storage, pairing.id)
    return {
      ...(removed === 0
        ? counted(changed, ({ savedAt }) => savedAt)
        : // One removed here waits for home to hear of it, as one kept does.
          { waiting: changed.length + removed }),
      refused: turnedAway.length,
    }
  },
  korean: async ({ pairing, storage }) => {
    const parts = await Promise.all([
      // Not `koreanGoing`: a pace a run still holds back waits as well.
      koreanWaiting(pairing.id, storage),
      lensWaiting(pairing.id, storage),
    ])
    return {
      waiting: parts.reduce((sum, { going }) => sum + going.length, 0),
      ...(parts.some(({ unread }) => unread === true) ? { partly: true } : {}),
    }
  },
  leetype: async ({ pairing, storage, sent }) => {
    const { createSessionLogStore } = await import("@some-ui/leetype")
    if (createSessionLogStore().readOnly) return UNREAD
    const going = await logGoing(pairing.id, storage)
    return {
      ...counted(going, ({ events }) => events.at(-1)?.at),
      requests: leetypeRequests(going, sent.events),
    }
  },
  studioSittings: ({ pairing, storage, sent }) =>
    ofStudio(async () => {
      const { sittings } = await studioGoing(pairing.id, storage)
      return {
        ...counted(sittings, ({ events }) => textIn(events.at(-1), "at")),
        requests: sittingRequests(sittings, sent.events),
      }
    }),
  studioFriction: ({ pairing, storage }) =>
    ofStudio(async () =>
      counted((await studioGoing(pairing.id, storage)).reports, ({ at }) => at)
    ),
  roundLog: (at) =>
    counted(rustKept("roundLog", at), ({ wire }) => textIn(wire, "startedAt")),
  reflections: ({ sent }) =>
    counted(reflectionsWaiting(sent), ({ createdAt }) => createdAt),
  sceneAsks: ({ sent }) => counted(promptsWaiting(sent), ({ at }) => at),
  rustAsks: (at) => ({
    waiting: rustKept("prompts", at).length,
    ...(roundAsks(at.storage).readable() ? {} : { partly: true }),
  }),
  sessionNotes: async ({ phone, sent }) => {
    const notes = sessionNotesOf((await phone()).local)
    return {
      waiting: sessionNotesToSend(notes, sent).length,
      refused: sessionNotesRefused(notes, sent).length,
    }
  },
  studyNotes: async ({ sent }) => {
    const kept = soundbiteKeeping()
    const bites = kept === null ? null : await kept.store.list()
    return {
      waiting: notesToSend(notesOf(bites ?? [], leetypeNotes()), sent).length,
      ...(bites === null ? { partly: true } : {}),
    }
  },
  hunches: () => ({
    ...counted(hunchOutbox.going(), ({ at }) => at),
    refused: hunchOutbox.refused().length,
  }),
  rustPastes: (at) => ({
    ...counted(rustKept("rustPastes", at), ({ id }) => id),
    ...(pasteStores(at.storage).pastes.readable() ? {} : { partly: true }),
  }),
}

/** Recordings by what each was said for: one waiting, copied for home or not. */
function voiceCounts(): ReadonlyMap<VoiceOf, Counted> {
  const { waiting, refused } = sendable(phoneVoiceHome().getSnapshot())
  type Of = { waiting: number; refused: number; since: Array<string> }
  const counts = new Map<VoiceOf, Of>()
  const of = (kind: VoiceOf): Of => {
    const found = counts.get(kind) ?? { waiting: 0, refused: 0, since: [] }
    counts.set(kind, found)
    return found
  }
  const waits = (note: { of: VoiceOf; at: string }): void => {
    const found = of(note.of)
    found.waiting += 1
    found.since.push(note.at)
  }
  for (const note of waiting) waits(note)
  for (const { note } of notCopied(copyPasses.getSnapshot().gone)) waits(note)
  // A refusal an earlier build kept names no note: what it was said for is
  // the note's still listed here.
  const listed = new Map(candidates(true).map(({ note }) => [note.id, note.of]))
  for (const refusal of refused) {
    if (isGone(refusal) || refusal.retrying === true) continue
    const kind = refusal.note?.of ?? listed.get(refusal.id)
    if (kind !== undefined) of(kind).refused += 1
  }
  return counts
}

/** The earliest of `instants`; null of none, or where one can't be read as a time. */
export function earliest(instants: ReadonlyArray<string>): string | null {
  const times = instants.map((at) => Date.parse(at))
  if (times.length === 0 || times.some(Number.isNaN)) return null
  return new Date(
    times.reduce((first, time) => Math.min(first, time))
  ).toISOString()
}

const isCounted = (kind: string): kind is StoredKind => kind in COUNTS

/**
 * Each count under `pairing`, apart. Never rejects, and waits for none past
 * `PART_MS`: one that couldn't be read by then is said uncounted.
 */
export async function countedApart(
  pairing: Paired
): Promise<ReadonlyMap<CountedApart, Counted>> {
  const storage = localStorageOrNull()
  let phone: ReturnType<typeof readPhone> | null = null
  const at = (): At => ({
    pairing,
    sent: readSent(storage, pairing.id),
    storage,
    phone: () => (phone ??= readPhone()),
  })
  const kinds = Object.keys(COUNTS).filter(isCounted)
  const [stored, voice] = await Promise.all([
    Promise.all(
      kinds.map(async (kind): Promise<readonly [CountedApart, Counted]> => [
        kind,
        (await orNull(() => COUNTS[kind](at()))) ?? UNREAD,
      ])
    ),
    orNull(voiceCounts),
  ])
  const all = new Map<CountedApart, Counted>(stored)
  for (const of of VOICE_OFS) {
    const found = voice?.get(of) ?? { waiting: 0 }
    // Studio's and the soundbites' stores are listed only once read.
    const isWhole =
      voice !== null &&
      ((of !== "studio" && of !== "soundbite") || listedNow(of))
    all.set(`voiceNotes:${of}`, {
      ...found,
      ...(isWhole ? {} : { partly: true }),
    })
  }
  return all
}

/** How home is told of one. */
const toldAs = (kind: CountedApart): RunningKind =>
  kind === "sceneAsks" || kind === "rustAsks" ? "prompts" : kind

/** Every kind's count under `pairing`, as home is told it (`countedApart`). */
export async function runningCounts(pairing: Paired): Promise<{
  readonly waiting: KindCounts
  readonly refused: KindCounts
  readonly uncounted: ReadonlyArray<RunningKind>
  /** Of each kind that waits, the UTC day the oldest was made, where every record that waits says when. */
  readonly made: KindDays
}> {
  const made: Partial<Record<RunningKind, string>> = {}
  const undated = new Set<RunningKind>()
  const waiting: Partial<Record<RunningKind, number>> = {}
  const refused: Partial<Record<RunningKind, number>> = {}
  const uncounted = new Set<RunningKind>()
  for (const [apart, count] of await countedApart(pairing)) {
    const kind = toldAs(apart)
    waiting[kind] = (waiting[kind] ?? 0) + count.waiting
    refused[kind] = (refused[kind] ?? 0) + (count.refused ?? 0)
    if (count.partly === true) uncounted.add(kind)
    if (count.waiting === 0) continue
    const at = earliest(count.since ?? [])
    if (at === null) undated.add(kind)
    else {
      const day = dayOf(at)
      const was = made[kind]
      made[kind] = was === undefined || day < was ? day : was
    }
  }
  for (const kind of undated) delete made[kind]
  return { waiting, refused, uncounted: [...uncounted], made }
}
