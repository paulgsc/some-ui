/**
 * A desk of takes on the phone: the audio on a shelf of its own and the
 * takes in a list, one runtime per page load. Two runtimes sit on it:
 *
 * - `takesDesk`: the take kit's (`./runtime`), Studio's idea answers
 *   (`lib/idea-takes`).
 * - `patternDesk`: the take pattern's (`./pattern`), with Redo and Let go:
 *   Rust Rounds' notes (`lib/rust-rounds`), LeetType's spoken answers
 *   (`lib/leetype-takes`) and the grammar lens's takes (`lib/lens-takes`).
 *
 * A desk whose takes go home as voice notes (`lib/home-link/voice-copy`,
 * HF5 #2180) is told where each is kept (`keptWhere`): what home holds may
 * make room, and a pattern desk's rows say where each take is (MIC3). A desk
 * no lane tells keeps every take on this phone, and says so. A desk whose
 * audio leaves (`audioLeaves`: Rust Rounds, RR6 #2237, and both weeks'
 * takes, #3997) lets each take's
 * audio go once home holds it (`letGo`), keeping the take listed, and hears
 * it from home after (`audioFrom`). Phone-only (`build.paths.ts`).
 */
import { localStorageOrNull } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import { SOUNDBITE_BITS_PER_SECOND } from "@some-ui/soundbites/contract"
import type {
  HomeHolds,
  NoRoom,
  PatternTake,
  Player,
  TakeKept,
  TakePattern,
} from "@some-ui/voice-capture"
import {
  audioPlayer,
  micRecorder,
  ON_PHONE,
  savingShelf,
} from "@some-ui/voice-capture"

import { boundedList } from "@/lib/bounded-list"
import type { SoundShelf } from "@/lib/sound-let-go"
import { letGoNoted } from "@/lib/sound-let-go"
import type { MarkFrom } from "@/lib/voice-marks"
import { setAsideOwing } from "@/lib/voice-marks"

import type { DeskShape, PatternPhone, PatternTakesPorts } from "./pattern"
import { createPatternTakes } from "./pattern"
import type { PhoneTakes, Take, TakeLimits } from "./runtime"
import { createTakes, takeAtHome } from "./runtime"

export type { DeskSnapshot, PhoneTakes, Take } from "./runtime"
export { makesRoom, noRoomFor, takeAtHome } from "./runtime"

const STANDINGS: ReadonlyArray<unknown> = [undefined, "earlier", "set-aside"]

const isTake = (value: unknown): value is Take =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "id") === "string" &&
  typeof Reflect.get(value, "line") === "string" &&
  typeof Reflect.get(value, "takenAt") === "number" &&
  typeof Reflect.get(value, "durationMs") === "number" &&
  typeof Reflect.get(value, "mimeType") === "string" &&
  STANDINGS.includes(Reflect.get(value, "standing")) &&
  ["undefined", "number"].includes(typeof Reflect.get(value, "setAsideAt")) &&
  ["undefined", "true"].includes(String(Reflect.get(value, "waits"))) &&
  ["undefined", "true"].includes(String(Reflect.get(value, "onHome"))) &&
  ["undefined", "number"].includes(typeof Reflect.get(value, "deletedAt"))

/** Whether a take is in its item's view: neither recorded again nor set aside. */
export const inView = (take: Take): boolean => take.standing === undefined

/**
 * Whether a take may go home: every take, but on a desk whose takes wait
 * for their item (`send: "on-confirm"`), only once the screen sent it.
 */
export const sent = (take: Take): boolean => take.waits !== true

