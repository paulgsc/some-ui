/**
 * A desk of takes on the take pattern (`@some-ui/voice-capture`'s
 * `takePattern`): Rust Rounds' voice notes and LeetType's spoken answers.
 * The pattern records, plays a take back, and says how each take ended;
 * this is its store: each take's audio
 * on a shelf and its entry in a list, as the lens's desk keeps them
 * (`./runtime`).
 *
 * - **One current take per item** (`per: "one"`, Rust Rounds and LeetType),
 *   or many beside each other (the grammar lens, `DeskShape`). A Redo's take
 *   becomes the item's take and the one it supersedes an earlier take, in
 *   the same write (D2). Let go marks a take set aside (D3). Neither removes
 *   anything: both stay listed, with their audio, and go home as every take
 *   of their kind does.
 * - **Bounded as `./runtime`'s desk is** (HF5 #2180, #4276): what a full
 *   desk refuses a new take for is only takes home doesn't hold. The rows of
 *   those it holds stay, up to `limits.max`, their audio gone from here.
 * - **Where each take is kept**, and since when, is read from `kept` (MIC3):
 *   on this phone, going home while its copy waits in the voice lane, or on
 *   home since this phone heard home hold it. A desk whose kind no lane
 *   carries is never told, so each of its takes is kept on this phone.
 * - **Under `send: "on-confirm"`** (Studio's idea, ST26) each take is kept
 *   waiting (`waits`), on this phone alone, until the screen sends its item
 *   (`release`); the copy home reads only those sent (`./index`'s `kept`).
 *   Let go deletes a waiting take for good with its audio (`discard`, the
 *   owner's ruling on #2265), and nothing else: one already sent is never
 *   deleted here.
 * - **A take whose audio is not on this phone is heard from home** (`back`,
 *   LG1, RR6 #2237): one whose audio left once home held it, or an earlier
 *   note a refine card brings back. With no `back`, or none home gives, it
 *   can't play, and the pattern says so.
 */
import type { TakeScreen } from "@some-ui/intent-kit"
import { SOUNDBITE_MIN_MS } from "@some-ui/soundbites/contract"
import type {
  TakeShelf,
  HomeHolds,
  MicOwner,
  NoRoom,
  PatternTake,
  Player,
  StartRecording,
  TakeDeadlines,
  TakeKept,
  TakePattern,
  TakePatternOptions,
} from "@some-ui/voice-capture"
import {
  ON_PHONE,
  ONE_TAKE,
  shelveTake,
  takePattern,
} from "@some-ui/voice-capture"

import type { HeldEntry } from "@/lib/held-list"
import type { MarkFrom, MarkOwing } from "@/lib/voice-marks"
import { setAsideOwing } from "@/lib/voice-marks"

import type { Take, TakeLimits } from "./runtime"
import { heldOrGone, makesRoom, noRoomFor, takeAtHome } from "./runtime"

export type PatternTakesPorts = {
  /** The screen recording, as each take's outcome names it (CK2). */
  screen: TakeScreen
  startRecording: StartRecording
  audio: TakeShelf
  /** The kept takes, newest first. */
  takes: {
    read: () => Array<Take>
    /**
     * Lists `take` first, and marks the take it supersedes an earlier one,
     * in one write.
     */
    add: (take: Take, supersedes?: string | null) => void
    remove: (ids: ReadonlyArray<string>) => boolean
    /**
     * Marks a take set aside at `at` (ms since the epoch), keeping it. Says
     * whether the device stored it.
     */
    setAside: (id: string, at: number) => boolean
    /**
     * Removes these takes, of those still waiting for their item to be sent
     * (`waits`) and no others. Gives the ids removed, or null when the
     * device couldn't store it.
     */
    discard: (ids: ReadonlyArray<string>) => ReadonlyArray<string> | null
    /** Lets these waiting takes go home. Says whether the device stored it. */
    release: (ids: ReadonlyArray<string>) => boolean
  }
  /** A take whose audio is about to be written. */
  saving: (id: string) => void
  now: () => number
  newId: () => string
  /** Where this take is kept, from what home told this phone (`lib/home-link`). */
  kept: (id: string) => TakeKept
  /** What owes home a take's set-aside mark; the phone's unless a test gives its own. */
  marks?: MarkOwing | undefined
  /**
   * The store home is told the takes are kept in, for their set-aside marks;
   * null for a desk whose takes go home in no lane, or have no Let go.
   */
  from: MarkFrom | null
  /**
   * A take's audio from home, for one this phone does not hold (RR6); null
   * when home doesn't give it. Read at each play, so a lane wired later is
   * heard; absent where a test hears none.
   */
  back?: (() => ((id: string) => Promise<Blob | null>) | null) | undefined
  /** The kit's `audioPlayer` unless a test gives its own. */
  player?: Player | undefined
  /** The phone's one microphone unless a test gives its own. */
  owner?: MicOwner | undefined
  /** The microphone's deadlines unless a test gives its own. */
  deadlines?: TakeDeadlines | undefined
  /**
   * How often a take's level and time are read, the kit's own unless a test
   * gives its own: one that runs a whole minute ticks less often (SBT1).
   */
  tickMs?: number | undefined
}

