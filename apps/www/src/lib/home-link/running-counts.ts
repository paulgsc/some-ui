/**
 * How many of each kind of record wait on this phone to go home, and how many
 * home didn't take, read outside React for the phone's report
 * (`./running`, #4345). One reader for each kind the phone keeps its own of,
 * by a total map, so a new kind says how it is counted before it compiles.
 * Each asks what the lane that sends it asks (`xToSend`, a lane's counts),
 * but counts what waits for a newer home too, which a lane leaves out until
 * home serves this build, and leaves out a refused recording that is gone.
 *
 * A kind whose store says it can't be read whole just now (its screens
 * haven't handed it in, it won't open, it hangs) is said uncounted, never as
 * none waiting. What a store has moved aside as unreadable is out of every
 * lane's way, and out of this: most stores then read as empty, and say no more.
 *
 * Reads only this phone; sends nothing and lets nothing go.
 */
import { localStorageOrNull } from "@some-ui/core-utils"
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
import { interviewGoing } from "@/lib/interview-week/home"
import { phoneJobs } from "@/lib/jobs"
import { homeOutbox } from "@/lib/jobs/sent"
import { leetypeNotes } from "@/lib/leetype-takes"
import { orNull } from "@/lib/phone-running/bounded"
import type {
  CountedKind,
  KindCounts,
  RunningKind,
} from "@/lib/phone-running/model"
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
  koreanGoing,
  lensGoing,
  logGoing,
  promptsGoing,
  readPhone,
  reflectionsGoing,
  sessionNotesHere,
  studioGoing,
} from "./going"
import { ideasWaiting } from "./ideas"
import { interviewCounts } from "./interview"
import type { Pairing } from "./model"
import { notesOf, notesToSend } from "./notes"
import { heldNow } from "./rust-kept"
import { spansWaiting, spansRefused } from "./rust-spans"
import type { Sent } from "./sent"
import { readSent, sessionsToSend, shelfToSend } from "./sent"
import {
  sessionNotesOf,
  sessionNotesRefused,
  sessionNotesToSend,
} from "./session-notes"
import { removalsWaiting } from "./shelf-removals"
import { videoAnswers, videosKnown, videosWaiting } from "./videos"
import { notCopied, sendable } from "./voice"
import { candidates, listedNow } from "./voice-candidates"
import { copyPasses } from "./voice-copy"

/** The pairing the counts are under. */
type Paired = Extract<Pairing, { kind: "paired" }>

