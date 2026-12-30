/**
 * The one drain of what this phone holds to its paired home (LA15,
 * docs/learner-data-authority.md): what changed on this phone
 * since home last held it, in order. What the owner removed from the shelf by
 * hand is removed there first (`./shelf-removals`). Finished sessions are copied as a copy
 * to home copies them (`./sessions`, reading home only to plan), kept shelf
 * items PUT as the shelf sends them (`./shelf`), each finished LeetType
 * session PUT event by event and read back (`./leetype-log`), then Studio's
 * sittings and answers the same way (`./studio-log`), then each written
 * reflection (`./reflections`, LA23), then each ask for the next scene
 * (`./prompts`, LA23), then each soundbite's record and LeetType answer's
 * note home lacks (`./notes`), whose stores then hear what home holds of
 * them (`holdNotes`, OS1), the grammar-lens entries home lacks as they
 * are (`./lens-record`), and the rest of Korean's record likewise
 * (`./korean-record`, KH3), and last the shop's hunches home didn't answer
 * (`./hunches`, KP4). What is noted around a session goes after the asks
 * (`./session-notes`, #4281). Of home's only read aloud's paces and tally rows
 * are taken in, joined with the phone's before they go (`joinKorean`, KPT1),
 * where a clear of the tally on the other phone takes this one's rows from
 * before it (C2844). Nothing else on the phone is let go but written
 * reflections (`letGoHeld`, LA23), the asks for the next scene, with the scene
 * notes they named (`letGoHeldPrompts`, LA23), and what is noted around a
 * session (`letGoHeldSessionNotes`, SS3), each asked of home again as it goes
 * (LOA1), Studio's answers home gave back (`sendStudio`, SFL1), the hunches and removals it answered,
 * and the sound of a note it holds (`holdNotes`, LG1). No session leaves in a
 * run: an older one does as home's list is read for the study screens
 * (`lib/study-sessions/leave`, SOL1), and any by a tap, the clear in Settings
 * (`./clear`) or the study list's "Let it go" (`./study-let-go`), once home
 * has read it back.
 *
 * A part home turned away (a session's copy it answered otherwise, a full
 * shelf, a refusal, a read-back that did not
 * match what was sent) does not hold back the parts after it, which share
 * nothing with it (STEP1, core-utils' `steps`); the run says the first such
 * end once every part has gone, a session's copy, then a full
 * shelf, ahead of the shelf's removals.
 * What did not go goes on the next ask.
 */
import type {
  HomeCall,
  HomeExchanged,
  ItemEnd,
  KeyedStorage,
} from "@some-ui/core-utils"
import {
  createTurns,
  eachInTurn,
  fingerprintOf,
  unexpectedAnswer,
  WENT,
} from "@some-ui/core-utils"
import type { HomeSession } from "@some-ui/leetype"
import type { KoreanEntry } from "@some-ui/topik"

import type { Kept } from "@/lib/device-backend/handlers/shelf"
import { SyncStoppedError } from "@/lib/device-backend/home-sync"
import {
  FileHostNotConfiguredError,
  FileHostResponseError,
} from "@/lib/file-host-config/client"
import type { PendingAsk } from "@/lib/scene-ask"
import type { PendingHunch } from "@/lib/shop-home/outbox"
import type { CopyResult } from "@/lib/tenant/sessions-copy"
import { SessionNotFoundError } from "@/lib/tenant/sessions-repository"
import type { SessionRecord } from "@/lib/tenant/types"

import { askedUnder } from "./ask-ahead"
import { sendHunches } from "./hunches"
import { sendKorean } from "./korean-record"
import type { Answers } from "./leave-on-answer"
import { leaveOnAnswer } from "./leave-on-answer"
import type { LogReport, TakenEvents } from "./leetype-log"
import { emptyLogReport, sendLog } from "./leetype-log"
import type { LensEntry } from "./lens-record"
import { lensKey, sendLens } from "./lens-record"
import type { StudyNote } from "./notes"
import { noteSent, sendNotes, studyNoteKey } from "./notes"
import { sendPrompts } from "./prompts"
import type { Written } from "./reflections"
import { sendReflections } from "./reflections"
import type { KeyedGoing, Sent, Staying } from "./sent"
import {
  offeredIn,
  readSent,
  rememberSent,
  sessionsHeld,
  sessionsToSend,
  shelfKeyOf,
  shelfToSend,
} from "./sent"
import type { SessionNote } from "./session-notes"
import { sendSessionNotes, sessionNoteKey } from "./session-notes"
import { causedBy, copyHome, HomeForgotPhoneError } from "./sessions"
import type { SendReport } from "./shelf"
import { emptyReport, endedPart, sendKept, withoutReplacing } from "./shelf"
import type { StudioGoing } from "./studio-log"
import { sendStudio } from "./studio-log"

