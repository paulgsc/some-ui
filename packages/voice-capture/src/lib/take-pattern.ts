/**
 * The take pattern: record, see where it's kept, hear it,
 * redo it, let it go, the same on every screen. The first entry of the
 * pattern tier (docs/monorepo-boundaries.md, "Patterns: whole flows, one
 * closed set of options"): a pure step and a runtime here, its words in
 * `./take-words`, what a screen shows in `./take-view`, and its parts (the
 * take button, row and list) in `@some-ui/shared`.
 *
 * - `TakePatternOptions` is the only way a screen may make it differ. A need
 *   outside it becomes a new option here, added with the case it serves,
 *   never a part drawn by the screen.
 * - `stepTakePattern` embeds the take kit's step (`./take-kit`), so a take
 *   is started, stopped and ended exactly as the kit does it (D1, VC2, VC3),
 *   and adds what the row does: play one take at a time, Redo (D2) and Let
 *   go (D3).
 * - `takePattern(ports, options)` runs it: the microphone through
 *   `takeRecording` (the kit's `takeRunner`), a take's audio through the screen's `audio` port and the
 *   kit's `Player`, and the screen's own store through `keep` and
 *   `setAside`.
 *
 * Decided by the owner (2026-10-31, epic #2368):
 * - D1, tap to start and tap to stop, on every screen;
 * - D2, Redo supersedes: a kept redo becomes the item's take, and the
 *   earlier one leaves the item's view but is kept (`keep`'s `supersedes`,
 *   one write in the screen's store);
 * - D3, Let go sets a take aside: out of the item and out of what routines
 *   read, kept (on home once home holds it; on the phone until then). It is
 *   never permanent, so it asks nothing first.
 *
 * And on ST26 (#2453, the owner's ruling on #2265): under `send:
 * "on-confirm"` a take stays on this phone until the screen sends the whole
 * item, and Let go of one that never left the phone deletes it for good
 * (`discard`); the screen asks first, since that can't be undone.
 *
 * Playing and recording never overlap: a tap that starts a take stops what
 * plays, and Play does nothing while a take is under way.
 *
 * **VC4: leaving a screen, or hiding the page, stops what it plays and
 * ends what it records.**
 *
 * - _Claim:_ on a phone screen that plays or records through the take kit
 *   (a `takePattern`, or `audioPlayer` directly), a playback is stopped,
 *   its `Audio` paused and its object URL revoked, and a take under way
 *   ends (kept, its tracks stopped; discarded while the microphone is still
 *   opening), when the screen unmounts and when the page is hidden.
 * - _Family:_ when it goes (unmount, a study reminder tapped over the app
 *   among its ways, the page hidden, hidden and shown again), what is under way (nothing, a take's audio being read, a take
 *   playing, the microphone opening, a take recording), the owner (each
 *   family of screens that owns a pattern or a player), and the host (a
 *   page, or none: a runtime under node is never hidden).
 * - _Proof:_ `__tests__/player.test.ts` (the `Audio` paused and its URL
 *   revoked on a hidden page, and nothing played on one already hidden);
 *   `take-pattern.test.ts` ("VC4": leave and hide, over a take playing, its
 *   audio being read, the microphone opening and a take recording; and
 *   VC2/VC3's generated family with each screen watching the page itself);
 *   Studio's (`studio.test.ts`) and Takes' (`take-library`) own tests, hidden
 *   and gone mid-play, Takes' through a route change on the real router;
 *   Studio's Spoken's (www's `routes/__tests__/studio-spoken.test.tsx`), its
 *   page gone as it records.
 *   The screens that read a take's audio themselves, outside a pattern
 *   (Takes, Kept, Needs your attention, My data, Studio's spoken takes, the
 *   week's opening in Rust Rounds), watch the page while the read is pending
 *   through `readWhileShown` (`./page`, its own `__tests__/page.test.ts`),
 *   each with a hide, show, then answer test of its own (#3283, #4073).
 *   A reminder's tap turns the page in the app, its screen unmounting, and
 *   never reloads it: www's `lib/study-nudge/__tests__/tapped.test.tsx`, which
 *   also holds that the page is reloaded from one place alone, signing in and
 *   the phone's "Reload" on it, where no screen records (#4756).
 *   That no `Audio` or `<audio>` is made outside the kit is the lint rule
 *   `one-owner/no-local-audio`.
 * - _Tolerance:_ a screen that stays mounted on a visible page keeps
 *   playing: moving between the pages of one layout (Interview week's) is
 *   not leaving it.
 */