type Counted = {
  readonly waiting: number
  readonly refused?: number
  /** Some of it can't be counted now. */
  readonly partly?: true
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
const rustKept = (kind: KeptItem["kind"], { sent, storage }: At): number =>
  keptGoing(storage, Date.now(), true).filter(
    (item) => item.kind === kind && !heldNow(sent, item)
  ).length

/** `count` once Studio has handed its record in; until then, unread. */
const ofStudio = async (count: () => Promise<number>): Promise<Counted> =>
  studioKeeping() === null ? UNREAD : { waiting: await count() }

/** Every kind but the recordings, which one store counts (`voiceCounts`). */
type StoredKind = Exclude<CountedKind, "voiceNotes"> | "hunches"

const COUNTS: Readonly<
  Record<StoredKind, (at: At) => Counted | Promise<Counted>>
> = {
  clock: ({ pairing }) => clockCounts(clockRecords(), pairing),
  jobs: () => {
    const { state } = phoneJobs().getSnapshot()
    return {
      waiting: homeOutbox(state).length,
      refused: state.home.refused.length,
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
    waiting: videosWaiting(storage, pairing),
    refused: Object.values(videoAnswers(storage, pairing)).filter(
      ({ kind }) => kind === "refused"
    ).length,
    ...(videosKnown() ? {} : { partly: true }),
  }),
  appEvents: ({ pairing }) => appEventsCounts(pairing),
  rustRounds: () => roundsCounts(phoneRounds().held()),
  workSpans: ({ storage, pairing }) => {
    if (workSpans(storage).list() === null) return UNREAD
    const waiting = new Set(spansWaiting(storage, pairing))
    return {
      waiting: waiting.size,
      // One another version of home refused goes again: it waits.
      refused: spansRefused(storage, pairing).filter((id) => !waiting.has(id))
        .length,
    }
  },
  rustWeekSends: (at) =>
    weeksSent(at.storage).list() === null
      ? UNREAD
      : { waiting: rustKept("rustWeeks", at) },
  interviewWeekSends: ({ storage, sent }) => ({
    waiting: interviewCounts(interviewGoing(storage, Date.now()), sent).waiting,
  }),
  practiceSessions: async ({ phone, sent }) => ({
    waiting: sessionsToSend((await phone()).local, sent).length,
  }),
  shelf: async ({ phone, sent, storage, pairing }) => {
    const { kept } = await phone()
    const { changed, turnedAway } = await shelfToSend(kept, sent)
    return {
      // One removed here waits for home to hear of it, as one kept does.
      waiting: changed.length + removalsWaiting(storage, pairing.id),
      refused: turnedAway.length,
    }
  },
  korean: async ({ pairing, storage }) => {
    const parts = await Promise.all([
      koreanGoing(pairing.id, storage),
      lensGoing(pairing.id, storage),
    ])
    return {
      waiting: parts.reduce((sum, { going }) => sum + going.length, 0),
      ...(parts.some(({ unread }) => unread === true) ? { partly: true } : {}),
    }
  },
  leetype: async ({ pairing, storage }) => {
    const { createSessionLogStore } = await import("@some-ui/leetype")
    return createSessionLogStore().readOnly
      ? UNREAD
      : { waiting: (await logGoing(pairing.id, storage)).length }
  },
  studioSittings: ({ pairing, storage }) =>
    ofStudio(
      async () => (await studioGoing(pairing.id, storage)).sittings.length
    ),
  studioFriction: ({ pairing, storage }) =>
    ofStudio(
      async () => (await studioGoing(pairing.id, storage)).reports.length
    ),
  roundLog: (at) => ({ waiting: rustKept("roundLog", at) }),
  reflections: ({ pairing, storage }) => ({
    waiting: reflectionsGoing(pairing.id, storage).length,
  }),
  prompts: (at) => ({
    waiting:
      promptsGoing(at.pairing.id, at.storage).length + rustKept("prompts", at),
    ...(roundAsks(at.storage).readable() ? {} : { partly: true }),
  }),
  sessionNotes: async ({ phone, sent }) => {
    const notes = sessionNotesOf(sessionNotesHere((await phone()).local))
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
    waiting: hunchOutbox.going().length,
    refused: hunchOutbox.refused().length,
  }),
  rustPastes: (at) => ({
    waiting: rustKept("rustPastes", at),
    ...(pasteStores(at.storage).pastes.readable() ? {} : { partly: true }),
  }),
}

/** Recordings by what each was said for: one waiting, copied for home or not. */
function voiceCounts(): ReadonlyMap<VoiceOf, Counted> {
  const { waiting, refused } = sendable(phoneVoiceHome().getSnapshot())
  const counts = new Map<VoiceOf, { waiting: number; refused: number }>()
  const of = (kind: VoiceOf): { waiting: number; refused: number } => {
    const found = counts.get(kind) ?? { waiting: 0, refused: 0 }
    counts.set(kind, found)
    return found
  }
  for (const note of waiting) of(note.of).waiting += 1
  for (const { note } of notCopied(copyPasses.getSnapshot().gone, true)) {
    of(note.of).waiting += 1
  }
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

const isCounted = (kind: string): kind is StoredKind => kind in COUNTS

/**
 * Every kind's count under `pairing`. Never rejects, and waits for no kind
 * past `PART_MS`: one that couldn't be read by then is said uncounted.
 */
export async function runningCounts(pairing: Paired): Promise<{
  readonly waiting: KindCounts
  readonly refused: KindCounts
  readonly uncounted: ReadonlyArray<RunningKind>
}> {
  const storage = localStorageOrNull()
  let phone: ReturnType<typeof readPhone> | null = null
  const at = (): At => ({
    pairing,
    sent: readSent(storage, pairing.id),
    storage,
    phone: () => (phone ??= readPhone()),
  })
  const kinds = Object.keys(COUNTS).filter(isCounted)
  const [counted, voice] = await Promise.all([
    Promise.all(
      kinds.map(async (kind): Promise<readonly [RunningKind, Counted]> => [
        kind,
        (await orNull(() => COUNTS[kind](at()))) ?? UNREAD,
      ])
    ),
    orNull(voiceCounts),
  ])
  const all = new Map<RunningKind, Counted>(counted)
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
  const each = [...all]
  return {
    waiting: Object.fromEntries(
      each.map(([kind, { waiting }]) => [kind, waiting])
    ),
    refused: Object.fromEntries(
      each.map(([kind, { refused = 0 }]) => [kind, refused])
    ),
    uncounted: each.flatMap(([kind, { partly }]) =>
      partly === true ? [kind] : []
    ),
  }
}
