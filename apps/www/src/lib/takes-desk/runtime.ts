/**
 * A desk of takes answering prompts on `@some-ui/voice-capture`'s take kit
 * (Studio's idea answers, `lib/idea-takes`): each kept take's audio on a
 * shelf and its entry in a list. The kit
 * records how each take ended. The desks on the take pattern (`./pattern`)
 * share its bounds (`makesRoom`, `noRoomFor`, `takeAtHome`).
 *
 * - **Bounded on what home doesn't hold** (HF5 #2180, #4276). A take's audio
 *   leaves once home holds it (`lib/audio-leaves`); its row stays, up to
 *   `limits.max` rows, each take at most `limits.maxMs`. At the most a new
 *   take lets the oldest row home holds the take of go (`atHome`); with none
 *   held it is refused and `noRoom` says so. Rows leave otherwise only by
 *   `letGo`, for a take whose audio never landed.
 * - **Every take's end is said** (VC2 and VC3, `@some-ui/voice-capture`'s
 *   `properties.ts`). `ended` names how each take ended and the line it was
 *   started on, apart from `reset`'s hush, so a caller that moved on still
 *   hears that a take it left was kept or lost.
 * - **The last take is the item's.** `reset` forgets it, so the next item
 *   starts with none; a take still being kept when that happens is kept, but
 *   is not the next item's last. `kept` names every take kept, for the
 *   record to count on the item it was started on.
 */
import { makesRoomFor } from "@some-ui/core-utils"
import type { TakeScreen } from "@some-ui/intent-kit"
import { SOUNDBITE_MIN_MS } from "@some-ui/soundbites/contract"
import type {
  TakeShelf,
  HomeHolds,
  MicOwner,
  NoRoom,
  RecordingFailure,
  StartRecording,
  TakeDeadlines,
  TakeEnding,
  TakeKept,
  TakeKitView,
  TakeView,
} from "@some-ui/voice-capture"
import {
  noRoomWhile,
  shelveTake,
  TAKE_ENDING_WORDS,
  lostUnseen,
  takeEndingSaid,
  takeKit,
} from "@some-ui/voice-capture"

import type { HeldEntry } from "@/lib/held-list"

/** What a kit desk shows of its takes. */
type KitTakeSnapshot = {
  take: TakeView
  /** Said once beside the button: how the last take ended, or why none can. */
  said: string | null
  /** The last take kept since the last `reset`. */
  last: { id: string; durationMs: number } | null
  /**
   * The last take kept, whatever item it was started on: a take cut off by
   * leaving lands after `reset`.
   */
  kept: { id: string; durationMs: number } | null
  /** Why no new take can be kept; null while there is room or it can be made. */
  noRoom: NoRoom | null
}

/** How many takes a desk keeps, and how long each runs at most. */
export type TakeLimits = { readonly max: number; readonly maxMs: number }

/**
 * One kept take: what it answers, and when. `line` is a grammar-lens line's
 * id or a LeetType prompt's `<file>#<screen>`; the name stays so takes
 * already kept still read.
 */
export type Take = {
  id: string
  line: string
  takenAt: number
  durationMs: number
  mimeType: string
  /**
   * Out of its item's view, kept (`./pattern`): superseded by a Redo (D2)
   * or set aside (D3). Absent for the item's take, and on every kit desk's.
   */
  standing?: "earlier" | "set-aside"
  /**
   * When it was set aside (ms since the epoch), written with its standing
   * and never after: home's mark is sent with it (MIC2). Absent on one not
   * set aside, and on one set aside before the desk noted when.
   */
  setAsideAt?: number
  /**
   * On a desk whose takes wait for their item to be sent (`send:
   * "on-confirm"`, Studio's idea, ST26): true until the screen sends it
   * (`release`), so nothing copies it home before then. Absent once sent,
   * and on every other desk's take.
   */
  waits?: true
  /**
   * On such a desk: true once a start brought it back, still waiting, the
   * list lacking it (KS1). What was said or sent before that was without it,
   * so a clean-up of drafts sends it home set aside instead of deleting it, unless it
   * was said again since (`./pattern`'s `drop`).
   */
  broughtBack?: true
  /**
   * True once the take's audio has left this phone, so no sweep reads it as
   * lost: once home holds it, the take then heard from home (LG1, #4276), or
   * once home deleted it for good (`letGoDeleted`, #2579), the take then
   * heard from nowhere. Written once the audio has gone, or, of one home
   * deleted, just before (`lib/audio-leaves`); absent otherwise.
   */
  onHome?: true
  /**
   * When this phone heard home deleted it for good (`letGoDeleted`, LA19),
   * ms since the epoch: the row then says so. Written with `onHome` or after
   * it, and never again; absent otherwise.
   */
  deletedAt?: number
  /**
   * True once home said it let its recording go: an interview take's, as its
   * week closed (C560). Its row says so, and it plays from nowhere. One home
   * only answers it has no sound for says so by where it is kept (OHS1).
   */
  soundless?: true
}