/** What either desk offers besides its runtime. */
type DeskShelf = {
  /**
   * Finishes letting go of audio whose removal was cut short (SWP1), but
   * for audio that was leaving because home holds it, which only the next
   * `letGo` finishes, and lets go of a take whose audio never landed. Best
   * effort, and nothing waits on it.
   */
  readonly sweep: () => void
  /**
   * The takes in their items' view, newest first, each with its audio: null
   * when it is gone, and `read` false when the shelf could not be read, so
   * that take, whose audio may still be there, is not counted as gone with
   * the export. A take a Redo recorded again (D2) or Let go set aside (D3)
   * is kept and goes home, but is out of what routines read, so it is not
   * exported.
   */
  readonly forExport: () => Promise<
    Array<{ take: Take; audio: Blob | null; read: boolean }>
  >
  /**
   * The take kept on `line` at or after `since` (ms since the epoch), the
   * earliest such; null when this phone holds none.
   */
  readonly keptOn: (line: string, since: number) => string | null
  /**
   * The takes as kept, newest first, for the copy home: on a desk whose
   * takes wait for their item (`send: "on-confirm"`), only those sent.
   */
  readonly kept: () => ReadonlyArray<Take>
  /** How many takes the desk holds against its cap, waiting ones included. */
  readonly held: () => number
  /** The ids of the audio on this phone. */
  readonly stored: () => Promise<ReadonlyArray<string>>
  /** A take's audio, or null when it is gone. */
  readonly audio: (id: string) => Promise<Blob | null>
  /**
   * Where each take is kept, from the voice notes' lane
   * (`lib/home-link/voice-held`): those home holds may make room for a new
   * take, and a pattern desk's rows say it (MIC3).
   */
  readonly keptWhere: (where: (id: string) => TakeKept) => void
  /**
   * On a desk whose audio leaves (`audioLeaves`), once a way to hear it from
   * home is wired (`audioFrom`): lets the audio of each take `homeHolds`
   * names go from this phone, keeping the take listed and marked `onHome`
   * first (LG1). Anywhere else it does nothing.
   */
  readonly letGo: (homeHolds: ReadonlySet<string>) => Promise<void>
  /**
   * Lets the audio of each sent take `deleted` names go from this phone,
   * on any desk: home deleted those notes for good (#2579), so nothing is
   * to be heard of them again. The take stays listed and is marked `onHome`
   * and `deletedAt` first (LG1). A take still waiting for its item is a
   * draft and is never named by a receipt. Resolves true, or rejects when
   * the phone could store the mark nowhere, so the audio stayed.
   */
  readonly letGoDeleted: (deleted: ReadonlySet<string>) => Promise<boolean>
  /** Where a take whose audio is not on this phone is heard from: home's. */
  readonly audioFrom: (back: (id: string) => Promise<Blob | null>) => void
  /**
   * Sets aside take `id`, one already sent (it no longer `waits`), at `at`
   * (ISO 8601), with its set-aside mark owed under the desk's `from`
   * through `setAsideOwing` (LA13): a take an answer said again replaced,
   * once its idea is sent again (ST26, #2579). It stays listed, with its
   * audio. `absent` when this desk lists no such sent take; otherwise
   * whether it is set aside (already, or now).
   */
  readonly setAsideSent: (id: string, at: string) => boolean | "absent"
  /**
   * Sets aside take `id`, one still waiting for an item nothing can send
   * now (an answer said again whose idea was set aside on home, #2805), at
   * `at`, its mark owed as `setAsideSent` owes it. It still waits until the
   * screen releases it, and then goes home set aside. `absent` when this
   * desk lists no such waiting take; otherwise whether it is set aside.
   */
  readonly setAsideWaiting: (id: string, at: string) => boolean | "absent"
}

export type TakesDesk = DeskShelf & { readonly phone: () => PhoneTakes }

export type PatternDesk = DeskShelf & { readonly phone: () => PatternPhone }

type DeskOptions = {
  /** The list's `localStorage` key and the shelf's database. */
  readonly key: string
  /** The screen recording, as each take's outcome names it (CK2). */
  readonly screen: string
  readonly dbName: string
  readonly limits: TakeLimits
  /**
   * The store home is told the takes are kept in, for their set-aside marks
   * (`lib/voice-marks`); null for takes that go home in no lane, or have
   * no Let go.
   */
  readonly from: MarkFrom | null
  /**
   * Each take's audio leaves this phone once home holds it, and is heard
   * from home after (Rust Rounds, RR6; both weeks, #3997): the take stays listed. Without it,
   * every take's audio stays until the take does.
   */
  readonly audioLeaves?: true | undefined
  /** The audio's shelf: on this device unless a test gives one in memory. */
  readonly shelf?: ReturnType<typeof savingShelf> | undefined
}

type PatternDeskOptions = DeskOptions & {
  /** How many takes an item keeps, and which play: one each unless said. */
  readonly shape?: DeskShape | undefined
}

/** The shelf's own cap: a full desk of full-length takes at the soundbites' bitrate. */
function maxBytes(limits: TakeLimits): number {
  return limits.max * (limits.maxMs / 1000) * (SOUNDBITE_BITS_PER_SECOND / 8)
}

/** What a runtime needs of the desk, and what it gives back. */
type Runtime = {
  readonly letGo: (ids: ReadonlyArray<string>) => boolean
  readonly recount: () => void
}