/** The takes as the pattern lists them, newest first. */
type PatternTakes = {
  /** The same array while nothing changed. */
  readonly getSnapshot: () => ReadonlyArray<PatternTake>
  readonly subscribe: (listener: () => void) => () => void
}

export type PatternPhone = {
  readonly pattern: TakePattern
  readonly takes: PatternTakes
  /** Why no new take can be kept; null while there is room or it can be made. */
  readonly noRoom: () => NoRoom | null
  /**
   * Lets these takes go, with their audio: the sweep's, for audio that never
   * landed. Says whether the list stored it.
   */
  readonly letGo: (ids: ReadonlyArray<string>) => boolean
  /** Where takes are kept has changed: each row, and `noRoom`. */
  readonly recount: () => void
  /**
   * Deletes these takes for good, with their audio, of those still waiting
   * for their item (`send: "on-confirm"`), as the owner asked; says whether
   * the list stored it. One brought back that a later take on its line hides
   * was never what they were shown: it stays, and shows once that has gone.
   */
  readonly discard: (ids: ReadonlyArray<string>) => boolean
  /**
   * Clears up the drafts of items already sent, or replaced by the owner,
   * unasked: each still waiting is deleted for good, but one brought back
   * (`broughtBack`) that nobody replaced goes home set aside, so home keeps
   * it and nothing there hears it or files its words (C2929).
   */
  readonly drop: (ids: ReadonlyArray<string>) => void
  /**
   * Lets these waiting takes go home: the screen sent their item. Says
   * whether the list stored it.
   */
  readonly release: (ids: ReadonlyArray<string>) => boolean
}

const takenAt = (take: Take): number => take.takenAt

/**
 * How many takes an item keeps, which of them play, and when they go home:
 * `ONE_TAKE`'s unless a desk says.
 */
export type DeskShape = Pick<TakePatternOptions, "takes" | "play" | "send"> &
  Partial<Pick<TakePatternOptions, "letGo" | "waitsFor">> & {
    /**
     * Whether a take on this line still lands where it belongs written at any
     * later time; every line's does unless a desk says. One that doesn't is
     * lost as storage refuses it, never held (`HOLDS`, voice-capture's
     * `held-takes`).
     */
    readonly mayComeLate?: (line: string) => boolean
    /**
     * The line a take is kept on, asked as it is kept, where that turns on
     * what happened while it was said; what it answers unless a desk says.
     */
    readonly lineOf?: (answers: string) => string
  }

/** The pattern options a desk records under: its shape, and its cap on a take. */
export function deskPatternOptions(
  limits: TakeLimits,
  shape: DeskShape
): TakePatternOptions {
  return {
    ...ONE_TAKE,
    ...shape,
    limits: { minMs: SOUNDBITE_MIN_MS, maxMs: limits.maxMs },
  }
}