/** Why a drain ended short, as `failed`'s `why`. */
type DrainWhy = "full" | "refused" | "name-taken"

export type DrainPorts = {
  /** This phone's sessions and kept items (`./going`'s `readPhone`). */
  read: () => Promise<{
    local: ReadonlyArray<SessionRecord>
    kept: ReadonlyArray<Kept>
    /** The kept items cached as home's, each as `sent` names one (`shelfKeyOf`). */
    cached: ReadonlyArray<string>
  }>
  /** Sends what the owner removed from the shelf by hand (`./shelf-removals`). */
  sendRemovals: (send: HomeCall, report: SendReport) => Promise<void>
  /** The finished LeetType sessions home lacks under `pairing` (`./going`). */
  logGoing: () => Promise<ReadonlyArray<HomeSession>>
  /** What of Studio's record home lacks under `pairing` (`./going`). */
  studioGoing: () => Promise<StudioGoing>
  /** The written reflections home lacks under `pairing`, or is asked of again (`./going`). */
  reflectionsGoing: () => ReadonlyArray<Written>
  /**
   * Lets go of the written reflections past the offline set that home
   * answered, in this run, it holds (`./going`'s `letGoHeldReflections`).
   */
  letGoHeld: (answers: Answers) => void
  /** The asks for the next scene still to leave this phone (`./going`). */
  promptsGoing: () => ReadonlyArray<PendingAsk>
  /**
   * Lets go of the asks home answered, in this run, it holds, and marks the
   * scene notes they named as carried by them (`./going`'s
   * `letGoHeldPrompts`).
   */
  letGoHeldPrompts: (answers: Answers) => void
  /**
   * What is noted around the sessions, `local` this phone's, that home lacks
   * under `pairing` or is asked of again, and which is on the phone
   * (`./session-notes`).
   */
  sessionNotesGoing: (
    local: ReadonlyArray<SessionRecord>
  ) => KeyedGoing<SessionNote>
  /** Lets go of the older of those home answered, in this run, that it holds (`./session-notes`). */
  letGoHeldSessionNotes: (
    answers: Answers,
    local: ReadonlyArray<SessionRecord>
  ) => void
  /** The shop's hunches home didn't answer (`lib/shop-home`'s outbox). */
  hunchesGoing: () => ReadonlyArray<PendingHunch>
  /** Home answered these hunches, and refused those: the outbox hears it. */
  hunchesAnswered: (
    answered: ReadonlySet<string>,
    refused: ReadonlySet<string>
  ) => void
  /** The study notes home lacks under `pairing`, and those on the phone (`./going`). */
  notesGoing: () => Promise<KeyedGoing<StudyNote>>
  /**
   * Tells the stores whose records go as study notes what home now holds of
   * them (`./voice-held`'s `holdNotes`), so a full one's screen hears it may
   * make room (OS1).
   */
  holdNotes: () => void
  /** The grammar-lens entries home lacks as they are, and those on the phone (`./going`). */
  lensGoing: () => Promise<KeyedGoing<LensEntry>>
  /** The rest of Korean's record home lacks as it is, and what is on the phone (`./going`). */
  koreanGoing: () => Promise<KeyedGoing<KoreanEntry>>
  /** Joins home's paces and tally rows with the phone's first (`./korean-record`); absent where this run needn't. */
  joinKorean?: (
    send: HomeCall,
    report: LogReport,
    sent: Sent,
    stands: () => boolean
  ) => Promise<Sent>
  /** The pairing this run goes under (the link's id for it). */
  pairing: string
  /** Whether the phone is still under it: nothing leaves on its answers once it isn't. */
  stands: () => boolean
  storage: KeyedStorage | null
  /** The sessions copy (`./sessions`'s `copyHome`); a seam for tests. */
  copy?: (
    send: HomeCall,
    local: ReadonlyArray<SessionRecord>,
    offered: ReadonlySet<string>
  ) => Promise<CopyResult>
}