/** A desk's list: the pattern's, and the mark that a take's audio left. */
type DeskList = PatternTakesPorts["takes"] & {
  /**
   * Marks these takes as heard from home (`onHome`), once each, and with
   * `deletedAt` as deleted by home then, once each. Says whether the device
   * stored it.
   */
  readonly markOnHome: (
    ids: ReadonlyArray<string>,
    deletedAt?: number
  ) => boolean
}

/** The desk's list in `localStorage` under `key`, at most `max` takes long. */
export function deskList(key: string, max: number): DeskList {
  const list = boundedList(key, max, isTake)
  return {
    markOnHome: (ids, deletedAt): boolean =>
      list.update((take) => {
        if (!ids.includes(take.id)) return take
        const deleted =
          deletedAt !== undefined && take.deletedAt === undefined
            ? { deletedAt }
            : {}
        return take.onHome === true && !("deletedAt" in deleted)
          ? take
          : { ...take, onHome: true, ...deleted }
      }),
    read: list.read,
    add: (take, supersedes): boolean =>
      list.put(
        take,
        ({ id }) => id === take.id,
        (other) =>
          other.id === supersedes ? { ...other, standing: "earlier" } : other
      ) !== "unwritable",
    remove: (ids): boolean => list.remove(({ id }) => ids.includes(id)),
    // Only a take that never left the phone can be deleted for good (ST26):
    // this is the one place that holds it.
    discard: (ids): ReadonlyArray<string> | null => {
      const waiting = list
        .read()
        .filter(({ id, waits }) => waits === true && ids.includes(id))
        .map(({ id }) => id)
      if (waiting.length === 0) return []
      return list.remove(({ id }) => waiting.includes(id)) ? waiting : null
    },
    release: (ids): boolean =>
      list.update((take) => {
        if (take.waits !== true || !ids.includes(take.id)) return take
        const { waits: _sent, ...released } = take
        return released
      }),
    // A take set aside once keeps the time it was first let go.
    setAside: (id, at): boolean =>
      list.update((take) =>
        take.id === id && take.standing !== "set-aside"
          ? { ...take, standing: "set-aside", setAsideAt: at }
          : take
      ),
  }
}

/** `DeskShelf.keptOn` over `takes`. */
export function keptOn(
  takes: ReadonlyArray<Take>,
  line: string,
  since: number
): string | null {
  return (
    takes
      .filter((take) => take.line === line && take.takenAt >= since)
      .sort((a, b) => a.takenAt - b.takenAt)[0]?.id ?? null
  )
}

/**
 * What says a take's audio left for home where the list couldn't be written
 * with it (IA3): an empty blob on the take's own shelf, which removing the
 * audio makes the room for. Its id says all: the take's, and when home
 * deleted it, if that is why it left.
 */
const LEFT = "left:"
const leftId = (id: string, deletedAt?: number): string =>
  `${LEFT}${deletedAt === undefined ? "" : String(deletedAt)}:${id}`

/**
 * The take `stored`, an id on the shelf, says left; null for a take's own
 * audio. One written otherwise still says its take left, so it stays listed.
 */
function leftOf(
  stored: string
): { readonly id: string; readonly deletedAt?: number } | null {
  if (!stored.startsWith(LEFT)) return null
  const rest = stored.slice(LEFT.length)
  const at = rest.indexOf(":")
  const id = rest.slice(at + 1)
  const deletedAt = Number(rest.slice(0, Math.max(at, 0)))
  return deletedAt > 0 ? { id, deletedAt } : { id }
}