export type TakesPorts = {
  /** The screen recording, as each take's outcome names it (CK2). */
  screen: TakeScreen
  startRecording: StartRecording
  audio: TakeShelf
  /** The kept takes, newest first. */
  takes: {
    read: () => Array<Take>
    add: (take: Take) => void
    remove: (ids: ReadonlyArray<string>) => boolean
  }
  /** A take whose audio is about to be written. */
  saving: (id: string) => void
  now: () => number
  newId: () => string
  /** Whether home holds this take's audio, read back (`lib/home-link`). */
  atHome: (id: string) => HomeHolds
  /** The phone's one microphone unless a test gives its own. */
  owner?: MicOwner | undefined
  /** The microphone's deadlines unless a test gives its own. */
  deadlines?: TakeDeadlines | undefined
}

/**
 * How a take ended, whatever `reset` has hushed since: every take that
 * starts ends in exactly one, `seq` counting them. For `blocked`, why is in
 * the snapshot's `blocked`.
 */
type TakeEnded = {
  readonly seq: number
  /** What the take was started on (`start`'s `reading`). */
  readonly line: string
  readonly end: TakeEnding
  /** The kept take's id, when `end` is `kept`. */
  readonly id: string | null
  /** Kept, and the microphone never heard talking in it (MIC8, D4). */
  readonly unheard: boolean
  /** Held to be tried again, so the app's notice says it (VC6). */
  readonly held?: true
}

export type DeskSnapshot = KitTakeSnapshot & {
  /** The last take to end, never hushed. */
  readonly ended: TakeEnded | null
  /** Why the microphone refused the last take, while it is refused. */
  readonly blocked: RecordingFailure | null
}

/** The port, and the sweep's way to let takes go (`takesDesk`). */
export type PhoneTakes = {
  getSnapshot: () => DeskSnapshot
  subscribe: (listener: () => void) => () => void
  /** Starts a take answering `line`. */
  start: (line: string) => void
  /** Ends a take under way and keeps it. */
  stop: () => void
  /** The item is done: a take under way is kept, and the last is forgotten. */
  reset: () => void
  /** Lets these takes go, with their audio; says whether the list stored it. */
  letGo: (ids: ReadonlyArray<string>) => boolean
  /** Says `noRoom` again: what home holds has changed. */
  recount: () => void
  /** Whether home holds take `id`, as last read back (`atHome`). */
  held: (id: string) => boolean
}

/**
 * Whether home holds a take, so it may make room at a desk's cap (HF5): only
 * one on home. A take going home is on this phone alone until home holds it,
 * and letting it go would lose it (MIC3). One whose place isn't known yet is
 * `unread` (PO1): it leaves no sooner, and no screen says home hasn't it.
 * Every desk reads what home holds through this.
 */
export function takeAtHome({ place }: TakeKept): HomeHolds {
  if (place === "home") return "held"
  return place === "unknown" ? "unread" : "notHeld"
}

/**
 * `atHome` over `takes`, one whose audio has left for home held whatever
 * this phone is paired with now: nothing of it is here to send again.
 */
export function heldOrGone(
  takes: ReadonlyArray<Take>,
  atHome: (id: string) => HomeHolds
): (id: string) => HomeHolds {
  const gone = new Set(takes.flatMap(({ id, onHome }) => (onHome ? [id] : [])))
  return (id) => (gone.has(id) ? "held" : atHome(id))
}

/**
 * The item a new one makes room by letting go at `max`: the oldest by `at`
 * of those home holds (`held`), or null while there is room or home holds
 * none. The takes' and LeetType's answer notes' (`lib/leetype-takes`), over
 * core-utils' `makesRoomFor`, the one rule word sets make room by too.
 *
 * **RM1: making room never drops what home lacks.**
 * - _Claim:_ at a store's cap, a new take or note is kept only once the
 *   letting go of the one `makesRoom` names was stored; when it was not, the
 *   keep ends `failed` and adds nothing, so the list's bound
 *   (`boundedList`, which slices past its limit) never drops another.
 * - _Family:_ every cap that makes room through `makesRoom` (the kit desk,
 *   `createTakes`; the pattern desk, `./pattern`; the scene notes,
 *   `lib/scene-voice`; LeetType's answer notes) × the letting go stored or
 *   refused × the new entry stored or refused.
 * - _Proof:_ each store's test "keeps nothing when the room it makes … is
 *   not stored (RM1)" (`__tests__/runtime.test.ts`, `__tests__/pattern.test.ts`,
 *   `lib/scene-voice/runtime.test.ts`); LeetType's notes refuse first
 *   (`phoneSpokenTakes().note`).
 */
export function makesRoom<T extends { readonly id: string }>(
  items: ReadonlyArray<T>,
  max: number,
  held: (id: string) => boolean,
  at: (item: T) => number
): T | null {
  return makesRoomFor(items, max, 1, (item) => held(item.id), at)?.[0] ?? null
}

