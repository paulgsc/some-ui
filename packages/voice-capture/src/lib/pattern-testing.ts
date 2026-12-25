/**
 * Stand-ins for the take pattern's other ports, beside the
 * simulated microphone in `@some-ui/voice-capture/testing`: a player whose
 * playbacks end when the test says, a screen's store of takes held in
 * memory that keeps D2 and D3 as a real store must (a redo supersedes the
 * earlier take in the same write; Let go sets a take aside, keeping it), a
 * shelf of audio held in memory, for a screen's own store under test, a
 * page to hide and show (VC4), and the real pattern over all of them
 * (`simulatedPattern`).
 */
import type { TakeScreen } from "@some-ui/intent-kit"

import type { savingShelf, TakeShelf } from "./blob-shelf"
import { savingOver, ShelfFullError } from "./blob-shelf"
import { microphoneOwner } from "./owner"
import type { Playback, Player, WatchPage } from "./player"
import type { Take } from "./recorder"
import type { SimulatedMicrophone } from "./simulated-microphone"
import { simulatedMicrophone } from "./simulated-microphone"
import type { KeepResult } from "./take-kit"
import type {
  PatternTake,
  TakeKept,
  TakePattern,
  TakePatternOptions,
  TakePatternPorts,
} from "./take-pattern"
import { ON_PHONE, ONE_TAKE, takePattern } from "./take-pattern"

export type SimulatedPlayer = Player & {
  /** Playbacks under way now. */
  readonly playing: () => number
  /** Ends every playback under way, as audio reaching its end does. */
  readonly finish: () => void
}

/**
 * A player whose playbacks end when the test says, and, given a page, when
 * it is hidden, as the kit's own player does (VC4).
 */
export function simulatedPlayer(page?: WatchPage): SimulatedPlayer {
  const live = new Set<Playback>()
  return {
    play(): Playback {
      let settle: () => void = () => undefined
      const ended = new Promise<void>((resolve) => {
        settle = resolve
      })
      let unwatch: (() => void) | null = null
      const playback: Playback = {
        ended,
        stop: (): void => {
          live.delete(playback)
          unwatch?.()
          unwatch = null
          settle()
        },
      }
      live.add(playback)
      const watching = page?.((hidden) => {
        if (hidden) playback.stop()
      })
      if (live.has(playback)) unwatch = watching ?? null
      else watching?.()
      return playback
    },
    playing: () => live.size,
    finish: (): void => {
      for (const playback of [...live]) playback.stop()
    },
  }
}

/** A page a test hides and shows, as the player and the pattern watch it (VC4). */
export type SimulatedPage = {
  readonly watch: WatchPage
  readonly hide: () => void
  readonly show: () => void
  /** Listeners watching it now. */
  readonly watchers: () => number
}

export function simulatedPage(hidden = false): SimulatedPage {
  const listeners = new Set<(hidden: boolean) => void>()
  let now = hidden
  const tell = (to: boolean): void => {
    now = to
    for (const listener of [...listeners]) listener(to)
  }
  return {
    watch: (listener): (() => void) => {
      listeners.add(listener)
      listener(now)
      return (): void => {
        listeners.delete(listener)
      }
    },
    hide: () => tell(true),
    show: () => tell(false),
    watchers: () => listeners.size,
  }
}

export type MemoryTakes = {
  readonly getSnapshot: () => ReadonlyArray<PatternTake>
  readonly subscribe: (listener: () => void) => () => void
  /**
   * The take kept answering `answers` at or after `since` (ms since the
   * epoch), the earliest such; null when none is.
   */
  readonly keptOn: (answers: string, since: number) => string | null
  /** The pattern's store ports: `keep`, `setAside`, `discard` and `audio`. */
  readonly ports: Pick<
    TakePatternPorts,
    "keep" | "setAside" | "discard" | "audio"
  >
  /**
   * Deletes these takes for good, of those still waiting (`held`); says
   * whether every one was.
   */
  readonly discard: (ids: ReadonlyArray<string>) => boolean
  /** Clears up takes nothing will send, as a desk does (`BundleTakes.drop`). */
  readonly drop: (ids: ReadonlyArray<string>) => void
  /** Sends these waiting takes: each is then going home. */
  readonly release: (ids: ReadonlyArray<string>) => boolean
}

