/**
 * Which voice notes on this phone could go home (LA13), read from every
 * store they live in, each told home as `./voice-out` says. Studio's takes
 * and the soundbites answer only asynchronously, so a copy pass reads them
 * first (`readStores`) and the lane's count renders what those reads found
 * (`storesRead`); My data reads them now instead (`recordingsOnPhone`).
 */
import type { Keeps } from "@some-ui/core-utils"
import { createListeners } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { SoundbiteNoted } from "@some-ui/soundbites"

import { dayTakesDesk } from "@/lib/day-takes"
import { phoneGameBites } from "@/lib/game-bites"
import { hunchTakesDesk } from "@/lib/hunch-takes"
import { ideaBundleDesk, ideaRedoDesk, ideaTakesDesk } from "@/lib/idea-takes"
import { interviewDesk } from "@/lib/interview-week"
import { jobVoiceAudio, phoneJobs } from "@/lib/jobs"
import { leetypeTakesDesk } from "@/lib/leetype-takes"
import { lensTakesDesk } from "@/lib/lens-takes"
import { libraryTakesDesk } from "@/lib/library-takes"
import { quickfireDesk } from "@/lib/quickfire"
import { reflectionAudio } from "@/lib/reflection-voice"
import {
  waitsOnHome,
  rustRoundRef,
  rustRoundsDesk,
  rustWeekDesk,
} from "@/lib/rust-rounds"
import { sceneNotes } from "@/lib/scene-voice"
import { reflections } from "@/lib/session-reflection"
import { soundbiteKeeping } from "@/lib/soundbite-keeping"
import { speakDesk } from "@/lib/speak"
import { studioKeeping } from "@/lib/studio-keeping"
import type { VoiceOut } from "@/lib/voice-home/model"
import type { StraightNote } from "@/lib/voice-home/runtime"
import type { MarkFrom } from "@/lib/voice-marks"

import { deletedElsewhere } from "./deleted-here"
import { pairing } from "./index"
import { servesNow } from "./serves-now"
import {
  asideAt,
  dayNote,
  gameNote,
  hunchNote,
  quickfireNote,
  ideaNote,
  jobsNotes,
  leetypeNote,
  lensNote,
  libraryNote,
  lineNote,
  reflectionNote,
  rustRoundNote,
  sceneNote,
  soundbiteNote,
  spokenNote,
} from "./voice-out"
import { reported } from "./voice-report"

/**
 * One note on this phone that could go home, where its audio is, and, for
 * one set aside, when (`asideAt`).
 */
export type Candidate = StraightNote & {
  readonly aside?: string | null | undefined
  /** The store it is in, where that isn't its kind's: a note said on a screen. */
  readonly from?: MarkFrom
  /**
   * Its audio left this phone once home held it (LG1): there is nothing here
   * to send, whatever this phone is paired with now, and nothing was lost.
   */
  readonly away?: boolean
  /** What was noted beside an old soundbite, as its store keeps it. */
  readonly noted?: SoundbiteNoted
}

/**
 * Studio's takes still on the phone that home doesn't hold yet, and the
 * soundbites on the phone, each as last read (`readStudio`,
 * `readSoundbites`): their stores answer only asynchronously, so each copy
 * pass reads them first and the count renders what those reads found.
 */
let studioTakes: ReadonlyArray<Candidate> = []
let soundbites: ReadonlyArray<Candidate> = []
/** Moves with each read of either store. */
let reads = 0
const readListeners = createListeners()

function wasRead(): void {
  reads += 1
  readListeners.notify()
}

/** What the last reads of Studio's and the soundbites' stores found, for the lane's count. */
export const storesRead = {
  getSnapshot: (): number => reads,
  subscribe: (listener: () => void): (() => void) =>
    readListeners.add(listener),
}

/**
 * Whether the soundbites were read in the last copy pass: only then does
 * their list say which are set aside, and which have left the phone.
 */
let soundbitesFresh = false