import type { HomeWord, Keeps, RecordPlace } from "@some-ui/core-utils"
import { assertNever, placeOf } from "@some-ui/core-utils"
import type { TakeScreen } from "@some-ui/intent-kit"

import { heldOrLost } from "./held-takes"
import { onPageVisibility } from "./page"
import type { Player, WatchPage } from "./player"
import { audioPlayer } from "./player"
import type { RecordingFailure, Take } from "./recorder"
import type { TakeEffect, TakeLimits, TakeSignal } from "./take"
import { takeRunner } from "./take"
import type {
  KeepResult,
  TakeEnded,
  TakeKitEffect,
  TakeKitPorts,
  TakeKitState,
  TakeKitView,
} from "./take-kit"
import { initialTakeKit, stepTakeKit, takeKitView, TICK_MS } from "./take-kit"
import { reportTakeEnded } from "./take-outcomes"

/**
 * One current take per item, or many beside each other, up to `max`. At
 * `max`, `full` says what the next take does: `refuse` withdraws the button
 * until Redo or Let go makes room; `make-room` leaves it ready, and the
 * screen's store makes room as it keeps the new take, or answers `full`
 * when it can't (it lets go the oldest home holds, and refuses while home
 * holds none).
 */
export type TakesPerItem =
  | { readonly per: "one" }
  | {
      readonly per: "many"
      readonly max: number
      readonly full: "refuse" | "make-room"
    }

/**
 * The pattern's options: the closed set a screen picks from, as a shadcn
 * component takes its `cva` variants.
 */
export type TakePatternOptions = {
  readonly takes: TakesPerItem
  /** The longest take (the cap) and the shortest one kept. */
  readonly limits: TakeLimits
  /** D2: the new take becomes the item's take; the earlier one is kept. */
  readonly redo: "supersede"
  /**
   * D3: out of the item and what routines read, kept (`set-aside`); or no
   * Let go at all (`none`), for a take that is the owner's words home keeps
   * as said (Clock's day said aloud, CLK9). `none` also keeps a take an
   * `on-confirm` pattern would discard: no desk pairs the two.
   */
  readonly letGo: "set-aside" | "none"
  /** Play on every take listed, or only on the newest. */
  readonly play: "each" | "latest"
  /**
   * When a take leaves the phone: as soon as it is kept (`at-once`, the
   * default), or only once the screen sends the whole item it answers
   * (`on-confirm`, Studio's idea, ST26). Under `on-confirm` a take on this
   * phone alone never left it, so Let go deletes it for good (`discard`),
   * and one that went is set aside as D3 says.
   */
  readonly send?: "at-once" | "on-confirm" | undefined
  /**
   * What a take held under `on-confirm` waits for, as its row says: its Send
   * where absent, or its page being left (`leave`, `sendsItself` in `./bundle`).
   */
  readonly waitsFor?: "leave" | undefined
  /**
   * What a take that is a record offers for deleting it (MY-DATA MD4): by
   * default nothing; `delete-in-my-data` offers Delete… on a take home
   * marks deletable, which opens My data on it and never deletes in place.
   * A take that never left the phone keeps its own Delete (a draft's).
   */
  readonly records?: "delete-in-my-data" | undefined
}

/**
 * One current take an item, each played on its own, at least a second and
 * at most a minute: what the phone's screens on the pattern choose. A screen
 * with limits of its own spreads it and sets `limits`.
 */
export const ONE_TAKE: TakePatternOptions = {
  takes: { per: "one" },
  limits: { minMs: 1_000, maxMs: 60_000 },
  redo: "supersede",
  letGo: "set-aside",
  play: "each",
}

