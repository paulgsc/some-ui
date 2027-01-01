/**
 * The voice notes' lane (LA13, LA15, docs/learner-data-authority.md): each
 * finished voice note a routine hears, copied for home while the phone is
 * paired (`./voice-copy`; `./voice-candidates` says which notes, and
 * `./voice-out` how each is told), and
 * sent through the one wiring (`./lanes`) by `exchangeVoice`
 * (`lib/voice-home/home`), then each Studio idea sent whole (`./ideas`,
 * ST26), whose said answers name those notes, then each note left on an
 * episode (`./episode-notes`, SFEED6), then the set-aside marks
 * owed for notes the owner let go (`./set-aside`, MIC2), then each Studio
 * video kept for home to make (`./videos`, ST33), whose takes name notes too. The lane has no wing mark of its
 * own: the app shell mounts `useVoiceHome` on every screen, so notes go
 * from any wing.
 */
import { useEffect, useSyncExternalStore } from "react"
import { localStorageOrNull } from "@some-ui/core-utils"
import type {
  OutboxPort,
  OutboxView,
  StoredBite,
  BiteKept,
  BitesKeptPort,
  DoneWaitingPort,
  Unread,
} from "@some-ui/game-week"

import { dayTakesDesk } from "@/lib/day-takes"
import { episodeFeedback } from "@/lib/episode-feedback"
import { phoneGameBites } from "@/lib/game-bites"
import { hunchTakesDesk } from "@/lib/hunch-takes"
import { ideasMoved } from "@/lib/idea-keeping"
import { ideaBundleDesk, ideaRedoDesk, ideaTakesDesk } from "@/lib/idea-takes"
import { interviewDesk } from "@/lib/interview-week"
import { phoneJobs } from "@/lib/jobs"
import { leetypeTakesDesk } from "@/lib/leetype-takes"
import { lensTakesDesk } from "@/lib/lens-takes"
import { libraryTakesDesk } from "@/lib/library-takes"
import { quickfireDesk } from "@/lib/quickfire"
import { rustWeekDesk } from "@/lib/rust-rounds"
import { reflections } from "@/lib/session-reflection"
import { speakDesk } from "@/lib/speak"
import { saidAbout } from "@/lib/speak/said-about"
import { phoneVoiceHome } from "@/lib/voice-home"
import { doneWaiting, goingStraight, isGone } from "@/lib/voice-home/model"
import type {
  Unsendable,
  VoiceHomeState,
  VoiceRefusal,
} from "@/lib/voice-home/model"

import { withoutDeleted } from "./deleted-here"
import { episodeNotesMoved, episodeNotesWaiting } from "./episode-notes"
import { lackedNow, onHomeSound, pairedAs } from "./home-sound"
import { ideasWaiting } from "./ideas"
import { homeLink, pairing } from "./index"
import type { KeptState } from "./kept-model"
import type { LaneKindCounts, LaneOf } from "./lanes"
import { askLane, laneRun, useLaneHome } from "./lanes"
import type { Pairing } from "./model"
import { onServes } from "./serves-now"
import { goingNow } from "./set-aside"
import { homeHas, homeSaid } from "./still-on-home"
import { videosCounts, videosKnown, videosMoved } from "./videos"
import type { Candidate } from "./voice-candidates"
import { candidates, storesRead } from "./voice-candidates"
import { copyPasses, goneUnasked, unsendable } from "./voice-copy"
import { voiceKept } from "./voice-held"
import { landed } from "./voice-marks-owed"
import { sendVoice } from "./voice-run"
import { watchVoiceNotes } from "./voice-watch"

/** The Studio videos kept for home that home doesn't hold yet, and those it didn't take, under the pairing now. */
const videosNow = (): ReturnType<typeof videosCounts> =>
  videosCounts(localStorageOrNull(), pairing())

/** The notes on episodes home doesn't hold yet, and holds, under the pairing now. */
const episodeNotesNow = (): ReturnType<typeof episodeNotesWaiting> =>
  episodeNotesWaiting(localStorageOrNull(), pairing())

/** The Studio ideas home doesn't hold yet, and holds, under the pairing now. */
const ideasNow = (): ReturnType<typeof ideasWaiting> =>
  ideasWaiting(localStorageOrNull(), pairing())

/** Of `ids`, about to go home, those a run can send now (LA13). */
const canGo = (
  ids: ReadonlyArray<string>,
  aside: VoiceHomeState["aside"]
): ReadonlyArray<string> => landed(goingNow(ids, aside))