async function readSoundbites(): Promise<void> {
  const kept = soundbiteKeeping()
  if (kept === null) return
  const { store } = kept
  const bites = await store.list()
  // One whose recording home deleted for good has none to send (HEARD4).
  soundbites = bites
    .filter((bite) => bite.deletedAt === undefined)
    .map((bite) => ({
      note: soundbiteNote(bite),
      audio: (): Promise<Blob | null> => store.audio(bite.id),
      aside: asideAt(bite),
      away: bite.onHome === true,
    }))
  soundbitesFresh = true
  wasRead()
}

/**
 * The stores with Let go read as they are now (`MarkFrom`): every one but
 * the soundbites at each look, and those once the last copy pass read them.
 * A mark of an earlier build names no store, so its note is read only when
 * every store is.
 */
export function readNow(from: string | undefined): boolean {
  if (from === undefined || from === "soundbite") return soundbitesFresh
  return true
}

/** The soundbites as the last read of their store found them. */
export const soundbitesRead = (): ReadonlyArray<Candidate> => soundbites

async function readStudio(): Promise<void> {
  const studio = studioKeeping()
  if (studio === null) return
  const { store } = studio
  studioTakes = studio
    .notesForHome(await store.list())
    .map(({ project, ...note }) => ({
      note: { ...note, of: "studio" },
      audio: (): Promise<Blob | null> => store.audio(project, note.id),
    }))
  wasRead()
}

/** Whether the last read of each store that ended found its notes. */
const isListed = { studio: false, soundbite: false }

/** Whether the notes of `of` are listed whole: every store but these two always is. */
export const listedNow = (of: keyof typeof isListed): boolean => isListed[of]

/** `read` of `of`'s store, once handed in (`kept`), noting how it ended. */
const noting =
  (of: keyof typeof isListed, kept: () => unknown, read: () => Promise<void>) =>
  async (): Promise<void> => {
    try {
      await read()
      isListed[of] = kept() !== null
    } catch (error) {
      isListed[of] = false
      throw error
    }
  }

/** `served`: true lists what waits for home to serve this build too (RR24), whatever home says. */
export function candidates(served?: boolean): Array<Candidate> {
  const all = listed(studioTakes, soundbites, served)
  // One another home deleted for good is not offered to this one (DHG1).
  const now = pairing()
  const deleted = deletedElsewhere(now.kind === "paired" ? now.id : null)
  return deleted.size === 0
    ? all
    : all.filter(({ note }) => !deleted.has(note.id))
}

/**
 * Whether `of`'s store said, in the last copy pass, every note it has: not
 * one whose page hasn't handed it in or that couldn't be listed, nor a Rust
 * Rounds take held back until home says it serves this build (`waitsOnHome`).
 */
export function saysAll(of: VoiceOut["of"]): boolean {
  if (of === "studio" || of === "soundbite") return listedNow(of)
  return of !== "rust-round" || servesNow() === "fits"
}

/**
 * The audio of `note` in the store it was recorded in, for one with no copy
 * waiting (VO5, `lib/voice-home/home`): null when it has none, undefined
 * while that can't be read.
 */
export async function ownAudio(
  note: VoiceOut
): Promise<Blob | null | undefined> {
  const from = candidates().find((each) => each.note.id === note.id)
  if (from?.away === true) return null
  try {
    const audio = (await from?.audio()) ?? null
    return audio === null && !saysAll(note.of) ? undefined : audio
  } catch (error) {
    reported(error)
    return undefined
  }
}

/**
 * Every note on this phone that could go home, Studio's takes and the
 * soundbites taken as given (`studio`, `sounds`): the copy pass's own reads,
 * or My data's (`recordingsOnPhone`).
 */