/**
 * Where a take is kept, in the person's terms (`./take-words`): on this
 * phone alone, on this phone and waiting to go home, or on home; or on this
 * phone while the phone hasn't yet read whether it is paired, so whether it
 * goes home isn't known (`unknown`, PO1, #3157).
 */
export type TakePlace = "phone" | "going" | "refused" | "home" | "unknown"

/**
 * Where a take is kept, and since when (MIC3), as its screen's store reads
 * it from what home has told this phone. A kind of take that goes home
 * nowhere stays `phone`: nothing here says it will go.
 */
export type TakeKept =
  /**
   * On this phone alone. `soundless`: home held it, and answered since that it
   * has no sound for it (OHS1), so one whose own sound left is gone.
   */
  | { readonly place: "phone"; readonly soundless?: true }
  /** On this phone, waiting to go home: its copy, or itself where there is no room for one. */
  | { readonly place: "going" }
  /** On this phone, home having said it won't take it, until it is tried again. */
  | { readonly place: "refused" }
  /** On this phone, whether it goes home not known yet. */
  | { readonly place: "unknown" }
  | {
      readonly place: "home"
      /**
       * When this phone heard home say it holds the take, as an ISO time;
       * null when it heard before it noted when.
       */
      readonly since: string | null
      /**
       * Home, asked for its sound this launch, answered it has none (OHS1):
       * one whose own sound has left this phone is said to be gone.
       */
      readonly soundless?: true
    }

/** A take on this phone alone: where every take starts. */
export const ON_PHONE: TakeKept = { place: "phone" }

/** Where a take stands in its item: its take, an earlier one (D2), or set aside (D3). */
export type TakeStanding = "current" | "earlier" | "set-aside"

/** A take as the pattern lists it: what a screen's store hands the parts. */
export type PatternTake = {
  readonly id: string
  /** The item it answers: what `tap` was given. */
  readonly answers: string
  readonly durationMs: number
  /** When it was recorded, as an ISO time; newest first in a list. */
  readonly recordedAt: string
  readonly standing: TakeStanding
  /**
   * Where it is kept; null when it is on neither this phone nor home (a
   * Studio take carried in whose audio stayed behind), and the row then
   * says no place.
   */
  readonly kept: TakeKept | null
  /**
   * Under `send: "on-confirm"`: true while it waits on this phone for its
   * item to be sent; absent once sent, and on every other pattern's take.
   */
  readonly waits?: true
  /**
   * While it `waits`: a start brought it back (KS1), so no take said since
   * was said over it knowing of it. No clean-up of drafts deletes it while it
   * is current: it waits until its item goes, then goes home set aside (C2929).
   */
  readonly broughtBack?: true
  /** While it `waits`, the pattern's `waitsFor`. */
  readonly waitsFor?: "leave"
  /**
   * Home marks it a record the owner may delete, from My data alone
   * (MY-DATA MD3, MD4): under `records: "delete-in-my-data"` its row offers
   * Delete…, which opens My data on it.
   */
  readonly deletable?: true
  /** When this phone heard home deleted it for good (MD3), as an ISO time. */
  readonly deleted?: string
  /**
   * Its audio left this phone once home held it, so it plays from home and
   * only where this phone can reach it (LG1); absent while it is here.
   */
  readonly away?: true
  /**
   * Of one `away`: its store keeps that home let its sound go for good (IW14).
   * What home answered this launch alone is `kept`'s; `isSoundless` reads both.
   */
  readonly soundless?: true
  /** The rule that keeps its audio here once home has it, where it isn't that it leaves on its own (LG1). */
  readonly keeps?: Keeps
}