function desk<R extends Runtime>(
  options: DeskOptions,
  make: (
    ports: PatternTakesPorts & {
      readonly player: Player
      readonly atHome: (id: string) => HomeHolds
    }
  ) => R
): DeskShelf & { readonly phone: () => R } {
  const list = deskList(options.key, options.limits.max)
  /** Takes whose audio left, which the list couldn't be written with (`LEFT`). */
  const left = new Map<string, { readonly deletedAt?: number }>()
  const takes: DeskList = {
    ...list,
    read: () =>
      list.read().map((take) => {
        const went = left.get(take.id)
        return went === undefined ? take : { ...take, onHome: true, ...went }
      }),
  }
  // Nothing keeps it free; the device's measured budget (`withRoom`) still
  // refuses a take the phone has no room for.
  const shelf =
    options.shelf ??
    savingShelf({
      dbName: options.dbName,
      maxBytes: maxBytes(options.limits),
    })

  let onShelf: SoundShelf | null = null
  const sound = (): SoundShelf =>
    (onShelf ??= letGoNoted(localStorageOrNull, options.key, shelf.shelf()))

  // On this phone until the voice notes' lane says otherwise.
  let where: (id: string) => TakeKept = () => ON_PHONE
  // No way back from home until the lane wires one (`audioFrom`).
  let back: ((id: string) => Promise<Blob | null>) | null = null
  let runtime: R | null = null
  const phone = (): R => {
    runtime ??= make({
      screen: options.screen,
      startRecording: micRecorder({
        bitsPerSecond: SOUNDBITE_BITS_PER_SECOND,
      }),
      audio: sound(),
      takes,
      saving: shelf.saving,
      player: audioPlayer,
      now: () => Date.now(),
      newId: () => crypto.randomUUID(),
      kept: (id) => where(id),
      from: options.from,
      atHome: (id) => takeAtHome(where(id)),
      back: () => back,
    })
    return runtime
  }

  /** Sets aside take `id` where `which` lists it, its mark owed first. */
  const setAsideWhere = (
    id: string,
    at: string,
    which: (take: Take) => boolean
  ): boolean | "absent" => {
    const take = takes.read().find((each) => each.id === id && which(each))
    if (take === undefined) return "absent"
    if (take.standing === "set-aside") return true
    const stored = setAsideOwing(id, options.from, at, () =>
      takes.setAside(id, Date.parse(at))
    )
    if (stored) runtime?.recount()
    return stored
  }

  /** The ids of the audio here, once what left is read from beside it. */
  const audioHere = async (): Promise<ReadonlyArray<string>> => {
    const here: Array<string> = []
    for (const stored of await sound().ids()) {
      const went = leftOf(stored)
      if (went === null) {
        here.push(stored)
        continue
      }
      const { id, ...how } = went
      left.set(id, { ...left.get(id), ...how })
    }
    return here
  }

  /** Writes what left into the list, once it can be, and takes it off the shelf. */
  const settleLeft = async (): Promise<void> => {
    if (left.size === 0) return
    const settled = [...left].filter(([id, { deletedAt }]) =>
      takes.markOnHome([id], deletedAt)
    )
    for (const [id] of settled) left.delete(id)
    // Ignored: left on the shelf, one says again what the list does.
    await shelf
      .shelf()
      .remove(
        settled.flatMap(([id, { deletedAt }]) =>
          deletedAt === undefined
            ? [leftId(id)]
            : [leftId(id), leftId(id, deletedAt)]
        )
      )
      .catch(() => undefined)
  }

  /**
   * Marks these takes as heard from home, in the list or, where storage
   * has no room for that, beside their audio (IA3).
   */
  const mark = async (
    ids: ReadonlyArray<string>,
    deletedAt?: number
  ): Promise<void> => {
    if (takes.markOnHome(ids, deletedAt)) return
    for (const id of ids) {
      await shelf.shelf().put(leftId(id, deletedAt), new Blob([]))
      left.set(id, {
        ...left.get(id),
        ...(deletedAt === undefined ? {} : { deletedAt }),
      })
    }
  }

  /**
   * Lets the audio of each sent take `holds` names go, keeping the take
   * listed and marked `onHome` first (LG1), and `deletedAt` with it when
   * given: `letGo`'s, once home holds them, and `letGoDeleted`'s, once home
   * deleted them. Rejects when the phone could store the mark nowhere, so
   * nothing went. A removal for the first isn't noted (SWP1), so no start
   * finishes it: home may have lost the recording since (IA1). The next
   * `letGo` does.
   */
  const release = async (
    holds: ReadonlySet<string>,
    deletedAt?: number
  ): Promise<void> => {
    const names = (): ReadonlyArray<Take> =>
      takes.read().filter((take) => take.waits !== true && holds.has(take.id))
    // Nothing named: the shelf isn't opened.
    if (names().length === 0) return
    const stored = await audioHere()
    // Read again, with what the shelf says left.
    const named = names()
    const unmarkedOf = (take: Take): boolean =>
      take.onHome !== true ||
      (deletedAt !== undefined && take.deletedAt === undefined)
    // Marked earlier too, while its audio is still here: a removal that
    // failed after the mark is done on this pass.
    const going = named.filter(
      (take) => unmarkedOf(take) || stored.includes(take.id)
    )
    if (going.length === 0) return
    // LG1: the mark first, so audio is never gone from a take that still
    // reads as this phone's alone; one kept nowhere throws, and nothing goes.
    const unmarked = going.filter(unmarkedOf)
    if (unmarked.length > 0)
      await mark(
        unmarked.map(({ id }) => id),
        deletedAt
      )
    runtime?.recount()
    const here = going.map(({ id }) => id).filter((id) => stored.includes(id))
    if (here.length > 0) {
      await (deletedAt === undefined ? shelf.shelf() : sound()).remove(here)
    }
    await settleLeft()
  }

  return {
    phone,
    sweep: (): void => {
      const audio = sound()
      // Listed first: a take that lands meanwhile is then neither listed
      // here nor silent.
      const listed = takes.read()
      // First, what left is read from beside the audio (IA3).
      audioHere()
        // One heard from home, or deleted by it, is listed without its audio.
        .then(() =>
          audio.finish(() =>
            takes.read().flatMap(({ id, onHome }) => (onHome ? [] : [id]))
          )
        )
        .then(audioHere)
        .then((stored) => {
          // A take heard from home is not silent: its audio left on purpose.
          const away = new Set(
            takes.read().flatMap(({ id, onHome }) => (onHome ? [id] : []))
          )
          const silent = listed
            .map(({ id }) => id)
            .filter((id) => !away.has(id) && !stored.includes(id))
          if (left.size > 0) runtime?.recount()
          // Through the runtime, so a screen showing the takes sees them go.
          if (silent.length > 0) phone().letGo(silent)
          return settleLeft()
        })
        .catch((error: unknown) => {
          reportFailure({
            port: "takes desk sweep",
            error: toIntentError(error),
          })
        })
    },
    forExport: (): ReturnType<DeskShelf["forExport"]> => {
      const audio = sound()
      return Promise.all(
        takes
          .read()
          .filter((take) => inView(take) && sent(take))
          .map(async (take) => {
            try {
              return { take, audio: await audio.get(take.id), read: true }
            } catch {
              return { take, audio: null, read: false }
            }
          })
      )
    },
    keptOn: (line, since): string | null => keptOn(takes.read(), line, since),
    kept: () => takes.read().filter(sent),
    held: () => takes.read().length,
    stored: audioHere,
    audio: (id) => sound().get(id),
    keptWhere: (next): void => {
      where = next
      runtime?.recount()
    },
    letGo: async (holds): Promise<void> => {
      if (options.audioLeaves !== true || back === null) return
      await release(holds)
    },
    letGoDeleted: async (deleted): Promise<boolean> => {
      await release(deleted, Date.now())
      return true
    },
    audioFrom: (next): void => {
      back = next
    },
    setAsideSent: (id, at) => setAsideWhere(id, at, sent),
    setAsideWaiting: (id, at) => setAsideWhere(id, at, (each) => !sent(each)),
  }
}