const failed = (why: DrainWhy): HomeExchanged => ({ kind: "failed", why })

/** How the sessions copy ended at `error`, when home answered it: said, not thrown. */
function answeredCopy(error: unknown): HomeExchanged | null {
  if (causedBy(error, HomeForgotPhoneError)) return { kind: "forgotten" }
  if (causedBy(error, SyncStoppedError)) throw new SyncStoppedError()
  if (error instanceof FileHostResponseError) {
    return unexpectedAnswer("a session", error.status)
  }
  // A 503 that is not home's busy, and a 404 for a copy gone since the plan.
  if (error instanceof FileHostNotConfiguredError) {
    return unexpectedAnswer("a session", 503)
  }
  return error instanceof SessionNotFoundError
    ? unexpectedAnswer("a session", 404)
    : null
}

/**
 * One log's sender (`./leetype-log`'s `sendLog`, `./studio-log`'s
 * `sendStudio`, `./notes`' `sendNotes`, `./lens-record`'s `sendLens`,
 * `./korean-record`'s `sendKorean`); `taken` is for those that send a log
 * event by event.
 */
type LogSender<T> = (
  going: T,
  send: HomeCall,
  report: LogReport,
  held: (key: string, digest: string) => void,
  taken: TakenEvents
) => Promise<void>

/** Whose turn it is among the finished sessions. */
const sessionTurns = createTurns(Infinity)

/**
 * Copies `session` home, a copy of its own, so one home fails at keeps none
 * of the others (ITEM1). Throws where home did not answer, and a stop or a
 * fault here.
 */
async function copyOne(
  send: HomeCall,
  ports: DrainPorts,
  session: SessionRecord,
  sent: Sent
): Promise<ItemEnd> {
  const copy = ports.copy ?? copyHome
  const local = [session]
  const error = await copy(send, local, offeredIn(local, sent)).then(
    ({ outcome }): unknown =>
      outcome.kind === "partial" ? outcome.error : null,
    (thrown: unknown): unknown => thrown ?? new Error("the sessions copy")
  )
  if (error === null) return WENT
  const ended = answeredCopy(error)
  if (ended === null) throw error
  // Home busy ends the copies, whatever the session (`unexpectedOf`).
  const isBusy = error instanceof FileHostResponseError && error.status === 429
  return ended.kind === "failed" && !isBusy ? ended : { kind: "ends", ended }
}

/**
 * Sends what changed. Throws `HomeUnansweredError` when home does not answer
 * the shelf or a log, what the sessions copy throws when it does not answer
 * that (`./runtime`'s `unanswered` reads both), and any fault on this phone
 * as it came. A stop (Stop, or the app going to the background) ends it
 * before the next request, as the link's `send` refuses one.
 */