/**
 * **OHS1 (promise): no row says a take is on home once home has answered it
 * has no sound for it.**
 *
 * - _Claim:_ once the home that holds a take answers an ask for its sound that
 *   it has none, and this phone's own has left, the take's row says its sound is gone rather
 *   than that it is on home, and offers no Play, until home gives the sound or
 *   the app starts again. Nothing is let go on that answer.
 * - _Family:_ each list on the take pattern whose takes leave for home (the
 *   desks, reflections, scene notes, soundbites, Studio's scenes, a game
 *   week's bites), a Spoken card's part, and of what home lists (Takes; My data, which asks home
 *   for its list again, where it is no more; #4328) × who asked
 *   (its Play, a share, another screen) × home's answers in order (none, given,
 *   none given at all) × the pairing changing (another home's word, HP1).
 * - _Proof:_ `__tests__/take-view.test.ts`, www's `lib/home-link/__tests__`
 *   (`voice-audio.test.ts`, `once-home-holds-it.test.ts`, and of the
 *   soundbites `soundbite-place.test.tsx`), soundbites'
 *   `lib/studio/__tests__/record-take.test.ts`;
 *   of Takes and Spoken, soundbites' `components/take-library/index.test.tsx`
 *   and www's `routes/__tests__/studio-spoken.test.tsx`.
 * - _Tolerance:_ a Studio take that left under an
 *   earlier pairing goes on saying so too: its project's stamp doesn't say
 *   which home has it.
 */
export function isSoundless(
  take: Pick<PatternTake, "away" | "kept" | "soundless">
): boolean {
  return (
    take.away === true &&
    (take.soundless === true ||
      ((take.kept?.place === "home" || take.kept?.place === "phone") &&
        take.kept.soundless === true))
  )
}

/** What home has said of a take whose own row says `kept`. */
function wordOf(
  kept: TakeKept,
  { waits, waitsFor }: Pick<PatternTake, "waits" | "waitsFor">
): HomeWord {
  if (waits === true) {
    return { says: "not-yet", until: waitsFor === "leave" ? "left" : "sent" }
  }
  switch (kept.place) {
    case "home": {
      return kept.soundless === true
        ? { says: "lost" }
        : { says: "has", since: kept.since }
    }
    case "going": {
      return { says: "going" }
    }
    case "refused": {
      return { says: "refused", because: null }
    }
    case "phone": {
      return kept.soundless === true
        ? { says: "lost" }
        : { says: "not-yet", until: null }
    }
    case "unknown": {
      return { says: "unread" }
    }
    default: {
      return assertNever(kept)
    }
  }
}

/**
 * Where a take is, as every record says it (`@some-ui/core-utils`' table,
 * #4348); null for one on neither this phone nor home, whose row says no
 * place, and for one deleted for good. One whose audio left is never said to
 * be here, whatever `kept` can say of home now.
 */
export function placeOfTake(take: PatternTake): RecordPlace | null {
  const { kept } = take
  if (kept === null || take.deleted !== undefined) return null
  if (isSoundless(take)) return { at: "gone" }
  const away = take.away === true
  return placeOf(wordOf(kept, take), !away, () => take.keeps ?? "leaving")
}

/** What plays: nothing, a take whose audio is being read, or a take playing. */
export type PatternPlayback =
  | { readonly kind: "quiet" }
  | { readonly kind: "loading"; readonly id: string }
  | { readonly kind: "playing"; readonly id: string }

export type TakePatternState = {
  readonly kit: TakeKitState
  /** The take the one under way would supersede if kept (D2). */
  readonly supersedes: string | null
  readonly playback: PatternPlayback
  /** Counts plays, so a late answer for an earlier one is for nobody. */
  readonly plays: number
  /** The take whose audio couldn't be read, until the next play or take. */
  readonly unplayable: string | null
  /** The take last set aside, and where it is kept, until the next play or take. */
  readonly setAside: {
    readonly id: string
    readonly place: TakePlace
  } | null
  /**
   * The take last deleted for good (`send: "on-confirm"`, one that never
   * left the phone), until the next play or take.
   */
  readonly discarded: string | null
}

export const initialTakePattern: TakePatternState = {
  kit: initialTakeKit,
  supersedes: null,
  playback: { kind: "quiet" },
  plays: 0,
  unplayable: null,
  setAside: null,
  discarded: null,
}

/**
 * Whether Let go deletes the take for good rather than setting it aside:
 * under `send: "on-confirm"`, a take on this phone alone never left it.
 */
export function discards(
  options: TakePatternOptions,
  place: TakePlace
): boolean {
  return options.send === "on-confirm" && place === "phone"
}

