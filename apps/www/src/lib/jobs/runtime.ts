/**
 * The Jobs wing's runtime: it owns the async work around `step` (reading a
 * picked digest, the push service's token) and decides which late result is
 * stale, and its forms' voice notes on the take pattern (`voice`). Screens
 * read `getSnapshot` and call the methods below.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { assertNever } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import { pacificDay, parseDigest } from "@some-ui/job-desk"
import {
  SOUNDBITE_MAX_MS,
  SOUNDBITE_MIN_MS,
} from "@some-ui/soundbites/contract"
import type {
  TakeShelf,
  MicOwner,
  Player,
  StartRecording,
  TakePattern,
  TakePatternOptions,
} from "@some-ui/voice-capture"
import {
  ONE_TAKE,
  openShelf,
  shelveTake,
  takePattern,
} from "@some-ui/voice-capture"

import type { HeldEntry } from "@/lib/held-list"
import { reportUnread } from "@/lib/held-list/aside"
import { shelfStart } from "@/lib/held-list/start"
import { letGoNoted } from "@/lib/sound-let-go"
import type { MarkOwing } from "@/lib/voice-marks"
import { setAsideOwing } from "@/lib/voice-marks"

import type { FormDraft, FormDrafts } from "./drafts"
import {
  askDraftOrNone,
  draftOf,
  draftRecordedBy,
  readDrafts,
  withDraft,
  writeDrafts,
} from "./drafts"
import type { Outgoing } from "./files"
import { decisionsFile, scoutsFile } from "./files"
import { formUse } from "./form-use"
import type { JobsRecordPort } from "./home"
import { deliveryView } from "./journey"
import type {
  Answer,
  Draft,
  JobsAction,
  JobsState,
  Outcome,
  PickRef,
  ScoutDraft,
  ShareKind,
  VoiceNote,
} from "./model"
import { EMPTY, step, UNTOUCHED_MAX } from "./model"
import type { NoticeKind } from "./notice"
import { NOTICE_KINDS } from "./notice"
import { readOn } from "./standing"
import {
  openStored,
  readVoiceEntry,
  THIS_BUILD,
  voiceAside,
  writeStored,
} from "./stored"
import {
  askOf,
  askOwner,
  draftedOf,
  draftVoice,
  MAX_ANSWER_VOICE,
} from "./voice-forms"

/** Reading a picked file: nothing in hand, reading, or not a digest (and why). */
type Importing =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "rejected"; problem: string }

export type JobsSnapshot = {
  state: JobsState
  importing: Importing
  /** The storage could not be read: the record shows, and refuses changes. */
  readOnly: boolean
  /** The last change the phone refused to keep, said once. */
  problem: string | null
  /** What the pick forms hold that isn't kept yet (`./drafts`). */
  drafts: FormDrafts
  /** Whether this phone can be told of each kind of notice (`./notice`). */
  notice: NoticeView
}

/** What the notice's controls show, one per kind. */
export type NoticeView = {
  /** The controls are shown: this build can ask, and has not found it can't. */
  readonly offered: boolean
  /** The kind turned on that waits on Android's prompt, or the push service. */
  readonly asking: NoticeKind | null
  /**
   * Why the last ask came to nothing, in the person's terms, said under
   * each kind it turned off.
   */
  readonly why: {
    readonly kinds: ReadonlyArray<NoticeKind>
    readonly reason: "not-allowed" | "failed"
  } | null
}

/** What asking the push service for this phone's token came to. */
export type NoticeAsked =
  | { readonly kind: "token"; readonly token: string }
  /** This build can't be told: the control is withdrawn. */
  | { readonly kind: "unavailable" }
  | { readonly kind: "not-allowed" }
  | { readonly kind: "failed" }

/** The push service, on the Android app only (`./notice-native`). */
export type NoticePort = {
  /** Asks for this install's token, with Android's permission first. */
  register: () => Promise<NoticeAsked>
}