/** The record without the copies no run sends: another home deleted them (DHG1). */
export const sendable = (state: VoiceHomeState): VoiceHomeState => {
  const now = pairing()
  return withoutDeleted(state, now.kind === "paired" ? now.id : null)
}

/**
 * The notes on this phone still to be copied for home, `gone` being those
 * whose recording the last copy pass didn't find: one whose audio is gone
 * can't go, so it isn't waiting (LA14); nor is one whose audio has left for
 * home (LG1). One home is too old for yet waits all the same (WOR1).
 */
export const notCopied = (gone: ReadonlySet<string>): Array<Candidate> => {
  const { settled } = phoneVoiceHome()
  return candidates(true).filter(
    ({ note, away }) => away !== true && !settled(note.id) && !gone.has(note.id)
  )
}

export const voiceLane: LaneOf<"voice"> = {
  id: "voice",
  exchange: sendVoice,
  // No `whole`: a take moved along the conveyor isn't in `revision`, which
  // also counts, so one note gone and another come read alike; and a recording
  // is lost for good with the phone.
  // Losable only for a recording: its ideas, marks and videos can wait their turn. One
  // not copied yet moves `revision` once it is, or goes straight; one home
  // said was deleted for good is no recording it lacks.
  urgency: () => {
    const home = phoneVoiceHome()
    const state = home.getSnapshot()
    const holdsRecording =
      canGo(
        state.waiting.map(({ id }) => id),
        state.aside
      ).some((id) => !home.deletedHeldBack.has(id)) ||
      canGo(goingStraight(state), state.aside).length > 0
    return holdsRecording ? "losable" : "awaited"
  },
  // A mark owed for a note set aside (MIC2), a Studio idea sent whole
  // (ST26), a note on an episode (SFEED6) and a video kept for home to make
  // (ST33) are something to send too, and so is a note going straight
  // from its store for want of room for a copy (VO3), and one whose audio is
  // gone, to ask home for (VO5). One home can't take with its mark yet counts
  // once it can, and one let go once its store says so, which asks for a run.
  // Each word on what a spoken note is about counts, said again or not (#4724).
  revision: () => {
    const state = sendable(phoneVoiceHome().getSnapshot())
    const { aside } = state
    return (
      canGo(
        [...state.waiting.map(({ id }) => id), ...goingStraight(state)],
        aside
      ).length +
      goneUnasked().length +
      landed(aside.owed.map(({ id }) => id)).length +
      ideasNow().waiting +
      episodeNotesNow().waiting +
      videosNow().waiting +
      saidAbout.revision()
    )
  },
  subscribe: (listener) => {
    const stops = [
      phoneVoiceHome().subscribe(listener),
      copyPasses.subscribe(listener),
      // A soundbite's set-aside landed, as the store was read (LA13).
      storesRead.subscribe(listener),
      ideasMoved.subscribe(listener),
      episodeFeedback.subscribe(listener),
      episodeNotesMoved.subscribe(listener),
      videosMoved.subscribe(listener),
      saidAbout.subscribe(listener),
      onServes(listener),
    ]
    return (): void => {
      for (const stop of stops) stop()
    }
  },
  useCounts: (): LaneKindCounts<"voice"> => {
    const home = phoneVoiceHome()
    const state = useSyncExternalStore(home.subscribe, home.getSnapshot)
    // An idea sent, or home coming to hold one (ST26); a video kept for
    // home, or home answering for one (ST33).
    useSyncExternalStore(ideasMoved.subscribe, ideasMoved.getSnapshot)
    useSyncExternalStore(videosMoved.subscribe, videosMoved.getSnapshot)
    // A note left on an episode, or home answering for one (SFEED6).
    useSyncExternalStore(episodeFeedback.subscribe, episodeFeedback.getSnapshot)
    useSyncExternalStore(
      episodeNotesMoved.subscribe,
      episodeNotesMoved.getSnapshot
    )
    // Read so a reflection, Jobs note, game bite, Studio take, soundbite,
    // lens take, LeetType take, idea take or take with no scene added, or a
    // new idea's sent, renders the offer again.
    useSyncExternalStore(reflections.subscribe, reflections.getSnapshot)
    const jobs = phoneJobs()
    useSyncExternalStore(jobs.subscribe, jobs.getSnapshot)
    const bites = phoneGameBites()
    useSyncExternalStore(bites.subscribe, bites.getSnapshot)
    useSyncExternalStore(storesRead.subscribe, storesRead.getSnapshot)
    const lens = lensTakesDesk.phone().takes
    useSyncExternalStore(lens.subscribe, lens.getSnapshot)
    const hunches = hunchTakesDesk.phone().takes
    useSyncExternalStore(hunches.subscribe, hunches.getSnapshot)
    const quickfire = quickfireDesk.phone().takes
    useSyncExternalStore(quickfire.subscribe, quickfire.getSnapshot)
    const spoken = speakDesk.phone().takes
    useSyncExternalStore(spoken.subscribe, spoken.getSnapshot)
    const days = dayTakesDesk.phone().takes
    useSyncExternalStore(days.subscribe, days.getSnapshot)
    const leetype = leetypeTakesDesk.phone().takes
    useSyncExternalStore(leetype.subscribe, leetype.getSnapshot)
    const ideas = ideaTakesDesk.phone()
    useSyncExternalStore(ideas.subscribe, ideas.getSnapshot)
    // A new idea's takes, released by its Send (ST26).
    const bundle = ideaBundleDesk.phone().takes
    useSyncExternalStore(bundle.subscribe, bundle.getSnapshot)
    // An answer said again, released by its idea's send again (#2579).
    const resaid = ideaRedoDesk.phone().takes
    useSyncExternalStore(resaid.subscribe, resaid.getSnapshot)
    // A week's takes, released by its Send (RR13).
    const week = rustWeekDesk.phone().takes
    useSyncExternalStore(week.subscribe, week.getSnapshot)
    // An interview week's takes, each released as it goes (IW20).
    const interview = interviewDesk.phone().takes
    useSyncExternalStore(interview.subscribe, interview.getSnapshot)
    const library = libraryTakesDesk.phone().takes
    useSyncExternalStore(library.subscribe, library.getSnapshot)
    const { gone } = useSyncExternalStore(
      copyPasses.subscribe,
      copyPasses.getSnapshot
    )
    const onPhone = notCopied(gone)
    const sent = ideasNow()
    const notes = episodeNotesNow()
    const videos = videosNow()
    return {
      held: {
        voice: state.held.length,
        ideas: sent.held,
        episodeNotes: notes.held.size,
        // Not known until Studio has opened.
        ...(videosKnown() ? { videos: videos.held } : {}),
      },
      refused: {
        // One tried again waits again, so it is no longer refused (WOR1).
        voice: state.refused.filter(({ retrying }) => retrying !== true).length,
        ideas: sent.refused,
        episodeNotes: notes.refused.size,
        videos: videos.refused,
      },
      // A note not copied yet is no safer than one copied and not sent.
      waiting: {
        voiceNotes: sendable(state).waiting.length + onPhone.length,
        ideas: sent.waiting,
        episodeNotes: notes.waiting,
        studioVideos: videos.waiting,
      },
      hidden: 0,
      pulled: true,
    }
  },
}

