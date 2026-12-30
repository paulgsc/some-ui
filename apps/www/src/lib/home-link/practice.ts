/**
 * Practice's lane (LA15, docs/learner-data-authority.md): what this phone
 * holds of its own record, drained by `./drain` through the one wiring
 * (`./lanes`): its finished sessions and kept shelf items, its finished
 * LeetType sessions, Studio's sittings and answers, its written
 * reflections (LA23), its asks for the next scene (LA23), its sessions' stops,
 * path counts and one-tap answers (`./session-notes`, SS3), the shop's
 * hunches home didn't answer (KP4), the soundbites' records and LeetType's answer notes (`./notes`), and the grammar-lens
 * record (`./lens-record`) and read aloud's (`./korean-record`). Its record moves with the sessions the app has
 * read (React Query's `sessionsKey`), each shelf keep (`onKept`), each write
 * to Studio's projects, each change to the reflections and the asks, each stop
 * or count that has settled, each
 * soundbite, lens entry, write read aloud keeps and finished LeetType
 * session as last read
 * (`./practice-reads`) and each change to LeetType's answer notes, so a finished session, a newly kept item, a kept take,
 * a typed reflection, an ask, a soundbite, an answer's note, a lens answer, a read-aloud rep
 * or a LeetType session finishing asks for a run. Of each kind it
 * sends (`LaneKindCounts`), its waiting count is what home lacks and didn't
 * refuse as it is now: Studio's time log is read as it is when counted, since nothing tells of a
 * write to it, and its answers as last read.
 * Once a run's notes part ends, the soundbites and LeetType's answer notes
 * hear what home now holds of them (`./voice-held`'s `holdNotes`, OS1), so
 * a screen that said "full" can take one again.
 */
import { useMemo, useSyncExternalStore } from "react"
import { queryClient } from "@/providers/tanstack-query"
import { fnv1a, localStorageOrNull } from "@some-ui/core-utils"

import { leetypeNotes, leetypeNotesMoved } from "@/lib/leetype-takes"
import { sceneAsks } from "@/lib/scene-ask"
import { reflections } from "@/lib/session-reflection"
import { useReflections } from "@/lib/session-reflection/use-reflections"
import { stopsMoved } from "@/lib/session-stop"
import { onKept } from "@/lib/shelf-client"
import { hunchOutbox } from "@/lib/shop-home/outbox"
import { studioKeeping } from "@/lib/studio-keeping"
import { useSessions } from "@/lib/tenant"
import { sessionsKey } from "@/lib/tenant/queries"
import type { SessionRecord } from "@/lib/tenant/types"

import type { LeftSession } from "@/lib/device-backend/sessions-left"
import { sessionsLeftKey } from "@/lib/study-sessions/keys"
import { drainHome } from "./drain"
import {
  koreanGoing,
  lensGoing,
  letGoHeldPrompts,
  letGoHeldReflections,
  logGoing,
  notesGoing,
  promptsGoing,
  readPhone,
  reflectionsGoing,
  studioGoing,
} from "./going"
import { homeVersion } from "./home-version"
import { pairing, useHomeLink } from "./index"
import {
  joinKorean,
  koreanJoinAgain,
  koreanJoinDue,
  koreanLeft,
} from "./korean-record"
import type { LaneKindCounts, LaneOf } from "./lanes"
import { lensToSend } from "./lens-record"
import type { HomeLinkState } from "./model"
import { notesOf, notesToSend } from "./notes"
import type { PracticeRead } from "./practice-reads"
import { koreanAsIs, practiceRead, watchPracticeStores } from "./practice-reads"
import { promptsToSend } from "./prompts"
import { writtenToSend } from "./reflections"
import { wireReflectionsHome } from "./reflections-copy"
import { refusedAgain, shelfAgain } from "./refused-again"
import { routineReads } from "./routine"
import type { Sent } from "./sent"
import {
  heldCounts,
  heldUnder,
  logToSend,
  sessionsToSend,
  shelfAnswers,
} from "./sent"
import { onHomeVersion } from "./serves-now"
import type { NamedSession } from "./session-notes"
import {
  isNoteHeld,
  letGoHeldSessionNotes,
  nameSessionNotes,
  sessionNoteKey,
  sessionNotesGoing,
  sessionNotesOf,
  sessionNotesRefused,
  sessionNotesToSend,
} from "./session-notes"
import { wireStopsHome } from "./session-notes-copy"
import { onShelfRemoval, removalsWaiting, sendRemovals } from "./shelf-removals"
import { phoneRemovals } from "./shelf-removals-kept"
import type { StudioReport } from "./studio-log"
import { studioToSend } from "./studio-log"
import { onHidden } from "./visibility"
import { holdNotes } from "./voice-held"
import { letGoHeld } from "./voice-let-go"

