/**
 * Where a file or an episode stands while notes are left on it: the one thing
 * that moves its `<video>` or `<audio>`. A screen asks (`goTo`, `play`), and
 * the pure `stepPlayer` decides; the runtime under it only does what the step
 * says to the element, and tells the step what the element did.
 *
 * NM1: **a note's moment is taken once, and holds until the note closes.**
 *
 * - **Claim:** while a note is open, `stepPlayer` changes neither its moment
 *   nor where the file is shown to stand, and the element is put back there
 *   when something moves it and paused when something plays it. The note
 *   closes only by being kept or put away (`cancelled`), the person's own act.
 *   While the menu of a long press is up the bar and the strip hold too, and
 *   its pause takes its moment once the menu goes; a file that something else
 *   moves or plays then is followed, since no moment is taken yet.
 * - **Family:** what would move it (the bar, a bar of the strip, "Back 5
 *   seconds", another note here, a pause, the file's end, a page hidden, the
 *   player's own time, and the file moved or played by anything else, once or
 *   again before it is back) × where the note is (just
 *   opened, a tag picked, speaking, said and not kept, its recording refused
 *   by a full phone, the note itself refused) × what it is on (a file, an
 *   episode).
 * - **Proof:** `__tests__/held-player.test.ts` runs each mover over each open
 *   draft, and generated orders of all of them, through the step and through
 *   the runtime over a stand-in element. Speaking, said and a refused
 *   recording are not the draft's to know: to the step they are one state, and
 *   `components/studio/__tests__/held-moment.test.tsx` holds them on the
 *   screen. `file-notes-fit.spec.ts` drags the real bar in a browser.
 * - **Tolerance:** an element put back that stays where it was (a file that
 *   can't be sought), or lands each time at one place near it, is not tried
 *   again until it stands somewhere else. The note keeps its moment. Going
 *   on with the file puts away a note with nothing said or picked on it, as
 *   the line under its time says.
 */
import { assertNever, createListeners } from "@some-ui/core-utils"

import type { Draft, DraftEvent } from "./model"
import { CLOSED, momentOf, step } from "./model"

/** How far "Back 5 seconds" goes. */
const BACK_MS = 5_000

/** How far from the note's moment the element may stand: a player's rounding. */
const NEAR_MS = 250

export type PlayerState = {
  readonly draft: Draft
  readonly playing: boolean
  /** Where it stands, from its start; the note's moment while one is open. */
  readonly atMs: number
  /**
   * The menu a long press opened, which paused it if it was playing: whether
   * it did, since then the pause still takes its moment once the menu goes.
   */
  readonly menu: { readonly paused: boolean } | null
  /** Where something moved it to under the note, until it is seen back. */
  readonly strayed: number | null
}

export const START_PLAYER: PlayerState = {
  draft: CLOSED,
  playing: false,
  atMs: 0,
  menu: null,
  strayed: null,
}

/** What the person does to the note, but open it. */
type NoteEvent = Exclude<DraftEvent, { readonly type: "opened" }>

export type PlayerEvent =
  | NoteEvent
  /** The person asked to go there: the bar, or a note's own moment. */
  | { readonly type: "goTo"; readonly atMs: number }
  /** Back a little, to leave a note there. */
  | { readonly type: "back"; readonly id: string }
  /** A note here, asked for. */
  | { readonly type: "noteHere"; readonly id: string; readonly atMs: number }
  | { readonly type: "menuOpened" }
  | { readonly type: "menuClosed"; readonly id: string }
  /** What the element said it did. */
  | { readonly type: "played" }
  | {
      readonly type: "paused"
      readonly id: string
      readonly atMs: number
      /** It ran out, which is no pause of the person's. */
      readonly ended: boolean
    }
  | { readonly type: "stood"; readonly atMs: number }
  /** Something else began to move it, so where it lands is a new place. */
  | { readonly type: "movedByOther" }

/** What is done to the element. */
type PlayerEffect =
  | { readonly type: "pause" }
  | { readonly type: "seek"; readonly atMs: number }

type PlayerStep = {
  readonly state: PlayerState
  readonly effects: ReadonlyArray<PlayerEffect>
}

const stay = (state: PlayerState): PlayerStep => ({ state, effects: [] })

/** Whether it stays put: a note is open, or the menu that may open one. */
export const isHeld = ({ draft, menu }: PlayerState): boolean =>
  draft.kind === "open" || menu !== null

const noteAt = (state: PlayerState, id: string, atMs: number): PlayerState => ({
  ...state,
  atMs,
  menu: null,
  strayed: null,
  draft: step(state.draft, { type: "opened", id, atMs }),
})

/**
 * `onPause`: whether a pause takes the moment for a note, as on a file, or
 * only asking for one does, as on an episode.
 */