/**
 * The voice notes this phone holds and can't send home, by why (LA14), as
 * Settings names them (`unsentLines`).
 */
export function useUnsendable(): Unsendable {
  const home = phoneVoiceHome()
  useSyncExternalStore(home.subscribe, home.getSnapshot)
  const pass = useSyncExternalStore(
    copyPasses.subscribe,
    copyPasses.getSnapshot
  )
  useSyncExternalStore(homeSaid.subscribe, homeSaid.getSnapshot)
  // The pairing home's word is read under: a change of it moves the record
  // above too (HP1).
  return unsendable(pass, home.settled, (id) => homeHas(pairing(), id))
}

/**
 * The voice notes home didn't take, and the owner's way to try one again
 * (GWB23): Settings' list reads this, never the record itself.
 */
export function useRefusals(): {
  readonly refused: ReadonlyArray<VoiceRefusal>
  readonly retry: (id: string) => void
} {
  const home = phoneVoiceHome()
  const { refused } = useSyncExternalStore(home.subscribe, home.getSnapshot)
  return { refused, retry: retryVoiceNote }
}

/**
 * The notes home didn't take whose notice the person hasn't put away, and
 * the way to put it away (VO4); none while the lane sends, nor one going again.
 */
export function useRefusalsUntold(): {
  readonly untold: ReadonlyArray<VoiceRefusal>
  readonly told: () => void
} {
  const home = phoneVoiceHome()
  const { refused, told } = useSyncExternalStore(
    home.subscribe,
    home.getSnapshot
  )
  const run = laneRun(voiceLane)
  const { running } = useSyncExternalStore(run.subscribe, run.getSnapshot)
  // Said once a run has ended, so a batch refused again is counted as one.
  const untold = running
    ? []
    : refused.filter(
        // The notice says each is still here, and not going.
        (refusal) =>
          !told.includes(refusal.id) &&
          refusal.retrying !== true &&
          !isGone(refusal)
      )
  return { untold, told: () => home.told(untold.map(({ id }) => id)) }
}