export type TakePatternEvent =
  /**
   * D1's gesture: starts a take answering `answers` (superseding
   * `supersedes` once kept, D2), or stops the one under way.
   */
  | {
      readonly type: "tap"
      readonly answers: string
      readonly supersedes: string | null
      /** When, by the runtime's clock (`ports.now`); a test may leave it out. */
      readonly at?: number | undefined
    }
  /** Plays a take, or stops it when it is the one playing. */
  | { readonly type: "play"; readonly id: string }
  | { readonly type: "stopPlaying" }
  /** D3: sets a take aside. */
  | { readonly type: "letGo"; readonly id: string; readonly place: TakePlace }
  /** The screen's store couldn't mark it: it stays the item's, unsaid. */
  | { readonly type: "setAsideFailed"; readonly id: string }
  /** The screen's store couldn't delete it: it stays the item's, unsaid. */
  | { readonly type: "discardFailed"; readonly id: string }
  /** The screen went: a take under way is kept, and nothing plays. */
  | { readonly type: "left" }
  | {
      readonly type: "loaded"
      readonly play: number
      readonly audio: Blob | null
    }
  | { readonly type: "played"; readonly play: number }
  | TakeSignal
  | { readonly type: "kept"; readonly result: KeepResult }

export type TakePatternEffect =
  | Exclude<TakeKitEffect, { type: "keep" }>
  | {
      readonly type: "keep"
      readonly take: Take
      readonly answers: string
      readonly supersedes: string | null
    }
  | { readonly type: "setAside"; readonly id: string }
  | { readonly type: "discard"; readonly id: string }
  | { readonly type: "loadAudio"; readonly id: string; readonly play: number }
  | { readonly type: "playAudio"; readonly audio: Blob; readonly play: number }
  | { readonly type: "stopAudio" }

type Next = {
  readonly state: TakePatternState
  readonly effects: ReadonlyArray<TakePatternEffect>
}

/** A take is under way from its start until its ending. */
function underway(kit: TakeKitState, limits: TakeLimits): boolean {
  return takeKitView(kit, limits).kind !== "idle"
}

/** Stops what plays: a playing take's audio, or a read still under way. */
function quieted(state: TakePatternState): Next {
  const { playback } = state
  if (playback.kind === "quiet") return { state, effects: [] }
  return {
    state: { ...state, playback: { kind: "quiet" } },
    effects: playback.kind === "playing" ? [{ type: "stopAudio" }] : [],
  }
}

/** The kit's step, with `keep` carrying what the take supersedes. */
function withKit(
  state: TakePatternState,
  event: Parameters<typeof stepTakeKit>[1],
  options: TakePatternOptions
): Next {
  const next = stepTakeKit(state.kit, event, options.limits)
  const effects = next.effects.map((effect): TakePatternEffect =>
    effect.type === "keep"
      ? { ...effect, supersedes: state.supersedes }
      : effect
  )
  // A take that ended, kept or not, supersedes nothing further, and a tap
  // that started nothing supersedes nothing at all.
  const ended = next.state.ended !== state.kit.ended
  const supersedes =
    !ended && underway(next.state, options.limits) ? state.supersedes : null
  if (next.state === state.kit && supersedes === state.supersedes) {
    return { state, effects }
  }
  return { state: { ...state, kit: next.state, supersedes }, effects }
}