function cachedSessions(): ReadonlyArray<SessionRecord> {
  return sessionsRead() ?? []
}

/** This phone's sessions as the app last read them; null before it has. */
export const sessionsRead = (): ReadonlyArray<SessionRecord> | null =>
  queryClient.getQueryData<Array<SessionRecord>>(sessionsKey) ?? null

/** Those that left this phone, as last read; a page of one reads them as it opens. */
const leftRead = (): ReadonlyArray<NamedSession> | undefined =>
  queryClient.getQueryData<ReadonlyArray<LeftSession>>(sessionsLeftKey)

/** The lists last named from: the same ones name nothing more. */
let namedFrom: ReadonlyArray<ReadonlyArray<NamedSession> | undefined> = []

/**
 * Names the sessions of what is noted around them, paired or not, as the app
 * reads the sessions: before one can be deleted, and its start with it.
 */
const nameFromSessions = (): void => {
  const sessions = sessionsRead()
  const left = leftRead()
  if (sessions === null) return
  if (sessions === namedFrom[0] && left === namedFrom[1]) return
  namedFrom = [sessions, left]
  nameSessionNotes(localStorageOrNull(), [...(left ?? []), ...sessions])
}

let settled: {
  readonly moves: number
  readonly said: ReturnType<typeof reflections.getSnapshot>
  readonly sessions: ReadonlyArray<SessionRecord> | null
  readonly notes: ReturnType<typeof sessionNotesOf>
} | null = null

/**
 * What is noted around `sessions` and has settled (`./session-notes`), read
 * again only once a note or the list has moved: every move of the lane and
 * every look at its counts asks.
 */
export function settledNotes(
  sessions: ReadonlyArray<SessionRecord> | null
): ReturnType<typeof sessionNotesOf> {
  const moves = stopsMoved.getSnapshot()
  // The answers are among the reflections.
  const said = reflections.getSnapshot()
  if (
    settled?.moves !== moves ||
    settled.said !== said ||
    settled.sessions !== sessions
  )
    settled = { moves, said, sessions, notes: sessionNotesOf(sessions) }
  return settled.notes
}

/** The sessions list's key and every key under it, as React Query hashes them. */
const SESSIONS_HASH = JSON.stringify(sessionsKey).slice(0, -1)
const isSessionsQuery = (hash: string): boolean =>
  hash.startsWith(SESSIONS_HASH)

/** Moves with each keep, and each removal for home to hear of. */
let shelfKeeps = 0
onShelfRemoval(() => {
  shelfKeeps += 1
})
onKept(() => {
  shelfKeeps += 1
})

/** Moves with each write this lane hears of. */
const revision = (): number =>
  fnv1a(
    [
      shelfKeeps,
      shelfAgain.getSnapshot(),
      refusedAgain.getSnapshot(),
      practiceRead.getSnapshot().studioWrites,
      ...cachedSessions().map((s) => `${s.id}@${s.updatedAt}`),
      ...reflections.getSnapshot().kept.map((r) => `${r.id}@${r.createdAt}`),
      ...settledNotes(sessionsRead()).map(
        (note) => `${sessionNoteKey(note)}@${note.as}`
      ),
      ...sceneAsks
        .kept()
        .map((p) => `${p.stamp}@${p.held === true ? "held" : "kept"}`),
      ...hunchOutbox.going().map((h) => `hunch:${h.hunch}`),
      // What was noted never changes on the phone (`./notes`), so its id says it.
      ...practiceRead.getSnapshot().bites.map((b) => `bite:${b.id}`),
      ...leetypeNotes().map((n) => `note:${n.id}`),
      practiceRead.getSnapshot().lensAsIs,
      practiceRead.getSnapshot().koreanWrites,
      koreanLeft.getSnapshot(),
      practiceRead.getSnapshot().leetypeAsIs,
    ].join("|")
  )