/**
 * Tries again a voice note home didn't take (GWB23): it goes with the next
 * send, which this asks for now. Settings' list and My data's rows offer it.
 */
export function retryVoiceNote(id: string): void {
  phoneVoiceHome().retry(id)
  askLane(voiceLane)
}

/**
 * Sending voice notes home, and copying each new one, for as long as the
 * app shell is mounted.
 */
export function useVoiceHome(): KeptState {
  useEffect(() => watchVoiceNotes(), [])
  return useLaneHome(voiceLane)
}

/*
 * What of the game bites is still only on this phone (`@some-ui/game-week`'s
 * `OutboxPort`), for the recorder to say in the person's terms: how many
 * the phone could not keep yet (held while the app is open), how many
 * entries it couldn't read (kept aside on it), how many
 * home does not hold yet, how many home said it can't take (each stays on
 * this phone, its copy for home included), how many home holds instead
 * and since when, and whether this phone is paired with home, so they go.
 * It reads, and sends nothing.
 */

/**
 * The view from the bites not kept yet (held in memory only, or saved on
 * the phone), the kept bites, what home answered, and whether they are
 * sent.
 */
export function outboxView(
  held: Pick<OutboxView, "notKept" | "saved">,
  unread: Unread,
  bites: ReadonlyArray<StoredBite>,
  home: VoiceHomeState,
  gone: ReadonlySet<string>,
  /** Those another home held whose sound is still here, for this one (HP1). */
  owed: ReadonlySet<string>,
  sending: boolean | null
): OutboxView {
  // What the bites' limit counts as waiting is what waits here (GWR1).
  const done = doneWaitingOf(home, gone)
  const homeHolds = new Set(home.held)
  // By this pairing's home, never by the stamp alone: that is the first
  // home's that took it (HP1).
  const since = bites.flatMap(({ id, homeSince }) => {
    if (!homeHolds.has(id)) return []
    const heard = Date.parse(home.heldAt[id] ?? "")
    return Number.isNaN(heard) ? (homeSince ?? []) : [heard]
  })
  return {
    notKept: held.notKept,
    saved: held.saved,
    unread,
    // A bite that left on a home's word never waits, even if home's answers
    // here were lost; one still here does, for the home paired with now.
    waiting: bites.filter(
      ({ id, homeSince }) =>
        (homeSince === undefined || owed.has(id)) && !done.has(id)
    ).length,
    // One tried again waits again; one whose recording is gone was never
    // home's to refuse.
    refused: bites.filter(
      ({ id }) => done.has(id) && !homeHolds.has(id) && !gone.has(id)
    ).length,
    sending,
    onHome:
      since.length === 0
        ? null
        : { count: since.length, since: Math.min(...since) },
  }
}

/** Whether bites go home, as the outbox says it: not known while the record is read. */
function sendsHome(now: Pairing): boolean | null {
  return now.kind === "reading" ? null : now.kind === "paired"
}

let last: OutboxView | null = null

function sameView(a: OutboxView, b: OutboxView): boolean {
  return (
    a.notKept === b.notKept &&
    a.saved === b.saved &&
    a.unread.bites === b.unread.bites &&
    a.unread.whole === b.unread.whole &&
    a.waiting === b.waiting &&
    a.refused === b.refused &&
    a.sending === b.sending &&
    a.onHome?.count === b.onHome?.count &&
    a.onHome?.since === b.onHome?.since
  )
}

export const gameOutbox: OutboxPort = {
  getSnapshot(): OutboxView {
    const bites = phoneGameBites()
    const next = outboxView(
      { notKept: bites.unkept(), saved: bites.parked() },
      bites.unread(),
      bites.getSnapshot(),
      phoneVoiceHome().getSnapshot(),
      copyPasses.getSnapshot().gone,
      new Set(bites.owed().map(({ id }) => id)),
      sendsHome(pairing())
    )
    // The same view while nothing changed, as `useSyncExternalStore` asks.
    if (last === null || !sameView(last, next)) last = next
    return last
  },
  subscribe(listener): () => void {
    const stops = [
      phoneGameBites().subscribe(listener),
      phoneVoiceHome().subscribe(listener),
      homeLink().subscribe(listener),
      copyPasses.subscribe(listener),
    ]
    return (): void => {
      for (const stop of stops) stop()
    }
  },
}