export function stepTakePattern(
  state: TakePatternState,
  event: TakePatternEvent,
  options: TakePatternOptions
): Next {
  const busy = underway(state.kit, options.limits)
  switch (event.type) {
    case "tap": {
      if (busy) return withKit(state, event, options)
      const quiet = quieted(state)
      const started = withKit(
        {
          ...quiet.state,
          supersedes: event.supersedes,
          unplayable: null,
          setAside: null,
          discarded: null,
        },
        event,
        options
      )
      return {
        state: started.state,
        effects: [...quiet.effects, ...started.effects],
      }
    }
    case "left": {
      const quiet = quieted(state)
      const left = withKit(quiet.state, event, options)
      return { state: left.state, effects: [...quiet.effects, ...left.effects] }
    }
    case "play": {
      if (busy) return { state, effects: [] }
      const { playback } = state
      if (playback.kind !== "quiet" && playback.id === event.id) {
        return quieted(state)
      }
      const quiet = quieted(state)
      const play = state.plays + 1
      return {
        state: {
          ...quiet.state,
          playback: { kind: "loading", id: event.id },
          plays: play,
          unplayable: null,
          setAside: null,
          discarded: null,
        },
        effects: [...quiet.effects, { type: "loadAudio", id: event.id, play }],
      }
    }
    case "stopPlaying": {
      return quieted(state)
    }
    case "loaded": {
      const { playback } = state
      if (playback.kind !== "loading" || event.play !== state.plays) {
        return { state, effects: [] }
      }
      if (event.audio === null) {
        return {
          state: {
            ...state,
            playback: { kind: "quiet" },
            unplayable: playback.id,
          },
          effects: [],
        }
      }
      return {
        state: { ...state, playback: { kind: "playing", id: playback.id } },
        effects: [{ type: "playAudio", audio: event.audio, play: event.play }],
      }
    }
    case "played": {
      if (state.playback.kind !== "playing" || event.play !== state.plays) {
        return { state, effects: [] }
      }
      return { state: { ...state, playback: { kind: "quiet" } }, effects: [] }
    }
    case "letGo": {
      // The row's actions wait while a take is under way; a pattern with no Let go keeps it.
      if (busy || options.letGo === "none") return { state, effects: [] }
      const { playback } = state
      const quiet =
        playback.kind !== "quiet" && playback.id === event.id
          ? quieted(state)
          : { state, effects: [] }
      if (discards(options, event.place)) {
        return {
          state: {
            ...quiet.state,
            unplayable: null,
            setAside: null,
            discarded: event.id,
          },
          effects: [...quiet.effects, { type: "discard", id: event.id }],
        }
      }
      return {
        state: {
          ...quiet.state,
          unplayable: null,
          setAside: { id: event.id, place: event.place },
          discarded: null,
        },
        effects: [...quiet.effects, { type: "setAside", id: event.id }],
      }
    }
    case "setAsideFailed": {
      if (state.setAside?.id !== event.id) return { state, effects: [] }
      return { state: { ...state, setAside: null }, effects: [] }
    }
    case "discardFailed": {
      if (state.discarded !== event.id) return { state, effects: [] }
      return { state: { ...state, discarded: null }, effects: [] }
    }
    case "micOpened":
    case "micFailed":
    case "ticked":
    case "taken":
    case "takeFailed":
    case "kept": {
      return withKit(state, event, options)
    }
    default: {
      return assertNever(event)
    }
  }
}

/** What the parts read: the kit's take, its last ending, and what plays. */
export type TakePatternSnapshot = {
  readonly take: TakeKitView
  /** What the take under way answers; null while none is. */
  readonly answers: string | null
  /** The take the one under way would supersede if kept. */
  readonly supersedes: string | null
  /** The last take to end, kept until the next one ends. */
  readonly ended: TakeEnded | null
  /** Why the microphone refuses, while it does. */
  readonly blocked: RecordingFailure | null
  readonly playback: PatternPlayback
  readonly unplayable: string | null
  readonly setAside: TakePatternState["setAside"]
  readonly discarded: string | null
}

export function takePatternSnapshot(
  state: TakePatternState,
  options: TakePatternOptions
): TakePatternSnapshot {
  const take = takeKitView(state.kit, options.limits)
  const { note } = state.kit
  return {
    take,
    answers: take.kind === "idle" ? null : state.kit.answers,
    supersedes: state.supersedes,
    ended: state.kit.ended,
    blocked: note.kind === "blocked" ? note.reason : null,
    playback: state.playback,
    unplayable: state.unplayable,
    setAside: state.setAside,
    discarded: state.discarded,
  }
}