function listed(
  studio: ReadonlyArray<Candidate>,
  sounds: ReadonlyArray<Candidate>,
  served: boolean = servesNow() === "fits"
): Array<Candidate> {
  const said = reflections.getSnapshot().kept.flatMap((reflection) => {
    const note = reflectionNote(reflection)
    return note === null
      ? []
      : [
          {
            note,
            audio: (): Promise<Blob | null> => reflectionAudio().get(note.id),
            aside: asideAt(
              reflection.body.kind === "voice" ? reflection.body : undefined
            ),
            away:
              reflection.body.kind === "voice" &&
              reflection.body.onHome === true,
          },
        ]
  })
  const jobs = phoneJobs().getSnapshot().state
  const jobVoice = new Map(jobs.voice.map((kept) => [kept.id, kept]))
  const named = jobsNotes(jobs).map((note) => ({
    note,
    audio: (): Promise<Blob | null> => jobVoiceAudio().get(note.id),
    aside: asideAt(jobVoice.get(note.id)),
  }))
  const now = new Date()
  const scene = sceneNotes.read().map((kept) => ({
    note: sceneNote(kept, now),
    aside: asideAt(kept),
    away: kept.onHome === true,
    audio: (): Promise<Blob | null> => sceneNotes.audio(kept.id),
  }))
  const bites = phoneGameBites()
  const game = [...bites.ready(), ...bites.owed()].map((bite) => ({
    note: gameNote(bite),
    audio: (): Promise<Blob | null> => bites.audio(bite.id),
  }))
  const lens = lensTakesDesk.kept().map((take) => ({
    note: lensNote(take),
    audio: (): Promise<Blob | null> => lensTakesDesk.audio(take.id),
    aside: asideAt(take),
    away: take.onHome === true,
  }))
  const hunches = hunchTakesDesk.kept().map((take) => ({
    note: hunchNote(take),
    audio: (): Promise<Blob | null> => hunchTakesDesk.audio(take.id),
    away: take.onHome === true,
  }))
  const quickfire = quickfireDesk.kept().map((take) => ({
    note: quickfireNote(take),
    audio: (): Promise<Blob | null> => quickfireDesk.audio(take.id),
    away: take.onHome === true,
  }))
  const spoken = speakDesk.kept().map((take) => ({
    note: spokenNote(take),
    from: "speak" as const,
    audio: (): Promise<Blob | null> => speakDesk.audio(take.id),
    aside: asideAt(take),
    away: take.onHome === true,
  }))
  const days = dayTakesDesk.kept().map((take) => ({
    note: dayNote(take),
    audio: (): Promise<Blob | null> => dayTakesDesk.audio(take.id),
    away: take.onHome === true,
  }))
  const leetype = leetypeTakesDesk.kept().map((take) => ({
    note: leetypeNote(take),
    audio: (): Promise<Blob | null> => leetypeTakesDesk.audio(take.id),
    aside: asideAt(take),
    away: take.onHome === true,
  }))
  let rustRef: ((line: string) => string | null) | undefined
  const rust = rustRoundsDesk.kept().flatMap((take) => {
    rustRef ??= rustRoundRef()
    const note = rustRoundNote(take, rustRef)
    return note === null
      ? []
      : [
          {
            note,
            audio: (): Promise<Blob | null> => rustRoundsDesk.audio(take.id),
            aside: asideAt(take),
            away: take.onHome === true,
          },
        ]
  })
  // RR13: only the takes of a week sent; one still waiting is not listed.
  // RR24: a take of one point waits too until home says it serves this
  // build, since a home before the epoch refuses its ref, and a note
  // refused goes again only once home changes. So does a take of every purpose a home may
  // be too old for: `waitsOnHome`.
  const week = rustWeekDesk
    .kept()
    .filter((take) => served || !waitsOnHome(take.line))
    .map((take) => ({
      note: lineNote("rust-round")(take),
      audio: (): Promise<Blob | null> => rustWeekDesk.audio(take.id),
      aside: asideAt(take),
      away: take.onHome === true,
    }))
  // IW20: only the takes that went; one its page still holds is not listed.
  const interview = interviewDesk.kept().map((take) => ({
    note: lineNote("interview")(take),
    audio: (): Promise<Blob | null> => interviewDesk.audio(take.id),
    aside: asideAt(take),
    away: take.onHome === true,
  }))
  const ideas = ideaTakesDesk.kept().map((take) => ({
    note: ideaNote(take),
    audio: (): Promise<Blob | null> => ideaTakesDesk.audio(take.id),
    aside: asideAt(take),
    away: take.onHome === true,
  }))
  // ST26: only the takes of an idea sent; one still waiting is not listed.
  const bundled = ideaBundleDesk.kept().map((take) => ({
    note: ideaNote(take),
    audio: (): Promise<Blob | null> => ideaBundleDesk.audio(take.id),
    aside: asideAt(take),
    away: take.onHome === true,
  }))
  // #2579: only the takes of an answer said again whose idea was sent again.
  const resaid = ideaRedoDesk.kept().map((take) => ({
    note: ideaNote(take),
    audio: (): Promise<Blob | null> => ideaRedoDesk.audio(take.id),
    aside: asideAt(take),
    away: take.onHome === true,
  }))
  const library = libraryTakesDesk.kept().map((take) => ({
    note: libraryNote(take),
    audio: (): Promise<Blob | null> => libraryTakesDesk.audio(take.id),
    aside: asideAt(take),
    away: take.onHome === true,
  }))
  return [
    ...said,
    ...named,
    ...scene,
    ...game,
    ...studio,
    ...sounds,
    ...lens,
    ...hunches,
    ...quickfire,
    ...spoken,
    ...days,
    ...leetype,
    ...rust,
    ...week,
    ...interview,
    ...ideas,
    ...bundled,
    ...resaid,
    ...library,
  ]
}