export function stepPlayer(
  state: PlayerState,
  event: PlayerEvent,
  onPause: boolean
): PlayerStep {
  const { draft } = state
  switch (event.type) {
    case "toggled":
    case "cancelled":
    case "kept": {
      const next = step(draft, event)
      return stay(next === draft ? state : { ...state, draft: next })
    }
    case "goTo": {
      return isHeld(state)
        ? stay(state)
        : {
            state: { ...state, atMs: event.atMs },
            effects: [{ type: "seek", atMs: event.atMs }],
          }
    }
    case "back": {
      if (draft.kind === "open") return stay(state)
      const atMs = Math.max(0, state.atMs - BACK_MS)
      return {
        state: noteAt(state, event.id, atMs),
        effects: [{ type: "pause" }, { type: "seek", atMs }],
      }
    }
    case "noteHere": {
      return draft.kind === "open"
        ? stay(state)
        : {
            state: noteAt(state, event.id, event.atMs),
            effects: [{ type: "pause" }],
          }
    }
    case "menuOpened": {
      return {
        state: {
          ...state,
          menu: { paused: state.playing || state.menu?.paused === true },
        },
        effects: state.playing ? [{ type: "pause" }] : [],
      }
    }
    case "menuClosed": {
      const { menu } = state
      return stay(
        menu?.paused === true && onPause
          ? noteAt(
              state,
              event.id,
              draft.kind === "open" ? draft.atMs : state.atMs
            )
          : { ...state, menu: null }
      )
    }
    case "played": {
      // Something else played it on under the note.
      return draft.kind === "open"
        ? { state, effects: [{ type: "pause" }] }
        : stay({ ...state, playing: true, menu: null })
    }
    case "paused": {
      const paused = { ...state, playing: false }
      if (draft.kind === "open") return stay(paused)
      return stay(
        onPause && state.menu === null && !event.ended
          ? noteAt(paused, event.id, event.atMs)
          : { ...paused, atMs: event.atMs }
      )
    }
    case "stood": {
      if (draft.kind === "closed") {
        return stay(
          event.atMs === state.atMs ? state : { ...state, atMs: event.atMs }
        )
      }
      if (Math.abs(event.atMs - draft.atMs) <= NEAR_MS)
        return stay(
          state.strayed === null ? state : { ...state, strayed: null }
        )
      return event.atMs === state.strayed
        ? stay(state)
        : {
            state: { ...state, strayed: event.atMs },
            effects: [{ type: "seek", atMs: draft.atMs }],
          }
    }
    case "movedByOther": {
      return stay(state.strayed === null ? state : { ...state, strayed: null })
    }
    default: {
      return assertNever(event)
    }
  }
}

/** The element, as far as this reads and moves it. */
export type PlayedElement = Pick<
  HTMLMediaElement,
  | "currentTime"
  | "seeking"
  | "ended"
  | "pause"
  | "addEventListener"
  | "removeEventListener"
>

export type HeldPlayer = {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => PlayerState
  /** The element, once it is on the screen; null as it goes. */
  readonly attach: (element: PlayedElement | null) => void
  readonly goTo: (atMs: number) => void
  readonly back: () => void
  readonly noteHere: () => void
  readonly openMenu: () => void
  readonly closeMenu: () => void
  readonly pause: () => void
  readonly note: (event: NoteEvent) => void
}

export function createHeldPlayer(ports: {
  readonly onPause: boolean
  readonly newId: () => string
}): HeldPlayer {
  const listeners = createListeners()
  let state = START_PLAYER
  let element: PlayedElement | null = null
  /** Moves asked of the element here whose start it hasn't told yet. */
  let asked = 0

  const standing = (): number => momentOf(element?.currentTime ?? 0)
  const send = (event: PlayerEvent): void => {
    const next = stepPlayer(state, event, ports.onPause)
    if (next.state !== state) {
      state = next.state
      listeners.notify()
    }
    for (const effect of next.effects) {
      if (element === null) return
      if (effect.type === "pause") element.pause()
      else {
        asked += 1
        element.currentTime = effect.atMs / 1000
      }
    }
  }

  /** Where it stands; on its way somewhere it says that place, not yet its own. */
  const stood = (): void => {
    if (element?.seeking === true) return
    asked = 0
    send({ type: "stood", atMs: standing() })
  }

  const heard = {
    play: (): void => send({ type: "played" }),
    pause: (): void =>
      send({
        type: "paused",
        id: ports.newId(),
        atMs: standing(),
        ended: element?.ended ?? false,
      }),
    seeking: (): void => {
      if (asked > 0) asked -= 1
      else send({ type: "movedByOther" })
    },
    timeupdate: stood,
    seeked: stood,
  }
  const EVENTS = ["play", "pause", "seeking", "timeupdate", "seeked"] as const

  return {
    subscribe: listeners.add,
    getSnapshot: () => state,
    attach: (next): void => {
      for (const name of EVENTS) element?.removeEventListener(name, heard[name])
      element = next
      asked = 0
      for (const name of EVENTS) element?.addEventListener(name, heard[name])
    },
    goTo: (atMs): void => send({ type: "goTo", atMs }),
    back: (): void => send({ type: "back", id: ports.newId() }),
    noteHere: (): void =>
      send({ type: "noteHere", id: ports.newId(), atMs: standing() }),
    openMenu: (): void => send({ type: "menuOpened" }),
    closeMenu: (): void => send({ type: "menuClosed", id: ports.newId() }),
    pause: (): void => element?.pause(),
    note: send,
  }
}