/** The ids `doneWaitingOf` last made, and what they were made from. */
let doneWaitingFrom: {
  readonly held: VoiceHomeState["held"]
  readonly refused: VoiceHomeState["refused"]
  readonly gone: ReadonlySet<string>
  readonly ids: ReadonlySet<string>
} | null = null

/**
 * The notes that wait for home no more (GWR1): `doneWaiting`'s, and those
 * the last copy pass found gone; the same set while no input moved.
 */
export function doneWaitingOf(
  home: Pick<VoiceHomeState, "held" | "refused">,
  gone: ReadonlySet<string>
): ReadonlySet<string> {
  const { held, refused } = home
  if (
    doneWaitingFrom?.held === held &&
    doneWaitingFrom.refused === refused &&
    doneWaitingFrom.gone === gone
  )
    return doneWaitingFrom.ids
  const ids = new Set([...doneWaiting(home), ...gone])
  doneWaitingFrom = { held, refused, gone, ids }
  return ids
}

/**
 * The game bites that wait for home no more, for the bites' limit
 * (`@some-ui/game-week`'s GWR1, #2264): home holds them, refused them, or
 * the last copy pass found their recording gone.
 */
export const gameDoneWaiting: DoneWaitingPort = {
  getSnapshot: () =>
    doneWaitingOf(
      phoneVoiceHome().getSnapshot(),
      copyPasses.getSnapshot().gone
    ),
  subscribe(listener): () => void {
    const stops = [
      phoneVoiceHome().subscribe(listener),
      copyPasses.subscribe(listener),
    ]
    return (): void => {
      for (const stop of stops) stop()
    }
  },
}

/**
 * Where a bite is that this phone has no sound for and never heard home take:
 * on neither only once home, asked, answered it lacks it (VO5); on home where
 * home lists it; not known until home has answered. A phone paired with no
 * home has none to ask.
 */
function withoutSound(id: string): BiteKept {
  const now = pairing()
  const has = homeHas(now, id)
  if (has === true) return { kept: { place: "home", since: null }, here: false }
  const isAsked = now.kind === "paired" && has === undefined
  return { kept: voiceKept(id), here: isAsked ? null : false }
}

let bitesKept: ((id: string) => BiteKept) | null = null
/** What `bitesKept` was made for. */
let bitesKeptOf: ReadonlyArray<unknown> = []

/**
 * Where each game bite is kept, for the game week's rows (#4348): as every
 * recording's row says it, and whether its sound is here. Of one stamped as
 * home's its shelf says so; any other is here until the last copy pass found
 * its recording gone (`withoutSound`).
 */
export const gameKept: BitesKeptPort = {
  getSnapshot: () => {
    const { gone } = copyPasses.getSnapshot()
    const bites = phoneGameBites()
    const stamped = new Map(
      bites
        .getSnapshot()
        .flatMap(({ id, homeSince }) =>
          homeSince === undefined ? [] : [[id, bites.shelved(id)] as const]
        )
    )
    const now = [
      phoneVoiceHome().getSnapshot(),
      gone,
      pairing().kind,
      pairedAs(),
      lackedNow(),
      homeSaid.getSnapshot(),
      JSON.stringify([...stamped]),
    ]
    if (
      bitesKept === null ||
      now.some((each, at) => each !== bitesKeptOf[at])
    ) {
      bitesKeptOf = now
      bitesKept = (id): BiteKept => {
        const here = stamped.get(id)
        return here === undefined && gone.has(id)
          ? withoutSound(id)
          : { kept: voiceKept(id), here: here === undefined ? true : here }
      }
    }
    return bitesKept
  },
  subscribe: (listener) => {
    const stops = [
      onHomeSound(listener),
      homeSaid.subscribe(listener),
      phoneGameBites().subscribe(listener),
      phoneVoiceHome().subscribe(listener),
      homeLink().subscribe(listener),
      copyPasses.subscribe(listener),
    ]
    return (): void => {
      for (const stop of stops) stop()
    }
  },
}