export type TakePattern = {
  /** The screen its takes are said on, as each one's outcome names it. */
  readonly screen: TakeScreen
  readonly options: TakePatternOptions
  /** The same object while nothing changed. */
  readonly getSnapshot: () => TakePatternSnapshot
  readonly subscribe: (listener: () => void) => () => void
  /**
   * D1: starts a take answering `answers`, superseding `supersedes` once
   * kept (D2), or stops the take under way.
   */
  readonly tap: (answers: string, supersedes?: string | null) => void
  /** Plays a take, or stops it when it is the one playing. */
  readonly play: (id: string) => void
  readonly stopPlaying: () => void
  /**
   * D3: sets a take aside; `place` is where it is kept, for the words. Under
   * `send: "on-confirm"` a take on this phone alone is deleted for good.
   */
  readonly letGo: (id: string, place: TakePlace) => void
  /**
   * The screen went, or moved on to another item: a take under way is kept,
   * and nothing plays. One lost is the shell's to say (VC6).
   */
  readonly leave: () => void
}

export type TakePatternPorts = Omit<TakeKitPorts, "keep"> & {
  /**
   * Keeps a take's audio under an id of its own, then says how it went,
   * once. When `supersedes` names a take, the new one becomes the item's
   * take and that one an earlier take, in the same write (D2).
   */
  readonly keep: (
    take: Take,
    answers: string,
    supersedes: string | null,
    done: (result: KeepResult) => void
  ) => void
  /**
   * Marks a take set aside (D3): out of the item, kept. Then says, once,
   * whether the store kept the mark; a take it couldn't mark stays the
   * item's, and the line saying it was set aside goes.
   */
  readonly setAside: (id: string, done: (stored: boolean) => void) => void
  /**
   * Deletes a take that never left the phone, with its audio, for good
   * (`send: "on-confirm"`), then says, once, whether the store did. A store
   * without it deletes nothing, and the take stays the item's.
   */
  readonly discard?:
    | ((id: string, done: (stored: boolean) => void) => void)
    | undefined
  /** A take's audio, or null when it can't be read. */
  readonly audio: (id: string) => Promise<Blob | null>
  /** Defaults to the kit's `audioPlayer`. */
  readonly player?: Player | undefined
  /**
   * Whether the page is hidden (VC4), watched only while the microphone
   * opens or records, or a take's audio is being read; defaults to the
   * page's own (`onPageVisibility`).
   */
  readonly page?: WatchPage | undefined
}

/** The pattern's playback effects. */
export type PlaybackEffect = Extract<
  TakePatternEffect,
  { type: "loadAudio" | "playAudio" | "stopAudio" }
>

/**
 * Runs the pattern's playback effects: reads a take's audio through
 * `audio` and plays one at a time through `player`, and reports each as
 * the pattern's `loaded` and `played`. Which answer is stale is the step's.
 * `takePattern` runs it, and so does a screen whose own machine embeds
 * `stepTakePattern` (Game Week).
 */
export function takePlayback(
  ports: Pick<TakePatternPorts, "audio" | "player">,
  dispatch: (
    event: Extract<TakePatternEvent, { type: "loaded" | "played" }>
  ) => void
): { readonly run: (effect: PlaybackEffect) => void } {
  const player = ports.player ?? audioPlayer
  let playback: { readonly stop: () => void } | null = null
  return {
    run(effect): void {
      switch (effect.type) {
        case "loadAudio": {
          const { play } = effect
          ports.audio(effect.id).then(
            (audio) => dispatch({ type: "loaded", play, audio }),
            () => dispatch({ type: "loaded", play, audio: null })
          )
          return
        }
        case "playAudio": {
          playback?.stop()
          const { play } = effect
          const started = player.play(effect.audio)
          playback = started
          void started.ended.then(() => {
            if (playback === started) playback = null
            dispatch({ type: "played", play })
          })
          return
        }
        case "stopAudio": {
          playback?.stop()
          playback = null
          return
        }
        default: {
          assertNever(effect)
        }
      }
    },
  }
}

/**
 * Runs the pattern's take effects: holds the microphone (the phone's one,
 * unless `owner` says) and the clock through the kit's `takeRunner`, and
 * reports each result as a `TakeSignal`. Which answer is stale is the
 * step's. `takePattern` runs it, and so does a screen whose own machine
 * embeds `stepTakePattern` (Game Week), beside `takePlayback` (MIC7b).
 */