/** A recording on this phone, for My data: what it is, and its audio. */
export type OnPhone = {
  readonly id: string
  readonly of: VoiceOut["of"]
  /** What home is told it belongs to (`VoiceOut`'s `ref`); a note that can't go home yet, its line. */
  readonly ref: string
  /** A game bite's own fields; absent for every other kind. */
  readonly fields?: VoiceOut["fields"]
  /** When it was recorded, ISO 8601. */
  readonly at: string
  /** This phone's copy; null once it has left for home (`away`). */
  readonly audio: () => Promise<Blob | null>
  /** Its audio left this phone once home held it (LG1). */
  readonly away?: boolean
  /** The rule that keeps its copy here once home has it, where it isn't LG1's (#4348). */
  readonly keeps?: Keeps
  /** What was noted beside an old soundbite, as its store keeps it. */
  readonly noted?: SoundbiteNoted
  /** It names nothing home could hold it for, so no run sends it. */
  readonly staysHere?: true
}

/**
 * Every recording on this phone, for My data (MY-DATA MD2, #2476): what
 * `candidates` lists, with Studio's takes and the soundbites read now
 * rather than as the last copy pass read them (none runs while unpaired),
 * and the Rust Rounds notes that wait on the phone because their line names
 * no card home could hold. Reads only: the copy pass's own lists and marks
 * are left as they are. `unread` names the stores whose recordings are then
 * not listed: those not handed in yet in this run of the app (Studio's and the
 * soundbites', handed in as it starts), and `failed`, those that couldn't be
 * read just now. One that can't holds back no other's.
 */