/**
 * A screen's takes in memory, each kept at once under `take-<n>` on this
 * phone, with `now` as when it was recorded. `seed` starts it with takes.
 */
export function memoryTakes(options: {
  readonly now: () => number
  readonly seed?: ReadonlyArray<PatternTake> | undefined
  readonly kept?: TakeKept | undefined
  /** Each take waits on the phone until `release` (`send: "on-confirm"`). */
  readonly held?: boolean | undefined
  /** What each held take waits for, as its row says. */
  readonly waitsFor?: TakePatternOptions["waitsFor"]
}): MemoryTakes {
  let takes: ReadonlyArray<PatternTake> = options.seed ?? []
  const audio = new Map<string, Blob>()
  const listeners = new Set<() => void>()
  const waiting = new Set(
    takes.filter((take) => take.waits === true).map((take) => take.id)
  )
  let next = takes.length
  const write = (to: ReadonlyArray<PatternTake>): void => {
    takes = to
    for (const listener of listeners) listener()
  }
  const discard = (ids: ReadonlyArray<string>): boolean => {
    const gone = ids.filter((id) => waiting.has(id))
    for (const id of gone) {
      waiting.delete(id)
      audio.delete(id)
    }
    if (gone.length > 0) write(takes.filter((take) => !gone.includes(take.id)))
    return gone.length === ids.length
  }
  const release = (
    ids: ReadonlyArray<string>,
    standing?: "set-aside"
  ): boolean => {
    const sent = ids.filter((id) => waiting.delete(id))
    if (sent.length > 0) {
      write(
        takes.map((take): PatternTake => {
          if (!sent.includes(take.id)) return take
          const { waits: _sent, ...released } = take
          return {
            ...released,
            kept: { place: "going" },
            standing: standing ?? take.standing,
          }
        })
      )
    }
    return true
  }
  return {
    getSnapshot: () => takes,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    keptOn: (answers, since): string | null =>
      takes
        .filter(
          (take) =>
            take.answers === answers && Date.parse(take.recordedAt) >= since
        )
        .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))[0]?.id ??
      null,
    ports: {
      keep: (
        take: Take,
        answers: string,
        supersedes: string | null,
        done: (result: KeepResult) => void
      ): void => {
        next += 1
        const id = `take-${next}`
        audio.set(id, take.blob)
        if (options.held === true) waiting.add(id)
        write([
          ...takes.map((kept): PatternTake =>
            kept.id === supersedes ? { ...kept, standing: "earlier" } : kept
          ),
          {
            id,
            answers,
            durationMs: take.durationMs,
            recordedAt: new Date(options.now()).toISOString(),
            standing: "current",
            kept: options.held === true ? ON_PHONE : (options.kept ?? ON_PHONE),
            ...(options.held === true
              ? {
                  waits: true as const,
                  ...(options.waitsFor === undefined
                    ? {}
                    : { waitsFor: options.waitsFor }),
                }
              : {}),
          },
        ])
        done({ outcome: "kept", id })
      },
      discard: (id: string, done: (stored: boolean) => void): void => {
        done(discard([id]))
      },
      setAside: (id: string, done: (stored: boolean) => void): void => {
        write(
          takes.map((kept): PatternTake =>
            kept.id === id ? { ...kept, standing: "set-aside" } : kept
          )
        )
        done(true)
      },
      audio: (id: string) =>
        Promise.resolve(
          audio.get(id) ??
            (takes.some((kept) => kept.id === id)
              ? new Blob(["v"], { type: "audio/webm" })
              : null)
        ),
    },
    discard,
    drop: (ids): void => {
      const back = takes
        .filter(
          (take) =>
            ids.includes(take.id) &&
            take.broughtBack === true &&
            take.standing === "current"
        )
        .map((take) => take.id)
      release(back, "set-aside")
      discard(ids.filter((id) => !back.includes(id)))
    },
    release: (ids) => release(ids),
  }
}