export function createPatternTakes(
  ports: PatternTakesPorts,
  limits: TakeLimits,
  shape: DeskShape = ONE_TAKE
): PatternPhone {
  const listeners = new Set<() => void>()
  const holds = shape.send === "on-confirm"
  /** Where a take is: on this phone alone while it waits for its item. */
  const keptOf = (take: Take): TakeKept =>
    take.waits === true ? ON_PHONE : ports.kept(take.id)
  const listed = (): ReadonlyArray<PatternTake> =>
    ports.takes.read().map((take): PatternTake => ({
      id: take.id,
      answers: take.line,
      durationMs: take.durationMs,
      recordedAt: new Date(take.takenAt).toISOString(),
      standing: take.standing ?? "current",
      // One home deleted is on neither, and says so (LA19).
      ...(take.deletedAt === undefined
        ? {
            kept: keptOf(take),
            ...(take.onHome === true ? { away: true as const } : {}),
            ...(take.onHome === true && take.soundless === true
              ? { soundless: true as const }
              : {}),
          }
        : { kept: null, deleted: new Date(take.deletedAt).toISOString() }),
      ...(take.waits === true
        ? {
            waits: true as const,
            ...(take.broughtBack === true
              ? { broughtBack: true as const }
              : {}),
            ...(shape.waitsFor === undefined
              ? {}
              : { waitsFor: shape.waitsFor }),
          }
        : {}),
    }))
  let snapshot = listed()
  const publish = (): void => {
    snapshot = listed()
    for (const listener of listeners) listener()
  }

  /** What home holds of `takes`, for the cap. */
  const atHome = (takes: ReadonlyArray<Take>): ((id: string) => HomeHolds) =>
    heldOrGone(takes, (id) => takeAtHome(ports.kept(id)))
  const noRoom = (): NoRoom | null => {
    const takes = ports.takes.read()
    return noRoomFor(takes, limits.max, atHome(takes), takenAt)
  }

  const letGo = (ids: ReadonlyArray<string>): boolean => {
    if (ids.length === 0) return true
    // The list first: audio whose entry stays would leave a silent take.
    const stored = ports.takes.remove(ids)
    if (stored) {
      // Ignored: its removal is noted, so the next sweep finishes one that failed.
      ports.audio.remove(ids).catch(() => undefined)
    }
    publish()
    return stored
  }

  const remove = (ids: ReadonlyArray<string>): boolean => {
    // The list first, as `letGo`; it removes only the waiting ones, and the
    // audio goes only for those.
    const removed = ports.takes.discard(ids)
    if (removed !== null && removed.length > 0) {
      // Ignored: its removal is noted, so the next sweep finishes one that failed.
      ports.audio.remove(removed).catch(() => undefined)
    }
    publish()
    return removed !== null && removed.length === ids.length
  }

  /** Those of `ids` still waiting that a start brought back and nobody replaced. */
  const back = (ids: ReadonlyArray<string>): ReadonlyArray<Take> =>
    ports.takes.read().filter(
      ({ id, waits, broughtBack, standing }) =>
        waits === true &&
        broughtBack === true &&
        // Set aside, a clean-up cut short left it before it could go.
        standing !== "earlier" &&
        ids.includes(id)
    )
  const without = (
    ids: ReadonlyArray<string>,
    spared: ReadonlyArray<Take>
  ): ReadonlyArray<string> =>
    ids.filter((id) => !spared.some((take) => take.id === id))

  /** LA13: set aside only once its mark is owed (`lib/voice-marks`). */
  const setAside = (id: string): boolean => {
    const at = ports.now()
    return setAsideOwing(
      id,
      ports.from,
      new Date(at).toISOString(),
      () => ports.takes.setAside(id, at),
      ports.marks
    )
  }

  const discard = (ids: ReadonlyArray<string>): boolean => {
    const all = ports.takes.read()
    // Hidden by a later one on its line, so never what the owner was shown.
    const hidden = back(ids).filter((take) =>
      all.some(
        (other) =>
          other.line === take.line &&
          other.standing === undefined &&
          other.takenAt > take.takenAt
      )
    )
    return remove(without(ids, hidden))
  }

  const drop = (ids: ReadonlyArray<string>): void => {
    const spared = back(ids)
    // Set aside before it may go: the owner never sent it, and nothing on home
    // is to hear it (D3). One the phone couldn't store so waits on, kept, for
    // the next clean-up, as one not let go does.
    const aside = spared.filter(
      ({ id, standing }) => standing === "set-aside" || setAside(id)
    )
    if (aside.length > 0) ports.takes.release(aside.map(({ id }) => id))
    remove(without(ids, spared))
  }

  const release = (ids: ReadonlyArray<string>): boolean => {
    if (ids.length === 0) return true
    const stored = ports.takes.release(ids)
    publish()
    return stored
  }

  const pattern = takePattern(
    {
      screen: ports.screen,
      startRecording: ports.startRecording,
      now: ports.now,
      owner: ports.owner,
      deadlines: ports.deadlines,
      tickMs: ports.tickMs,
      player: ports.player,
      keep: (take, answers, supersedes, done) => {
        if (noRoom() !== null) {
          done({ outcome: "full" })
          return
        }
        // RM1: a room not made keeps nothing, so the list never drops a
        // take at its cap to fit this one.
        const takes = ports.takes.read()
        const homeHas = atHome(takes)
        const room = makesRoom(
          takes,
          limits.max,
          (each) => homeHas(each) === "held",
          takenAt
        )
        if (room !== null && !letGo([room.id])) {
          done({ outcome: "failed" })
          return
        }
        const id = ports.newId()
        const item: Take = {
          id,
          line: shape.lineOf?.(answers) ?? answers,
          takenAt: ports.now(),
          durationMs: Math.round(take.durationMs),
          mimeType: take.mimeType,
          ...(holds ? { waits: true as const } : {}),
        }
        const entry: HeldEntry<Take> = { item, supersedes }
        const list = (): void => {
          ports.takes.add(item, supersedes)
          publish()
        }
        shelveTake(ports, id, take, entry, list, (result) => {
          done(
            result.outcome === "kept" || shape.mayComeLate?.(answers) !== false
              ? result
              : { outcome: result.outcome }
          )
        })
      },
      setAside: (id, done) => {
        const stored = setAside(id)
        if (stored) publish()
        done(stored)
      },
      discard: (id, done) => {
        // The owner's tap on that very take, shown.
        done(remove([id]))
      },
      audio: async (id) => {
        const here = await ports.audio.get(id)
        if (here !== null) return here
        const home = ports.back?.() ?? null
        return home === null ? null : home(id)
      },
    },
    deskPatternOptions(limits, shape)
  )

  return {
    pattern,
    takes: {
      getSnapshot: () => snapshot,
      subscribe(listener): () => void {
        listeners.add(listener)
        return (): void => {
          listeners.delete(listener)
        }
      },
    },
    noRoom,
    letGo,
    recount: publish,
    discard,
    drop,
    release,
  }
}