export async function recordingsOnPhone(): Promise<{
  readonly notes: ReadonlyArray<OnPhone>
  readonly unread: ReadonlyArray<"studio" | "soundbite">
  readonly failed: ReadonlyArray<"studio" | "soundbite">
}> {
  const unread: Array<"studio" | "soundbite"> = []
  const failed: Array<"studio" | "soundbite"> = []
  /** What `store` lists, or none, said as failed. */
  const listedBy = async <T>(
    store: "studio" | "soundbite",
    list: () => Promise<ReadonlyArray<T>>
  ): Promise<ReadonlyArray<T>> => {
    try {
      return await list()
    } catch (error) {
      reportFailure({
        port: `this phone's recordings (${store})`,
        error: toIntentError(error),
      })
      failed.push(store)
      return []
    }
  }
  const studio = studioKeeping()
  const takes: ReadonlyArray<Candidate> =
    studio === null
      ? []
      : studio
          .notesForHome([
            ...(await listedBy("studio", () => studio.store.list())),
          ])
          .map(({ project, ...note }) => ({
            note: { ...note, of: "studio" },
            audio: (): Promise<Blob | null> =>
              studio.store.audio(project, note.id),
          }))
  // The owner's choice in Studio, which is of a project's takes alone (HF11).
  const stays = studio?.keeps()
  const byChoice = new Set(
    stays === undefined ? [] : takes.map(({ note }) => note.id)
  )
  if (studio === null) unread.push("studio")
  const kept = soundbiteKeeping()
  const bites: ReadonlyArray<Candidate> =
    kept === null
      ? []
      : (await listedBy("soundbite", () => kept.store.list()))
          .filter((bite) => bite.deletedAt === undefined)
          .map((bite) => ({
            note: soundbiteNote(bite),
            audio: (): Promise<Blob | null> => kept.store.audio(bite.id),
            away: bite.onHome === true,
            noted: bite,
          }))
  if (kept === null) unread.push("soundbite")
  unread.push(...failed)
  const ref = rustRoundRef()
  const unnamed: ReadonlyArray<OnPhone> = rustRoundsDesk
    .kept()
    .filter((take) => rustRoundNote(take, ref) === null)
    .map((take) => ({
      id: take.id,
      of: "rust-round",
      ref: take.line,
      at: new Date(take.takenAt).toISOString(),
      audio: (): Promise<Blob | null> => rustRoundsDesk.audio(take.id),
      away: take.onHome === true,
      staysHere: true,
    }))
  const notes: ReadonlyArray<OnPhone> = [
    ...listed(takes, bites).map(({ note, audio, away, noted }) => ({
      id: note.id,
      of: note.of,
      ref: note.ref,
      ...(note.fields === undefined ? {} : { fields: note.fields }),
      at: note.at,
      audio,
      ...(away === true ? { away } : {}),
      ...(noted === undefined ? {} : { noted }),
      ...(stays !== undefined && byChoice.has(note.id) ? { keeps: stays } : {}),
    })),
    ...unnamed,
  ]
  return { notes, unread, failed }
}

/** A store whose notes are listed only asynchronously, and what it is called. */
type SourceRead = {
  readonly source: string
  readonly read: () => Promise<void>
}

/**
 * Reads each source in turn: one that can't be read holds back none after
 * it, keeps its notes as last read, and is told to `unread`. Says whether
 * every one was read.
 */
async function readEach(
  reads: ReadonlyArray<SourceRead>,
  unread: (source: string, error: unknown) => void
): Promise<boolean> {
  let all = true
  for (const { source, read } of reads) {
    try {
      await read()
    } catch (error) {
      all = false
      unread(source, error)
    }
  }
  return all
}

/** A store this phone could not list its notes from, to the native log. */
function unreadSource(source: string, error: unknown): void {
  reportFailure({
    port: `voice notes (list ${source})`,
    error: {
      ...toIntentError(error),
      summary: `The ${source} on this phone couldn't be listed to copy for home.`,
    },
  })
}

/**
 * Reads Studio's takes and the soundbites for a copy pass, each in turn
 * (`readEach`); the soundbites count as read now only once this pass has
 * read them (`readNow`). Says whether every one was read.
 */
export function readStores(): Promise<boolean> {
  soundbitesFresh = false
  return readEach(
    [
      {
        source: "Studio takes",
        read: noting("studio", studioKeeping, readStudio),
      },
      {
        source: "soundbites",
        read: noting("soundbite", soundbiteKeeping, readSoundbites),
      },
    ],
    unreadSource
  )
}