export function takeRecording(
  ports: Pick<
    TakePatternPorts,
    "startRecording" | "now" | "tickMs" | "deadlines" | "owner"
  > & {
    /** The longest a take may run, for the room it needs (FP1); a minute unless given. */
    readonly maxMs?: number | undefined
  },
  signal: (signal: TakeSignal) => void
): { readonly run: (effect: TakeEffect) => void } {
  return takeRunner(
    {
      startRecording: ports.startRecording,
      now: ports.now,
      tickMs: ports.tickMs ?? TICK_MS,
      maxMs: ports.maxMs,
      deadlines: ports.deadlines,
      owner: ports.owner,
    },
    signal
  )
}

/**
 * Runs `stepTakePattern` over the ports. It holds the microphone through
 * `takeRecording` and one playback at a time, hands a finished take to `keep`,
 * and decides nothing: which late answer still counts is the step's.
 */
export function takePattern(
  ports: TakePatternPorts,
  options: TakePatternOptions
): TakePattern {
  let state = initialTakePattern
  const listeners = new Set<() => void>()
  let snapshot = takePatternSnapshot(state, options)

  const watchPage = ports.page ?? onPageVisibility
  let unwatchPage: (() => void) | null = null
  const watchWhileTaking = (): void => {
    // Keeping waits on the store, where leaving changes nothing; a take's
    // audio being read would otherwise play on return.
    const { kind } = snapshot.take
    const taking =
      kind === "opening" ||
      kind === "recording" ||
      snapshot.playback.kind === "loading"
    if (taking && unwatchPage === null) {
      unwatchPage = watchPage((hidden) => {
        // After the run of effects that started the take, never within it.
        if (hidden) queueMicrotask(() => dispatch({ type: "left" }))
      })
    } else if (!taking && unwatchPage !== null) {
      unwatchPage()
      unwatchPage = null
    }
  }

  const dispatch = (event: TakePatternEvent): void => {
    const next = stepTakePattern(state, event, options)
    if (next.state !== state) {
      reportTakeEnded(ports.screen, state.kit, next.state.kit)
      state = next.state
      snapshot = takePatternSnapshot(state, options)
      for (const listener of listeners) listener()
    }
    for (const effect of next.effects) run(effect)
    watchWhileTaking()
  }

  const runner = takeRecording(
    { ...ports, maxMs: options.limits.maxMs },
    dispatch
  )

  const playback = takePlayback(ports, dispatch)

  const run = (effect: TakePatternEffect): void => {
    switch (effect.type) {
      case "keep": {
        let answered = false
        ports.keep(effect.take, effect.answers, effect.supersedes, (result) => {
          // Once: a second answer is for nobody.
          if (answered) return
          answered = true
          dispatch({ type: "kept", result: heldOrLost(ports.screen, result) })
        })
        return
      }
      case "setAside": {
        const { id } = effect
        let answered = false
        ports.setAside(id, (stored) => {
          // Once: a second answer is for nobody.
          if (answered) return
          answered = true
          if (!stored) dispatch({ type: "setAsideFailed", id })
        })
        return
      }
      case "discard": {
        const { id } = effect
        let answered = false
        const done = (stored: boolean): void => {
          // Once: a second answer is for nobody.
          if (answered) return
          answered = true
          if (!stored) dispatch({ type: "discardFailed", id })
        }
        if (ports.discard === undefined) done(false)
        else ports.discard(id, done)
        return
      }
      case "loadAudio":
      case "playAudio":
      case "stopAudio": {
        playback.run(effect)
        return
      }
      case "openMic":
      case "startClock":
      case "stopClock":
      case "finishTake":
      case "discardTake": {
        runner.run(effect)
        return
      }
      default: {
        assertNever(effect)
      }
    }
  }

  return {
    screen: ports.screen,
    options,
    getSnapshot: () => snapshot,
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    tap: (answers, supersedes = null) =>
      dispatch({ type: "tap", answers, supersedes, at: ports.now() }),
    play: (id) => dispatch({ type: "play", id }),
    stopPlaying: () => dispatch({ type: "stopPlaying" }),
    letGo: (id, place) => dispatch({ type: "letGo", id, place }),
    leave: () => dispatch({ type: "left" }),
  }
}