/** A desk on the take kit (`./runtime`): Studio's idea answers. */
export function takesDesk(options: DeskOptions): TakesDesk {
  return desk(options, (ports) => createTakes(ports, options.limits))
}

/** A desk on the take pattern (`./pattern`): Redo and Let go. */
export function patternDesk(options: PatternDeskOptions): PatternDesk {
  return desk(options, (ports) =>
    createPatternTakes(ports, options.limits, options.shape)
  )
}

/** A pattern desk's takes, and why it keeps no new one: a screen's snapshot. */
export type PatternPortSnapshot = {
  readonly takes: ReadonlyArray<PatternTake>
  readonly noRoom: NoRoom | null
}

/**
 * A pattern desk as a screen's port: its pattern, and a snapshot of its
 * takes and room that is the same object while neither changed. It reads
 * only the desk's phone, so the phone page draws it on a simulated one.
 */
export function patternPort(desk: {
  readonly phone: () => Pick<PatternPhone, "pattern" | "takes" | "noRoom">
}): {
  readonly pattern: TakePattern
  readonly getSnapshot: () => PatternPortSnapshot
  readonly subscribe: (listener: () => void) => () => void
} {
  let made: PatternPortSnapshot | null = null
  return {
    pattern: desk.phone().pattern,
    getSnapshot: (): PatternPortSnapshot => {
      const phone = desk.phone()
      const takes = phone.takes.getSnapshot()
      const noRoom = phone.noRoom()
      if (made?.takes !== takes || made.noRoom !== noRoom)
        made = { takes, noRoom }
      return made
    },
    subscribe: (listener): (() => void) =>
      desk.phone().takes.subscribe(listener),
  }
}