export type JobsPorts = {
  /** What owes home a note's set-aside mark; the phone's unless a test gives its own. */
  marks?: MarkOwing | undefined
  storage: KeyedStorage
  audio: TakeShelf
  saving: (id: string) => void
  /** Whether this page load put the note's audio on the shelf. */
  isFresh: (id: string) => boolean
  startRecording: StartRecording
  now: () => Date
  /** The local calendar day of `at`, `YYYY-MM-DD`. */
  dayOf: (at: Date) => string
  newId: () => string
  /** Whether home keeps the days a decisions file said, with its share, once it says (#4395). */
  homeTakesUntouched?: () => Promise<boolean>
  /** Whether home keeps a message I read on a job board, once it says (#4715). */
  homeTakesMessages?: () => Promise<boolean>
  /** The push service, where this build has one. */
  notice?: NoticePort
  /** Hears the page shown and hidden, at once and on each change. */
  onVisibility?: ((listener: () => void) => () => void) | undefined
  /** The kit's `audioPlayer` unless a test gives its own. */
  player?: Player | undefined
  /** The phone's one microphone unless a test gives its own. */
  owner?: MicOwner | undefined
}

export type JobsRuntime = {
  getSnapshot: () => JobsSnapshot
  subscribe: (listener: () => void) => () => void
  /** Reads `file` as a digest. A later pick wins over one still being read. */
  open: (file: Blob) => void
  /**
   * Adds an event to the record; false when it doesn't fit or wasn't kept.
   * Once kept, it clears the form draft it came from.
   */
  record: (event: Draft) => boolean
  /**
   * Records that I read `pick` through, once a local day; false when it was
   * already read today, or wasn't kept. Opening a pick does this unasked, so
   * a reading the phone can't keep says nothing.
   */
  read: (pick: PickRef) => boolean
  /** Keeps what `owner`'s form holds, or clears it with null. */
  draft: (owner: string, draft: FormDraft | null) => void
  /**
   * `owner`'s form is on the screen, its notes to play and let go, until the
   * function this gives is called: none of them leaves it meanwhile (#2443).
   */
  formOpen: (owner: string) => () => void
  /** Adds a scout, with an id of its own and the voice notes it names. */
  addScout: (scout: ScoutDraft, voice: ReadonlyArray<string>) => boolean
  /** Records what happened to an application, dated today. */
  addOutcome: (fingerprint: string, event: Outcome) => boolean
  /**
   * Takes back the outcome recorded as `outcomeId`; false when no standing
   * outcome has that id, or it wasn't kept.
   */
  withdrawOutcome: (outcomeId: string) => boolean
  /**
   * Answers the outcome or reply recorded as `outcomeId`: I did my part
   * (`done`, the default), I scheduled its next step, or not this one and
   * why, with my own words if I said some (JOBMAIL-STEP). False when nothing
   * waits under that id, or it wasn't kept.
   */
  answerOutcome: (outcomeId: string, answer?: Answer, note?: string) => boolean
  /**
   * Keeps what a message on a job board asks, pasted from there, for the
   * daily run to draft an answer to, or null when it asks for nothing, which
   * settles the reply `outcomeId` as done (#4715). False when it wasn't kept.
   */
  readMessage: (outcomeId: string, asks: string | null) => boolean
  /**
   * The forms' voice notes on the take pattern: each take answers its form's
   * owner (`pickOwner`, `SCOUT_OWNER`). Redo keeps the note it records
   * again, out of the draft (D2); Let go sets a draft's note aside, kept
   * (D3); a note the record names stays as it is.
   */
  voice: TakePattern
  /**
   * Lets each voice note in `homeHolds` leave the phone, entry and audio
   * (LG1): also the let-go of those home deleted for good (LA19), the event
   * that names each staying in the log. False when the phone couldn't store
   * that, so the note and its audio stayed.
   */
  letGo: (homeHolds: ReadonlySet<string>) => boolean
  /**
   * `letGo` of the notes home deleted for good (LA19), once a start has read
   * the shelf, which may hold one the record lacks (KS1); false when it
   * couldn't.
   */
  letGoDeleted: (deleted: ReadonlySet<string>) => Promise<boolean>
  /**
   * Finishes letting go of audio whose removal was cut short (SWP1), and
   * finds the notes the record lacks beside their audio (KS1).
   */
  sweep: () => void
  /**
   * Turns one kind of notice on or off. On asks the push service for this
   * phone's token; the next exchange with home files it (`./home`).
   */
  wantNotice: (kind: NoticeKind, on: boolean) => void
  /**
   * The person read the change the record refused and closed it, so the
   * next refusal, though it says the same, is said again.
   */
  dismissProblem: () => void
  /**
   * Home said which version it runs (RFA1): what another one refused is sent
   * again with the next exchange.
   */
  homeIs: (version: string) => void
  /** The record one exchange with home reads and answers (`./home`). */
  keeping: JobsRecordPort
}