export async function drainHome(
  send: HomeCall,
  ports: DrainPorts
): Promise<HomeExchanged> {
  // Before the shelf is read: one removed and kept again since goes after.
  const removals = emptyReport()
  await ports.sendRemovals(send, removals)
  const removalsEnded = endedPart(removals)
  if (removalsEnded !== null) return removalsEnded
  const { local, kept, cached } = await ports.read()
  let sent: Sent = readSent(ports.storage, ports.pairing)

  const changed = sessionsToSend(local, sent)
  const copied = await eachInTurn(
    sessionTurns,
    changed,
    ({ id }) => id,
    async (session): Promise<ItemEnd> => {
      const end = await copyOne(send, ports, session, sent)
      if (end.kind === "went") {
        sent = rememberSent(ports.storage, sent, {
          sessions: sessionsHeld([session]),
        })
      }
      return end
    }
  )
  if (copied.kind === "forgotten") return copied

  // What home holds or refused counts only while its item is still kept
  // here, or cached as home's: one removed and kept again is a keep of its own.
  const keys = new Set([...kept.map(shelfKeyOf), ...cached])
  sent = {
    ...sent,
    shelf: Object.fromEntries(
      Object.entries(sent.shelf).filter(([key]) => keys.has(key))
    ),
    refused: Object.fromEntries(
      Object.entries(sent.refused).filter(([key]) => keys.has(key))
    ),
  }
  const shelf = await shelfToSend(kept, sent)
  const report = emptyReport()
  const held: Record<string, string> = { ...shelf.held }
  const refused: Record<string, string> = {}
  try {
    const free = await withoutReplacing(
      shelf.changed,
      shelf.digests,
      send,
      report
    )
    await sendKept(free, send, report, (item, answer) => {
      const key = shelfKeyOf(item)
      ;(answer === "held" ? held : refused)[key] = shelf.digests[key] ?? ""
    })
  } finally {
    sent = rememberSent(ports.storage, sent, { shelf: held, refused })
  }
  const shelfEnded = endedPart(report)
  if (shelfEnded !== null) return shelfEnded
  let short: DrainWhy | null =
    report.full.size > 0
      ? "full"
      : report.refused + report.other + removals.other > 0
        ? "refused"
        : report.nameTaken > 0
          ? "name-taken"
          : null

  /**
   * Sends one log's `going`, remembering under `field` what home read back,
   * and keeping of a map `stays` names only what is still on the phone.
   */
  const part = async <T>(
    going: T,
    sender: LogSender<T>,
    field:
      | "leetype"
      | "studio"
      | "reflections"
      | "prompts"
      | "notes"
      | "lens"
      | "korean"
      | "sessionNotes",
    stays: Staying = {}
  ): Promise<HomeExchanged | null> => {
    const log = emptyLogReport()
    const readBack: Record<string, string> = {}
    // The events home took this run, and those of logs read back since.
    const events: Record<string, string> = {}
    const forgotten = new Set<string>()
    const from = sent.events
    const taken: TakenEvents = {
      took: (path, event) => {
        const as = fingerprintOf(event)
        return (
          events[path] === as || (!forgotten.has(path) && from[path] === as)
        )
      },
      take: (path, event) => {
        events[path] = fingerprintOf(event)
        forgotten.delete(path)
      },
      forget: (paths) => {
        for (const path of paths) {
          delete events[path]
          forgotten.add(path)
        }
      },
    }
    try {
      await sender(
        going,
        send,
        log,
        (key, digest) => {
          readBack[key] = digest
        },
        taken
      )
    } finally {
      sent = rememberSent(
        ports.storage,
        sent,
        { [field]: readBack, events },
        { ...stays, events: (path) => !forgotten.has(path) }
      )
    }
    if (log.refused + log.other + log.differs > 0) short ??= "refused"
    return endedPart(log)
  }
  /**
   * `part` for what leaves this phone on home's word: none of `going` counts
   * as home's from before it is sent, and `letGo` hears what home answered of
   * each in this run, however it ended (LOA1).
   */
  const partOnAnswer = <T>({
    going,
    keyOf,
    sender,
    field,
    onPhone,
    isHad,
    letGo,
  }: {
    readonly going: ReadonlyArray<T>
    /** The key `sent` knows one by, as `sender` tells it. */
    readonly keyOf: (item: T) => string
    readonly sender: LogSender<ReadonlyArray<T>>
    readonly field: "reflections" | "prompts" | "sessionNotes"
    readonly onPhone?: (key: string) => boolean
    /** Whether `sender` asks home for what stands of one, before it sends it: that home had it is remembered however the asking ends (NRB1). */
    readonly isHad?: (item: T) => boolean
    readonly letGo: (answers: Answers) => void
  }): Promise<HomeExchanged | null> => {
    const again = new Set(
      going.filter((item) => isHad?.(item) !== true).map(keyOf)
    )
    return leaveOnAnswer({
      forget: () => {
        if (!Object.keys(sent[field]).some((key) => again.has(key))) return
        sent = rememberSent(
          ports.storage,
          sent,
          {},
          { [field]: (key: string) => !again.has(key) }
        )
      },
      send: (heard) =>
        part(
          going,
          (items, call, log, answered, taken) =>
            sender(
              items,
              call,
              log,
              (key, said) => {
                heard(key, said)
                answered(key, said)
              },
              taken
            ),
          field,
          onPhone === undefined ? {} : { [field]: onPhone }
        ),
      stands: ports.stands,
      letGo,
    })
  }
  /**
   * `part` for a list whose records leave as room is made, between runs:
   * what home lacks, then what may leave next asked of it again (AHD1). One
   * home answers it doesn't hold as sent no longer counts as its, from then:
   * one may leave before the next is answered. One it gave no answer for
   * stays as it was, for the next run to ask.
   */
  const partAskingAhead = async <T>(
    { going, ahead = [], onPhone }: KeyedGoing<T>,
    keyOf: (item: T) => string,
    sender: LogSender<ReadonlyArray<T>>,
    field: "notes" | "lens"
  ): Promise<HomeExchanged | null> => {
    const asked = askedUnder(ports.pairing)
    let last = { isLacking: false }
    const telling: LogSender<ReadonlyArray<T>> = async (
      items,
      call,
      log,
      held,
      taken
    ) => {
      const tell = (key: string, digest: string): void => {
        asked.add(key)
        held(key, digest)
      }
      await sender(items, call, log, tell, taken)
      last = { isLacking: log.refused + log.differs > 0 }
    }
    const ended = await part(going, telling, field, { [field]: onPhone })
    if (ended !== null) return ended
    for (const item of ahead) {
      const oneEnded = await part([item], telling, field)
      if (oneEnded !== null) return oneEnded
      if (last.isLacking)
        sent = rememberSent(
          ports.storage,
          sent,
          {},
          { [field]: (key: string) => key !== keyOf(item) }
        )
    }
    return null
  }
  const logEnded = await part(await ports.logGoing(), sendLog, "leetype")
  if (logEnded !== null) return logEnded
  const studioEnded = await part(
    await ports.studioGoing(),
    sendStudio,
    "studio"
  )
  if (studioEnded !== null) return studioEnded
  const reflectionsEnded = await partOnAnswer({
    going: ports.reflectionsGoing(),
    keyOf: ({ id }) => id,
    sender: sendReflections,
    field: "reflections",
    letGo: ports.letGoHeld,
  })
  if (reflectionsEnded !== null) return reflectionsEnded
  const promptsEnded = await partOnAnswer({
    going: ports.promptsGoing(),
    keyOf: ({ stamp }) => stamp,
    sender: sendPrompts,
    field: "prompts",
    letGo: ports.letGoHeldPrompts,
  })
  if (promptsEnded !== null) return promptsEnded
  const around = ports.sessionNotesGoing(local)
  const aroundEnded = await partOnAnswer({
    going: around.going,
    keyOf: sessionNoteKey,
    sender: sendSessionNotes,
    field: "sessionNotes",
    onPhone: around.onPhone,
    isHad: (note) => note.isHad === true,
    letGo: (answers) => ports.letGoHeldSessionNotes(answers, local),
  })
  if (aroundEnded !== null) return aroundEnded
  const notes = await ports.notesGoing()
  let notesEnded: HomeExchanged | null
  try {
    // One, so home's records are read once at most (SNH1).
    const as = noteSent()
    notesEnded = await partAskingAhead(
      notes,
      studyNoteKey,
      (items, call, log, held) => sendNotes(items, call, log, held, as),
      "notes"
    )
  } finally {
    // What home holds of the notes, as this run has heard it, however the
    // part ended (OS1).
    ports.holdNotes()
  }
  if (notesEnded !== null) return notesEnded
  const lens = await ports.lensGoing()
  const lensEnded = await partAskingAhead(lens, lensKey, sendLens, "lens")
  if (lensEnded !== null) return lensEnded
  if (ports.joinKorean !== undefined) {
    const joined = emptyLogReport()
    sent = await ports.joinKorean(send, joined, sent, ports.stands)
    if (joined.refused > 0) short ??= "refused"
    const joinEnded = endedPart(joined)
    if (joinEnded !== null) return joinEnded
  }
  const korean = await ports.koreanGoing()
  const koreanEnded = await part(korean.going, sendKorean, "korean", {
    korean: korean.onPhone,
  })
  if (koreanEnded !== null) return koreanEnded
  const hunches = await sendHunches(
    ports.hunchesGoing(),
    send,
    (answered, refused) => {
      if (ports.stands()) ports.hunchesAnswered(answered, refused)
    }
  )
  if (hunches.ended !== null) return hunches.ended
  if (hunches.isRefused) short ??= "refused"

  if (copied.kind === "failed") return copied
  return short === null ? { kind: "synced" } : failed(short)
}
