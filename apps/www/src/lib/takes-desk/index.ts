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
 * no lane tells keeps every take on this phone, and says so. Each take's
 * audio leaves once home holds it (`letGo`, LG1, #4276), the take staying
 * listed and heard from home after (`audioFrom`). Phone-only
 * (`build.paths.ts`).
 */
import { localStorageOrNull } from "@some-ui/core-utils"
import { SOUNDBITE_BITS_PER_SECOND } from "@some-ui/soundbites/contract"
import type {
  TakeShelf,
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

import type { Stands } from "@/lib/audio-leaves"
import { asLeft, audioLeaves } from "@/lib/audio-leaves"
import type { HeldList } from "@/lib/held-list"
import { heldList } from "@/lib/held-list"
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
  ["undefined", "true"].includes(String(Reflect.get(value, "soundless"))) &&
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
   * Finishes letting go of audio whose removal was cut short, finds the
   * takes the list lacks (KS1), and lets go of one whose audio never landed
   * (`lib/audio-leaves`). Best effort, and nothing waits on it.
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
   * Calls `then` with true once the desk's start has read what is beside the
   * audio (KS1): at once when it has. With false when it couldn't; the next
   * call has it try again. Until then a take the app was closed on may be
   * missing from the takes.
   */
  readonly whenRead: (then: (read: boolean) => void) => void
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
  /** How many takes count against the desk's cap: those home doesn't hold. */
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
   * Lets the audio of each sent take `homeHolds` names go from this phone,
   * keeping the take listed, marked `onHome` once it has gone (LG1), while
   * that word `stands`. Rejects when the phone could store the mark nowhere,
   * so the audio stayed.
   */
  readonly letGo: (
    homeHolds: ReadonlySet<string>,
    stands?: Stands
  ) => Promise<void>
  /**
   * Lets the audio of each sent take `deleted` names go from this phone,
   * on any desk: home deleted those notes for good (#2579), so nothing is
   * to be heard of them again. The take stays listed and is marked `onHome`
   * and `deletedAt` first (LG1). A take still waiting for its item is a
   * draft and is never named by a receipt. Rejects when the phone could store
   * the mark nowhere, or not read its shelf, so the audio stayed.
   */
  readonly letGoDeleted: (deleted: ReadonlySet<string>) => Promise<void>
  /**
   * Where a take whose audio is not on this phone is heard from: home's; and
   * whether home answered that it has no sound for one.
   */
  readonly audioFrom: (
    back: (id: string) => Promise<Blob | null>,
    none?: (id: string) => boolean
  ) => void
  /** Home has the sound of these no more, though it held them: their rows say so. */
  readonly soundless: (ids: ReadonlyArray<string>) => void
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
type DeskList = PatternTakesPorts["takes"] &
  Pick<HeldList<Take>, "entry" | "listed" | "open"> & {
    /**
     * Marks these takes as heard from home (`onHome`), once each, and with
     * `deletedAt` as deleted by home then, once each. Says whether the device
     * stored it.
     */
    readonly markOnHome: (
      ids: ReadonlyArray<string>,
      deletedAt?: number
    ) => boolean
    /** Marks these takes' sound as gone from home too; says whether it stored. */
    readonly markSoundless: (ids: ReadonlyArray<string>) => boolean
  }

/**
 * The desk's list in `localStorage` under `key`, at most `max` takes long, and
 * the takes it lacks beside their audio on `shelf` (`lib/held-list`).
 */
export function deskList(
  key: string,
  max: number,
  shelf: Parameters<typeof heldList<Take>>[0]["shelf"],
  changed?: () => void
): DeskList {
  const list = heldList({
    key,
    max,
    isItem: isTake,
    at: ({ takenAt }) => takenAt,
    shelf,
    changed,
  })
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
    markSoundless: (ids): boolean =>
      list.update((take) =>
        ids.includes(take.id) && take.soundless !== true
          ? { ...take, soundless: true }
          : take
      ),
    read: list.read,
    add: (take, supersedes = null): void =>
      list.add({ item: take, supersedes }),
    remove: list.remove,
    entry: list.entry,
    listed: list.listed,
    open: list.open,
    // Only a take that never left the phone can be deleted for good (ST26):
    // this is the one place that holds it.
    discard: (ids): ReadonlyArray<string> | null => {
      const waiting = list
        .read()
        .filter(({ id, waits }) => waits === true && ids.includes(id))
        .map(({ id }) => id)
      if (waiting.length === 0) return []
      return list.remove(waiting) ? waiting : null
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

function desk<R extends Runtime>(
  options: DeskOptions,
  make: (
    ports: PatternTakesPorts & {
      readonly player: Player
      readonly atHome: (id: string) => HomeHolds
    }
  ) => R
): DeskShelf & { readonly phone: () => R } {
  // Nothing keeps it free; the device's measured budget (`withRoom`) still
  // refuses a take the phone has no room for.
  const shelf =
    options.shelf ??
    savingShelf({
      dbName: options.dbName,
      maxBytes: maxBytes(options.limits),
    })

  let onShelf: SoundShelf<TakeShelf> | null = null
  const sound = (): SoundShelf<TakeShelf> =>
    (onShelf ??= letGoNoted(localStorageOrNull, options.key, shelf.shelf()))

  const list = deskList(
    options.key,
    options.limits.max,
    {
      audio: sound,
      isFresh: shelf.isFresh,
      marks: (id) => audio.marks(id),
    },
    () => runtime?.recount()
  )
  const audio = audioLeaves({
    port: "takes desk sweep",
    sound,
    shelf: shelf.shelf,
    rows: () =>
      list.read().map((take) => ({
        id: take.id,
        onHome: take.onHome === true,
        deleted: take.deletedAt !== undefined,
        waits: !sent(take),
      })),
    mark: list.markOnHome,
    beside: list,
    isSaving: shelf.isSaving,
    changed: () => runtime?.recount(),
    // Through the runtime, so a screen showing the takes sees them go.
    drop: (ids) => phone().letGo(ids),
  })
  /** Those a Play was answered so of, or the list had no room to say it of: for this launch. */
  const gone = new Set<string>()
  const takes: DeskList = {
    ...list,
    read: () =>
      list.read().map((take) => {
        const read = asLeft(take, audio.left(take.id))
        return gone.has(take.id) ? { ...read, soundless: true } : read
      }),
  }

  // On this phone until the voice notes' lane says otherwise.
  let where: (id: string) => TakeKept = () => ON_PHONE
  // No way back from home until the lane wires one (`audioFrom`).
  let back: ((id: string) => Promise<Blob | null>) | null = null
  const soundless = (ids: ReadonlyArray<string>): void => {
    if (!list.markSoundless(ids)) for (const id of ids) gone.add(id)
    runtime?.recount()
  }
  let runtime: R | null = null
  const phone = (): R => {
    runtime ??= make({
      screen: options.screen,
      startRecording: micRecorder({
        bitsPerSecond: SOUNDBITE_BITS_PER_SECOND,
      }),
      audio: { ...sound(), remove: audio.remove },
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

  return {
    phone,
    sweep: () => void audio.sweep(),
    whenRead: (then): void => {
      if (audio.isRead()) then(true)
      else void audio.read().then(then)
    },
    forExport: (): ReturnType<DeskShelf["forExport"]> => {
      return Promise.all(
        takes
          .read()
          .filter((take) => inView(take) && sent(take))
          .map(async (take) => {
            try {
              return { take, audio: await sound().get(take.id), read: true }
            } catch {
              return { take, audio: null, read: false }
            }
          })
      )
    },
    keptOn: (line, since): string | null => keptOn(takes.read(), line, since),
    kept: () => takes.read().filter(sent),
    held: () =>
      takes
        .read()
        .filter(
          ({ id, onHome }) => onHome !== true && where(id).place !== "home"
        ).length,
    stored: audio.stored,
    audio: (id) => sound().get(id),
    keptWhere: (next): void => {
      where = next
      runtime?.recount()
    },
    letGo: audio.letGo,
    letGoDeleted: audio.letGoDeleted,
    audioFrom: (next, none): void => {
      back = async (id): Promise<Blob | null> => {
        const blob = await next(id)
        // Home held it, and answers it has no sound for it now. Not kept: a
        // home put back can have it again, so the next launch asks anew.
        if (
          blob === null &&
          none?.(id) === true &&
          where(id).place === "home"
        ) {
          gone.add(id)
          runtime?.recount()
        }
        return blob
      }
    },
    soundless,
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