/** The voice notes the phone keeps until home holds them: a minute each. */
export const JOB_VOICE_NOTES = 40

/**
 * The forms' choice of the pattern's options: many notes a form, beside
 * each other, each played; a note is a take of a soundbite's length.
 */
const JOB_VOICE_OPTIONS: TakePatternOptions = {
  ...ONE_TAKE,
  takes: { per: "many", max: JOB_VOICE_NOTES, full: "refuse" },
  limits: { minMs: SOUNDBITE_MIN_MS, maxMs: SOUNDBITE_MAX_MS },
}

const IDLE: Importing = { kind: "idle" }

const DRAFT_NOT_KEPT =
  "This phone couldn’t keep what you typed, so it lasts only while Jobs stays open. Free some space."
const READ_ONLY =
  "This phone can't read its jobs record, so it isn't changing it."
const NOT_KEPT = "This phone couldn't keep that. Free some space and try again."

export function createJobsRuntime(ports: JobsPorts): JobsRuntime {
  const opened = openStored(ports.storage)
  let state: JobsState = opened.kind === "kept" ? opened.state : EMPTY
  const readOnly = opened.kind === "unreadable"
  let importing: Importing = IDLE
  let problem: string | null = null
  const keptDrafts = readDrafts(ports.storage)
  let drafts = keptDrafts.drafts
  const forms = formUse(ports.storage, ports.now, () => Object.keys(drafts))
  /** The start has read the shelf, so the notes only it had are listed. */
  let hasStarted = false
  let picks = 0
  const listeners = new Set<() => void>()
  let notice: NoticeView = {
    offered: ports.notice !== undefined,
    asking: null,
    why: null,
  }
  /** The latest ask: an earlier one's answer is stale. */
  let asks = 0

  /** The record's notes as this page load found them. */
  const saved = new Map(state.voice.map((note) => [note.id, note]))
  /** The notes the stored record lacks, whose entries the shelf has. */
  let lacks: ReadonlySet<string> = new Set()
  /** What each note with an entry beside its audio superseded, by id. */
  const over = new Map<string, string | null>()

  const audio = letGoNoted(() => ports.storage, "jobs", ports.audio)

  const voice = takePattern(
    {
      screen: "jobs.notes",
      startRecording: ports.startRecording,
      now: () => ports.now().getTime(),
      owner: ports.owner,
      player: ports.player,
      keep: (take, owner, supersedes, done) => {
        const id = ports.newId()
        const item: VoiceNote = {
          id,
          mimeType: take.mimeType,
          durationMs: Math.round(take.durationMs),
          owner,
          at: ports.now().toISOString(),
        }
        const entry: HeldEntry<VoiceNote> = { item, supersedes }
        const list = (): void => showNote(entry)
        shelveTake({ audio, saving: ports.saving }, id, take, entry, list, done)
      },
      // LA13: set aside only once its mark is owed (`lib/voice-marks`).
      setAside: (id, done) => {
        const at = ports.now().toISOString()
        done(
          setAsideOwing(
            id,
            state.voice.some((n) => n.id === id && askOf(n.owner) !== null)
              ? "jobs-answer"
              : "jobs",
            at,
            () => commit({ type: "voice-set-aside", id, at }),
            ports.marks
          )
        )
      },
      audio: (id) => audio.get(id),
    },
    JOB_VOICE_OPTIONS
  )
  // A form left on the screen is in use for as long as the app is: as its
  // notes play or go, and as the app is shown or put away, the last this
  // hears before Android may end it.
  voice.subscribe(forms.seen)
  // Lifetime: the page's own, as this runtime is made once per page load.
  ports.onVisibility?.(forms.seen)

  const snapshotNow = (): JobsSnapshot => ({
    state,
    importing,
    readOnly,
    problem,
    drafts,
    notice,
  })
  let snapshot = snapshotNow()
  const publish = (): void => {
    snapshot = snapshotNow()
    for (const listener of listeners) listener()
  }

  /**
   * Stores `next`: whole, or, where that doesn't fit, without the notes the
   * record lacks, which the shelf has, so one long note never keeps a small
   * change, or a note home holds, from being stored. False when neither was.
   */
  function stored(next: JobsState): boolean {
    if (writeStored(ports.storage, next)) {
      lacks = new Set()
      return true
    }
    if (lacks.size === 0) return false
    const voice = next.voice.filter(({ id }) => !lacks.has(id))
    return writeStored(ports.storage, { ...next, voice })
  }

  /**
   * Writes beside its audio what became of each note since `before` (KS1):
   * the record may be killed before it is saved so, or lack the note. Nothing
   * is written of one whose entry a start has cleared.
   */
  function noteChanged(before: JobsState): void {
    const was = new Map(before.voice.map((note) => [note.id, note]))
    for (const item of state.voice) {
      const then = was.get(item.id)
      if (then === undefined || then === item) continue
      const entry = { item, supersedes: over.get(item.id) ?? null }
      audio.note(item.id, entry).catch((error: unknown) =>
        reportFailure({
          port: "jobs (a note's entry beside its audio)",
          error: toIntentError(error),
        })
      )
    }
  }

  /**
   * Applies `action`, keeping the result first; false if it changed nothing.
   * A `quiet` one neither raises nor clears a problem: nobody asked for it.
   */
  function commit(action: JobsAction, quiet = false): boolean {
    const next = step(state, action)
    if (next === state) return false
    if (readOnly || !stored(next)) {
      if (quiet) return false
      problem = readOnly ? READ_ONLY : NOT_KEPT
      publish()
      return false
    }
    const before = state
    state = next
    noteChanged(before)
    if (!quiet) problem = null
    publish()
    return true
  }

  /**
   * Shows a voice note whose audio and entry are on the shelf (KS1). Kept
   * there, it is in the record from now on though storage refused the write:
   * the next change with the room writes it with the rest.
   */
  function showNote({ item, supersedes }: HeldEntry<VoiceNote>): void {
    if (state.voice.some(({ id }) => id === item.id)) return
    over.set(item.id, supersedes)
    if (!showSaid({ type: "voice-kept", note: item, supersedes }))
      lacks = new Set([...lacks, item.id])
  }

  /** Shows what an entry says, and whether the record took it. */
  function showSaid(action: JobsAction): boolean {
    const took = commit(action, true)
    if (took) problem = null
    else {
      const before = state
      state = step(state, action)
      noteChanged(before)
    }
    publish()
    return took
  }

  /**
   * Asks the push service for this phone's token, for the kind the person
   * turned on; `null`: nobody pressed anything, so a failure is not shown.
   */
  const askForToken = async (
    port: NoticePort,
    kind: NoticeKind | null
  ): Promise<void> => {
    asks += 1
    const mine = asks
    const quiet = kind === null
    if (kind !== null) {
      notice = { ...notice, asking: kind, why: null }
      publish()
    }
    const asked = await port.register()
    if (mine !== asks) return
    notice = { ...notice, asking: null }
    switch (asked.kind) {
      case "token": {
        commit({ type: "notice-token", token: asked.token }, quiet)
        break
      }
      case "unavailable": {
        notice = { offered: false, asking: null, why: null }
        for (const each of NOTICE_KINDS) {
          commit({ type: "notice-wanted", kind: each, wanted: false }, true)
        }
        break
      }
      case "not-allowed":
      case "failed": {
        // One permission and one token serve every kind. Android's no turns
        // off each kind on that home holds no token for; a failure, each
        // kind on only while this phone holds no token either, since no
        // other ask is left to get one. Each says why.
        if (kind !== null) {
          const { token, kinds: of } = state.home.notice
          const kinds = NOTICE_KINDS.filter(
            (each) =>
              each === kind ||
              (of[each].wanted &&
                of[each].filed === null &&
                (asked.kind === "not-allowed" || token === null))
          )
          notice = { ...notice, why: { kinds, reason: asked.kind } }
          for (const each of kinds) {
            commit({ type: "notice-wanted", kind: each, wanted: false }, true)
          }
        }
        break
      }
      default: {
        assertNever(asked)
      }
    }
    publish()
  }

  // A draft the phone can't keep still holds while the page is open, and
  // says so; clearing one that then comes back says nothing.
  const setDraft = (owner: string, draft: FormDraft | null): void => {
    const next = withDraft(drafts, owner, draft)
    if (next === drafts) return
    drafts = next
    forms.used(owner)
    const kept =
      !readOnly && keptDrafts.writable && writeDrafts(ports.storage, drafts)
    if (draft !== null) {
      if (!kept) problem = DRAFT_NOT_KEPT
      else if (problem === DRAFT_NOT_KEPT) problem = null
    }
    publish()
  }

  const stamp = (): { id: string; at: string } => ({
    id: ports.newId(),
    at: ports.now().toISOString(),
  })

  /** Records `event`, and lets go of the draft it settles. */
  const record = (event: Draft): boolean => {
    if (!commit({ type: "record", event, stamp: stamp() })) return false
    const owner = draftRecordedBy(event)
    if (owner !== null) setDraft(owner, null)
    return true
  }

  /**
   * Answers `outcomeId`, with what I read on its board when given (#4715):
   * both or neither, the answer a moment later, so the run sees it came after.
   */
  const answerWith = (
    outcomeId: string,
    answer: Answer,
    note: string | undefined,
    read: { asks: string | null } | null
  ): boolean => {
    const answered: Draft = {
      type: "answered",
      outcomeId,
      ...answer,
      ...(note?.trim() ? { note: note.trim() } : {}),
      ...saidWhy(outcomeId, answer),
    }
    if (read === null) return record(answered)
    const first = stamp()
    const isKept = commit({
      type: "record-all",
      events: [
        {
          event: { type: "message-read", outcomeId, asks: read.asks },
          stamp: first,
        },
        {
          event: answered,
          stamp: {
            ...stamp(),
            at: new Date(Date.parse(first.at) + 1).toISOString(),
          },
        },
      ],
    })
    if (isKept) setDraft(askOwner(outcomeId), null)
    return isKept
  }

  const answerOutcome: JobsRuntime["answerOutcome"] = (
    outcomeId,
    answer = { answer: "done" },
    note
  ) => {
    // A paste I hadn't sent off goes with the ask's draft, so the record takes
    // it too. Home trims U+0085, and would refuse one left with nothing.
    const typed = draftOf(drafts, askOwner(outcomeId), "ask")?.asks?.trim()
    const isPaste = (typed ?? "").replace(/\u0085/g, "").trim() !== ""
    return answerWith(
      outcomeId,
      answer,
      note,
      answer.answer !== "later" && typed !== undefined && isPaste
        ? { asks: typed }
        : null
    )
  }

  const read = async (file: Blob, pick: number): Promise<void> => {
    let text: string
    try {
      text = await file.text()
    } catch {
      text = ""
    }
    if (pick !== picks) return
    const parsed = parseDigest(text)
    importing = parsed.ok ? IDLE : { kind: "rejected", problem: parsed.problem }
    if (
      !parsed.ok ||
      !commit({
        type: "opened",
        digest: parsed.value,
        at: ports.now().toISOString(),
        drafted: draftedOf(drafts),
      })
    ) {
      publish()
    }
  }

  /**
   * The file of `kind` an exchange files with home now: what no file that
   * reached its road carried, and what a run missed besides
   * (`deliveryView`), so a file the run never read goes again.
   */
  const fileFor = (kind: ShareKind, at: Date): Outgoing => {
    const from = deliveryView(state, kind, at)
    return kind === "decisions"
      ? decisionsFile(from, ports.dayOf(at), at.toISOString())
      : scoutsFile(from, at)
  }

  // A token can change under the app (FCM rotates them): ask again on each
  // start while any notice is on, so home holds the current one.
  const anyWanted = (): boolean =>
    NOTICE_KINDS.some((kind) => state.home.notice.kinds[kind].wanted)
  if (ports.notice !== undefined && anyWanted()) {
    void askForToken(ports.notice, null)
  }

  /**
   * Why I let `outcomeId` pass, said aloud: the last notes its form holds, as
   * many as home takes, those before them going home beside them; none for any
   * other answer.
   */
  function saidWhy(
    outcomeId: string,
    { answer }: Answer
  ): { voice?: ReadonlyArray<string> } {
    const said = draftVoice(state, askOwner(outcomeId))
      .map(({ id }) => id)
      .slice(-MAX_ANSWER_VOICE)
    return answer === "no-go" && said.length > 0 ? { voice: said } : {}
  }

  function letGo(homeHolds: ReadonlySet<string>): boolean {
    const ids = state.voice.map((n) => n.id).filter((id) => homeHolds.has(id))
    if (ids.length === 0) return true
    // An entry the phone couldn't drop keeps its audio, so the voice lane
    // still finds it.
    if (!commit({ type: "voice-held", ids }, true)) return false
    // Ignored: its removal is noted, so `sweep` finishes one that failed.
    audio.remove(ids).catch(() => undefined)
    return true
  }

  const start = shelfStart(() => {
    const named = (): Array<string> => state.voice.map((n) => n.id)
    return audio
      .finish(named)
      .then(async () => {
        const found = new Map<string, HeldEntry<VoiceNote>>()
        await openShelf({
          audio,
          aside: voiceAside(ports.storage),
          unread: (count) => reportUnread("jobs voice notes", count),
          named: () => saved.keys(),
          // Out of the draft there, still in it here: the record was killed
          // before it was saved so.
          isBehind: (id, value) =>
            saved.get(id)?.standing === undefined &&
            readVoiceEntry(value)?.item.standing !== undefined,
          fresh: (id) => ports.isFresh(id) || audio.owed().includes(id),
          hold: (value) => {
            const entry = readVoiceEntry(value)
            if (entry === null) return
            const { filed, ...item } = entry.item
            // Filed by an event the record was killed before it was saved
            // with, it isn't: its form is recorded again. One from a record
            // moved aside was, though that event isn't in this one's log.
            // One of a form given up on names no event, and is dated as it
            // was said: home may hold it so already, so it stays filed.
            const isFiled =
              entry.aside === true ||
              (filed !== undefined && filed.at === item.at) ||
              state.log.some(({ at }) => at === filed?.at)
            found.set(item.id, isFiled ? entry : { ...entry, item })
          },
        })
        // As they were said: found in no order, and a note said again for
        // another that comes after it would leave both in the draft.
        const show = (entry: HeldEntry<VoiceNote>): void => {
          if (!found.delete(entry.item.id)) return
          const before = found.get(entry.supersedes ?? "")
          if (before !== undefined) show(before)
          showNote(entry)
        }
        const said = [...found.values()]
        said.sort((a, b) => (a.item.at ?? "").localeCompare(b.item.at ?? ""))
        for (const entry of said) show(entry)
        for (const { item, supersedes } of said) {
          const now = state.voice.find(({ id }) => id === item.id)
          if (now?.standing !== undefined || item.standing === undefined)
            continue
          over.set(item.id, supersedes)
          showSaid({ type: "voice-as-noted", note: item })
        }
        hasStarted = true
        return true
      })
      .catch((error: unknown) => {
        reportFailure({
          port: "jobs voice sweep",
          error: toIntentError(error),
        })
        return false
      })
  })

  return {
    // Bookkeeping nobody asked for: quiet.
    homeIs(version): void {
      commit({ type: "home-is", version }, true)
    },
    keeping: {
      state: () => state,
      answered(held, refused): void {
        commit({ type: "home-answered", held, refused })
      },
      merged: (events, whole, lacks) =>
        commit({ type: "home-record", events, whole, lacks }),
      // Files the notes of forms given up on (#2443), now the log has all home
      // holds: a record reset, or a pick another phone took, reads as lapsed
      // before that. Bookkeeping nobody asked for: quiet.
      // Nor before the shelf is read: it may have a later note of the form's.
      recordWhole(): void {
        if (!hasStarted) return
        const { answers } = voice.getSnapshot()
        const inUse = new Set(forms.inUse())
        if (answers !== null) inUse.add(answers)
        commit(
          {
            type: "forms-given-up",
            today: pacificDay(ports.now()),
            inUse,
          },
          true
        )
      },
      fetched(digests, runs): void {
        const action: JobsAction = {
          type: "fetched",
          digests,
          ...(runs === undefined ? {} : { runs }),
          at: ports.now().toISOString(),
          drafted: draftedOf(drafts),
        }
        // Only that home answered, and what its runs did, copies of home's
        // that nobody asked for: quiet.
        commit(action, step(state, action).digests === state.digests)
      },
      // Copies of home's that nobody asked for: quiet.
      briefsFetched(files, after, unread): void {
        commit(
          { type: "briefs-fetched", files, after, unread, build: THIS_BUILD },
          true
        )
      },
      outgoing: (kind) => fileFor(kind, ports.now()),
      takesMessages: () =>
        ports.homeTakesMessages?.() ?? Promise.resolve(false),
      takesUntouched: () =>
        ports.homeTakesUntouched?.() ?? Promise.resolve(false),
      // Home holds it, so it is shared and has arrived, in one change: a
      // record of one without the other would file it again. Both at one
      // instant (`./journey`).
      filed(kind, file, saysDays = false): boolean {
        const shared = stamp()
        return commit({
          type: "record-all",
          events: [
            {
              event: {
                type: "shared",
                kind,
                day: ports.dayOf(new Date(shared.at)),
                file: file.name,
                through: file.through,
                voice: [],
                ...(kind === "decisions" &&
                file.untouched.length <= UNTOUCHED_MAX &&
                saysDays
                  ? { untouched: file.untouched }
                  : {}),
              },
              stamp: shared,
              since: file.since,
              untouched: file.untouched,
            },
            {
              event: { type: "arrived", shareId: shared.id },
              stamp: { id: ports.newId(), at: shared.at },
            },
          ],
        })
      },
      fileRefused({ kind, says }): void {
        commit({ type: "file-refused", kind, says })
      },
      fileTaken(name): void {
        commit({ type: "file-taken", name })
      },
      noticed(action): void {
        commit(action, true)
      },
    },
    wantNotice(kind, on): void {
      const changed = commit({ type: "notice-wanted", kind, wanted: on })
      // Turning off what is already off changes nothing, unless an ask for
      // it is under way (one a record that can't be kept still starts):
      // that is let go all the same (WT1).
      if (!changed && !on && notice.asking !== kind) return
      if (!on) {
        // An ask for this kind, or any with no kind left on, is let go: its
        // answer, a token or a failure, is not kept or said.
        const asking = notice.asking === kind
        if (asking || !anyWanted()) asks += 1
        notice = {
          ...notice,
          asking: asking ? null : notice.asking,
        }
        publish()
        // A kind still on that waits on a token is asked for in its own
        // name, so a no or a failure is said under its switch; never the
        // kind just let go, which a record that couldn't keep its off still
        // reads as on.
        const still = NOTICE_KINDS.find(
          (each) => each !== kind && state.home.notice.kinds[each].wanted
        )
        if (
          asking &&
          still !== undefined &&
          state.home.notice.token === null &&
          ports.notice !== undefined
        ) {
          void askForToken(ports.notice, still)
        }
        return
      }
      if (ports.notice !== undefined) void askForToken(ports.notice, kind)
    },
    dismissProblem(): void {
      problem = null
      publish()
    },
    getSnapshot: () => snapshot,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    open(file): void {
      picks += 1
      importing = { kind: "reading" }
      publish()
      void read(file, picks)
    },
    record,
    read(pick): boolean {
      const today = ports.dayOf(ports.now())
      if (readOn(state, pick.day, pick.pickId, today, ports.dayOf)) return false
      return commit(
        { type: "record", event: { type: "read", ...pick }, stamp: stamp() },
        true
      )
    },
    draft: setDraft,
    formOpen: forms.open,
    addScout: (scout, voice) =>
      record({
        type: "scout",
        scout: { ...scout, id: `sc-${ports.newId().slice(0, 8)}` },
        voice,
      }),
    addOutcome: (fingerprint, event) =>
      commit({
        type: "record",
        event: {
          type: "outcome",
          fingerprint,
          event,
          on: ports.dayOf(ports.now()),
          note: "",
        },
        stamp: stamp(),
      }),
    withdrawOutcome: (outcomeId) =>
      commit({
        type: "record",
        event: { type: "outcome-withdrawn", outcomeId },
        stamp: stamp(),
      }),
    answerOutcome,
    readMessage: (outcomeId, asks): boolean => {
      const owner = askOwner(outcomeId)
      const draft = draftOf(drafts, owner, "ask")
      if (asks === null)
        return answerWith(outcomeId, { answer: "done" }, draft?.note, { asks })
      if (!record({ type: "message-read", outcomeId, asks: asks.trim() }))
        return false
      // The paste is kept: what I began of an answer stays as it was.
      if (draft !== null)
        setDraft(owner, askDraftOrNone({ ...draft, asks: null }))
      return true
    },
    voice,
    letGo,
    letGoDeleted: async (deleted): Promise<boolean> => {
      if (readOnly || !(await start.read()) || !letGo(deleted)) return false
      // Its audio may be here with no entry this build can read (KS1).
      const listed = new Set(state.voice.map(({ id }) => id))
      await audio.remove(
        (await audio.ids()).filter((id) => deleted.has(id) && !listed.has(id))
      )
      return true
    },
    sweep: (): void => void start.begin(),
  }
}