export const practiceLane: LaneOf<"practice"> = {
  id: "practice",
  urgency: () => "awaited",
  exchange: (send, { pairing, stands }) => {
    const storage = localStorageOrNull()
    return drainHome(send, {
      read: readPhone,
      sendRemovals: (call, report) =>
        sendRemovals(call, report, storage, phoneRemovals, pairing),
      logGoing: () => logGoing(pairing, storage),
      studioGoing: () => studioGoing(pairing, storage),
      reflectionsGoing: () => reflectionsGoing(pairing, storage),
      letGoHeld: letGoHeldReflections,
      promptsGoing,
      letGoHeldPrompts,
      sessionNotesGoing: (local) => sessionNotesGoing(pairing, storage, local),
      letGoHeldSessionNotes,
      hunchesGoing: hunchOutbox.going,
      hunchesAnswered: hunchOutbox.answered,
      notesGoing: () => notesGoing(pairing, storage),
      // A soundbite's audio leaves once home holds its record too (LG1).
      holdNotes: () => {
        holdNotes()
        letGoHeld()
      },
      lensGoing: () => lensGoing(pairing, storage),
      koreanGoing: () => koreanGoing(pairing, storage),
      ...(koreanJoinDue(pairing)
        ? {
            joinKorean: (call, report, sent, still) =>
              joinKorean(call, report, storage, sent, still),
          }
        : {}),
      pairing,
      stands,
      storage,
    })
  },
  revision,
  // Studio's time log tells of no write (#2425), so it is read here.
  whole: () => {
    const log = studioKeeping()?.timeLog() ?? []
    return `${String(revision())}|${String(log.length)}|${log.at(-1)?.id ?? ""}`
  },
  subscribe(listener): () => void {
    const unsubscribeShelf = onKept(listener)
    const unsubscribeRemovals = onShelfRemoval(listener)
    const unsubscribeAgain = shelfAgain.subscribe(listener)
    const unsubscribeRefused = refusedAgain.subscribe(listener)
    const unsubscribeNoted = stopsMoved.subscribe(listener)
    const unsubscribeReflections = reflections.subscribe(() => {
      // Answers given since the last look are named before their session can
      // go. A name stored tells this again, which then has none to add.
      namedFrom = []
      nameFromSessions()
      listener()
    })
    const unsubscribeAsks = sceneAsks.subscribe(listener)
    const unsubscribeHunches = hunchOutbox.subscribe(listener)
    // A hunch another version of home refused goes again (RFA1).
    const version = homeVersion()
    if (version !== null) hunchOutbox.homeIs(version)
    const unsubscribeVersion = onHomeVersion((now) => {
      hunchOutbox.homeIs(now)
    })
    const unsubscribeNotes = leetypeNotesMoved.subscribe(listener)
    const unsubscribeRead = practiceRead.subscribe(listener)
    const unsubscribeLeft = koreanLeft.subscribe(listener)
    const stopReads = watchPracticeStores()
    const stopHidden = onHidden(koreanJoinAgain)
    wireReflectionsHome()
    wireStopsHome()
    sceneAsks.fromHome(routineReads())
    const unsubscribeCache = queryClient.getQueryCache().subscribe((event) => {
      if (!isSessionsQuery(event.query.queryHash)) return
      nameFromSessions()
      listener()
    })
    nameFromSessions()
    return () => {
      unsubscribeShelf()
      unsubscribeRemovals()
      unsubscribeAgain()
      unsubscribeRefused()
      unsubscribeNoted()
      unsubscribeReflections()
      unsubscribeAsks()
      unsubscribeHunches()
      unsubscribeVersion()
      unsubscribeNotes()
      unsubscribeRead()
      unsubscribeLeft()
      stopReads()
      stopHidden()
      unsubscribeCache()
    }
  },
  useCounts: (): LaneKindCounts<"practice"> => {
    const link = useHomeLink()
    const { data: sessions } = useSessions()
    const held = heldByHome(link)
    const { kept } = useReflections()
    // Read again when what home refused goes again (RFA1).
    useSyncExternalStore(shelfAgain.subscribe, shelfAgain.getSnapshot)
    // Read again whenever an ask is kept or let go.
    useSyncExternalStore(sceneAsks.subscribe, sceneAsks.getSnapshot)
    const asked = sceneAsks.kept()
    // Read again whenever a stop, a count or a refusal of one moves.
    useSyncExternalStore(refusedAgain.subscribe, refusedAgain.getSnapshot)
    useSyncExternalStore(stopsMoved.subscribe, stopsMoved.getSnapshot)
    const around = settledNotes(sessions ?? null)
    // Read again whenever what `./practice-reads` last read moves.
    const { bites, lens, leetype, studioReports, korean, shelf } =
      useSyncExternalStore(practiceRead.subscribe, practiceRead.getSnapshot)
    const koreanNow = useMemo(() => koreanAsIs(korean), [korean])
    useSyncExternalStore(
      leetypeNotesMoved.subscribe,
      leetypeNotesMoved.getSnapshot
    )
    // The shop's hunches home didn't answer wait on this phone until a run
    // sends them; read again whenever one is kept or let go.
    const hunches = useSyncExternalStore(
      hunchOutbox.subscribe,
      () => hunchOutbox.going().length
    )
    const hunchesRefused = useSyncExternalStore(
      hunchOutbox.subscribe,
      () => hunchOutbox.refused().length
    )
    const counts =
      held === null
        ? {
            sessions: 0,
            shelf: 0,
            refused: 0,
            reflections: 0,
            prompts: 0,
          }
        : heldCounts(held)
    return {
      held: {
        sessions: counts.sessions,
        shelf: counts.shelf,
        reflections: counts.reflections,
        prompts: counts.prompts,
        // Some leave this phone once home holds them, so how many home has
        // isn't known here, only whether it has any.
        ...(held !== null && Object.values(held.sessionNotes).some(isNoteHeld)
          ? {}
          : { sessionNotes: 0 }),
      },
      refused: {
        shelf:
          held === null || shelf === null
            ? counts.refused
            : shelfAnswers(shelf, held).turnedAway.length,
        hunches: hunchesRefused,
        sessionNotes:
          held === null ? 0 : sessionNotesRefused(around, held).length,
      },
      waiting:
        held === null
          ? NOTHING_WAITS
          : {
              practiceSessions: sessionsToSend(sessions ?? [], held).length,
              shelf:
                shelfWaiting(shelf, held) +
                removalsWaiting(localStorageOrNull(), held.pairing),
              korean:
                lensToSend(lens, held).length +
                [...koreanNow].filter(([key, now]) => held.korean[key] !== now)
                  .length,
              leetype: logToSend(leetype, held).length,
              ...studioWaiting(studioReports, held),
              reflections: writtenToSend(kept, held).length,
              prompts: promptsToSend(asked, held).length,
              sessionNotes: sessionNotesToSend(around, held).length,
              studyNotes: notesToSend(notesOf(bites, leetypeNotes()), held)
                .length,
              hunches,
            },
      hidden: 0,
      pulled: true,
    }
  },
}