/** A `TakeShelf` in memory: what is put is there until removed; `full` refuses every `put`. */
export function memoryShelf({
  full = false,
  audio = new Map(),
  entries = new Map(),
}: {
  readonly full?: boolean
  /** What is on it, for a test whose shelf outlives a page. */
  readonly audio?: Map<string, Blob>
  readonly entries?: Map<string, object>
} = {}): TakeShelf {
  const leave: TakeShelf["leave"] = (ids, more) => {
    for (const id of ids) {
      audio.delete(id)
      entries.delete(id)
    }
    for (const { id, entry } of more) entries.set(id, entry)
    return Promise.resolve()
  }
  return {
    put: (id, blob, entry): Promise<void> => {
      if (full) return Promise.reject(new ShelfFullError())
      audio.set(id, blob)
      if (entry !== undefined) entries.set(id, entry)
      return Promise.resolve()
    },
    get: (id) => Promise.resolve(audio.get(id) ?? null),
    remove: (ids) => leave(ids, []),
    leave,
    ids: () => Promise.resolve([...audio.keys()]),
    note: (id, entry): Promise<void> => {
      if (entries.has(id)) entries.set(id, entry)
      return Promise.resolve()
    },
    mark: (id, entry): Promise<void> => {
      entries.set(id, entry)
      return Promise.resolve()
    },
    unlisted: () =>
      Promise.resolve([...entries].map(([id, entry]) => ({ id, entry }))),
    listed: (ids): Promise<void> => {
      for (const id of ids) entries.delete(id)
      return Promise.resolve()
    },
  }
}

/**
 * `savingShelf`'s shape over `shelf` (a `memoryShelf` unless a test gives its
 * own), for a store that takes its shelf as a seam: what it is told is
 * written is tracked by `savingShelf`'s own tracker (MIC7c, #2447).
 */
export function memorySaving(
  shelf: TakeShelf = memoryShelf()
): ReturnType<typeof savingShelf> {
  return savingOver(() => shelf)
}

export type SimulatedPattern = {
  readonly pattern: TakePattern
  readonly mic: SimulatedMicrophone
  readonly player: SimulatedPlayer
  /** The page the pattern and its player watch (VC4). */
  readonly page: SimulatedPage
  readonly store: MemoryTakes
  /** How the store answers each take it is asked to keep from now on. */
  readonly keeping: (how: KeepResult["outcome"]) => void
}

/**
 * The real take pattern over the simulated microphone and player, its takes
 * in memory, on a one-microphone owner of its own, so a take one test leaves
 * holds no other's microphone. `screen` is whose takes they are, which a lost
 * one is said by; `recordedAt` is the store's clock; `seed` starts it with takes. It answers on the timers a test fakes.
 */
export function simulatedPattern(
  setup: {
    readonly screen?: TakeScreen
    readonly options?: TakePatternOptions
    readonly recordedAt?: () => number
    readonly seed?: ReadonlyArray<PatternTake>
  } = {}
): SimulatedPattern {
  const mic = simulatedMicrophone({ now: Date.now })
  const page = simulatedPage()
  const player = simulatedPlayer(page.watch)
  const store = memoryTakes({
    now: setup.recordedAt ?? Date.now,
    seed: setup.seed,
    held: setup.options?.send === "on-confirm",
    waitsFor: setup.options?.waitsFor,
  })
  let how: KeepResult["outcome"] = "kept"
  const pattern = takePattern(
    {
      screen: setup.screen ?? "soundbites",
      startRecording: mic.startRecording,
      now: Date.now,
      owner: microphoneOwner(),
      player,
      page: page.watch,
      ...store.ports,
      keep: (take, answers, supersedes, done) => {
        if (how === "kept") store.ports.keep(take, answers, supersedes, done)
        else done({ outcome: how })
      },
    },
    setup.options ?? ONE_TAKE
  )
  return {
    pattern,
    mic,
    player,
    page,
    store,
    keeping: (next): void => {
      how = next
    },
  }
}

/** The take button the pattern's parts draw (`data-take`, `@some-ui/shared`). */
export function takeButton(root: ParentNode = document): HTMLElement {
  const button = root.querySelector<HTMLElement>("[data-take]")
  if (button === null) throw new Error("no take button")
  return button
}