/** Why `items` keep nothing new at `max`, by the rule `makesRoom` lets go by. */
export const noRoomFor = <T extends { readonly id: string }>(
  items: ReadonlyArray<T>,
  max: number,
  atHome: (id: string) => HomeHolds,
  at: (item: T) => number
): NoRoom | null =>
  noRoomWhile<T>(
    (leaves) => makesRoomFor(items, max, 1, leaves, at) !== null,
    (item) => atHome(item.id)
  )

const takenAt = (take: Take): number => take.takenAt

/** The kit's take as the desk's port shows it. */
function viewOf(take: TakeKitView): TakeView {
  return take.kind === "recording"
    ? { kind: "recording", elapsedMs: take.elapsedMs }
    : take
}

export function createTakes(ports: TakesPorts, limits: TakeLimits): PhoneTakes {
  const listeners = new Set<() => void>()
  let last: KitTakeSnapshot["last"] = null
  let kept: KitTakeSnapshot["kept"] = null
  // Bumped by `reset`: a take started before it is not the new item's.
  let item = 0
  /** The item the take under way was started on. */
  let takingItem = 0
  // Reset hushes the last take's outcome, which was about the item before.
  let quiet = false

  const held = (id: string): boolean => ports.atHome(id) === "held"
  const noRoom = (): NoRoom | null => {
    const takes = ports.takes.read()
    return noRoomFor(
      takes,
      limits.max,
      heldOrGone(takes, ports.atHome),
      takenAt
    )
  }

  /** Lets these takes go, with their audio; says whether the list stored it. */
  const letGo = (ids: ReadonlyArray<string>): boolean => {
    if (ids.length === 0) return true
    // The list first: audio whose entry stays would leave a silent take.
    const stored = ports.takes.remove(ids)
    if (stored) {
      if (last && ids.includes(last.id)) last = null
      // Ignored: its removal is noted, so the next sweep finishes one that failed.
      ports.audio.remove(ids).catch(() => undefined)
    }
    publish()
    return stored
  }

  const kit = takeKit(
    {
      screen: ports.screen,
      startRecording: ports.startRecording,
      now: ports.now,
      owner: ports.owner,
      deadlines: ports.deadlines,
      keep: (take, line, done) => {
        const id = ports.newId()
        const forItem = takingItem
        const current = (): boolean => forItem === item
        const durationMs = Math.round(take.durationMs)
        if (noRoom() !== null) {
          done({ outcome: "full" })
          return
        }
        const takes = ports.takes.read()
        const atHome = heldOrGone(takes, ports.atHome)
        const room = makesRoom(
          takes,
          limits.max,
          (each) => atHome(each) === "held",
          takenAt
        )
        // RM1: a room not made keeps nothing, so the list never drops a
        // take at its cap to fit this one.
        if (room !== null && !letGo([room.id])) {
          done({ outcome: "failed" })
          return
        }
        const entered: Take = {
          id,
          line,
          takenAt: ports.now(),
          durationMs,
          mimeType: take.mimeType,
        }
        const entry: HeldEntry<Take> = {
          item: entered,
          supersedes: null,
        }
        const list = (): void => {
          ports.takes.add(entered)
          kept = { id, durationMs }
          if (current()) last = kept
        }
        shelveTake(ports, id, take, entry, list, done)
      },
    },
    { minMs: SOUNDBITE_MIN_MS, maxMs: limits.maxMs }
  )

  const snapshotOf = (): DeskSnapshot => {
    const { take, ended, blocked } = kit.getSnapshot()
    const atRest = take.kind === "idle"
    return {
      take: viewOf(take),
      // Why the microphone refuses is said whatever was hushed.
      said:
        // One lost once the screen had gone, or held to be tried again, is
        // the shell's to say (VC6).
        atRest &&
        ended !== null &&
        !lostUnseen(ended) &&
        (blocked !== null || !quiet)
          ? takeEndingSaid(TAKE_ENDING_WORDS, ended)
          : null,
      last,
      kept,
      noRoom: noRoom(),
      ended:
        ended === null
          ? null
          : {
              seq: ended.seq,
              line: ended.answers,
              end: ended.ending,
              id: ended.id,
              unheard: ended.unheard,
              ...(ended.held === true ? { held: true as const } : {}),
            },
      blocked,
    }
  }
  let snapshot = snapshotOf()
  const publish = (): void => {
    snapshot = snapshotOf()
    for (const listener of listeners) listener()
  }
  kit.subscribe(publish)

  return {
    getSnapshot: () => snapshot,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    start: (reading): void => {
      if (snapshot.take.kind !== "idle" || snapshot.noRoom !== null) return
      takingItem = item
      quiet = false
      kit.start(reading)
    },
    stop: (): void => {
      kit.stop()
    },
    letGo,
    recount: (): void => {
      if (noRoom() !== snapshot.noRoom) publish()
    },
    held,
    reset: (): void => {
      item += 1
      kit.leave()
      last = null
      quiet = true
      publish()
    },
  }
}