type Waiting = LaneKindCounts<"practice">["waiting"]

/** Unpaired, nothing waits for a home. */
const NOTHING_WAITS: Waiting = {
  practiceSessions: 0,
  shelf: 0,
  korean: 0,
  leetype: 0,
  studioSittings: 0,
  studioFriction: 0,
  reflections: 0,
  prompts: 0,
  sessionNotes: 0,
  studyNotes: 0,
  hunches: 0,
}

/** How many kept items home neither holds nor refused as they are now; none till they are read. */
function shelfWaiting(shelf: PracticeRead["shelf"], held: Sent): number {
  if (shelf === null) return 0
  const { held: holds, turnedAway } = shelfAnswers(shelf, held)
  return Object.keys(shelf).length - holds.length - turnedAway.length
}

/**
 * How many of Studio's sittings and answers home does not hold as they are
 * now: none until Studio's route has handed its record in.
 */
function studioWaiting(
  reports: ReadonlyArray<StudioReport>,
  held: Sent
): Pick<Waiting, "studioSittings" | "studioFriction"> {
  const studio = studioKeeping()
  if (studio === null) return { studioSittings: 0, studioFriction: 0 }
  const going = studioToSend(studio.timeLog(), reports, held)
  return {
    studioSittings: going.sittings.length,
    studioFriction: going.reports.length,
  }
}

/** What this phone knows the paired home holds; nothing when unpaired. */
function heldByHome(link: HomeLinkState): Sent | null {
  return heldUnder(localStorageOrNull(), pairing(link))
}
