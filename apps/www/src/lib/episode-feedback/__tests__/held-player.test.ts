/**
 * NM1: a note's moment is taken once, and holds until the note closes.
 */
import { describe, expect, it } from "vitest"

import type { Draft } from "@/lib/episode-feedback"
import type {
  HeldPlayer,
  PlayedElement,
  PlayerEvent,
  PlayerState,
} from "@/lib/episode-feedback/held-player"
import {
  createHeldPlayer,
  START_PLAYER,
  stepPlayer,
} from "@/lib/episode-feedback/held-player"

const AT = 163_000

const OPEN: Extract<Draft, { kind: "open" }> = {
  kind: "open",
  id: "n",
  atMs: AT,
  picked: [],
  refused: null,
}
const NOTES: ReadonlyArray<[string, Draft]> = [
  ["just opened", OPEN],
  ["with a tag picked", { ...OPEN, picked: ["pacing"] }],
  ["refused by the phone", { ...OPEN, refused: "unwritable" }],
]
const MOVERS: ReadonlyArray<[string, PlayerEvent]> = [
  ["the bar or a bar of the strip", { type: "goTo", atMs: 331_000 }],
  ["Back 5 seconds", { type: "back", id: "m" }],
  ["another note asked for", { type: "noteHere", id: "m", atMs: 9 }],
  ["the menu", { type: "menuOpened" }],
  ["the menu put away", { type: "menuClosed", id: "m" }],
  ["something playing it", { type: "played" }],
  [
    "a pause, or the page hidden",
    { type: "paused", id: "m", atMs: 170_000, ended: false },
  ],
  ["the file's end", { type: "paused", id: "m", atMs: 600_000, ended: true }],
  ["the player's own time", { type: "stood", atMs: 331_000 }],
  ["something else beginning to move it", { type: "movedByOther" }],
]

describe.each([true, false])(
  "a note open, where a pause takes the moment: %s (NM1)",
  (onPause) => {
    describe.each(NOTES)("%s", (_, draft) => {
      it.each(MOVERS)("is not moved by %s", (_name, event) => {
        for (const menu of [null, { paused: true }, { paused: false }]) {
          const held: PlayerState = { ...START_PLAYER, draft, atMs: AT, menu }
          const { state, effects } = stepPlayer(held, event, onPause)
          expect(state.draft).toBe(draft)
          expect(state.atMs).toBe(AT)
          for (const effect of effects)
            expect(effect).toEqual(
              effect.type === "pause"
                ? { type: "pause" }
                : { type: "seek", atMs: AT }
            )
        }
      })
    })
  }
)

/** An element that plays, pauses and moves as a browser's does, its events told later. */
function standIn(): PlayedElement & {
  readonly play: () => void
  readonly tell: () => void
  readonly is: { playing: boolean; ms: number }
} {
  const END_MS = 600_000
  const target = new EventTarget()
  const is = { playing: false, ms: 0 }
  let told: Array<string> = []
  return {
    is,
    get currentTime(): number {
      return is.ms / 1000
    },
    set currentTime(seconds: number) {
      is.ms = Math.min(END_MS, Math.round(seconds * 1000))
      told.push("seeked", "timeupdate")
      if (is.playing && is.ms === END_MS) this.pause()
    },
    seeking: false,
    get ended(): boolean {
      return is.ms === END_MS
    },
    play: (): void => {
      if (is.playing) return
      is.playing = true
      told.push("play")
    },
    pause: (): void => {
      if (!is.playing) return
      is.playing = false
      told.push("timeupdate", "pause")
    },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    tell: (): void => {
      while (told.length > 0) {
        const now = told
        told = []
        for (const name of now) target.dispatchEvent(new Event(name))
      }
    },
  }
}

function made(onPause = true): {
  player: HeldPlayer
  element: ReturnType<typeof standIn>
} {
  let n = 0
  const player = createHeldPlayer({ onPause, newId: () => `n${(n += 1)}` })
  const element = standIn()
  player.attach(element)
  return { player, element }
}

/** Plays to `ms` and pauses there, as the person does. */
function pausedAt(
  { player, element }: ReturnType<typeof made>,
  ms: number
): void {
  element.play()
  element.tell()
  element.is.ms = ms
  player.pause()
  element.tell()
}

describe("the player", () => {
  it("takes the moment of a pause, and puts the file back there when something moves or plays it", () => {
    const at = made()
    const { player, element } = at
    pausedAt(at, AT)
    expect(player.getSnapshot()).toMatchObject({
      playing: false,
      atMs: AT,
      draft: { kind: "open", atMs: AT },
    })
    element.currentTime = 331
    element.tell()
    expect(element.is.ms).toBe(AT)
    element.play()
    element.tell()
    expect(element.is.playing).toBe(false)
    expect(player.getSnapshot().atMs).toBe(AT)
  })

  it("moves again once the note is put away, taking no moment by the move", () => {
    const at = made()
    const { player, element } = at
    pausedAt(at, AT)
    player.note({ type: "cancelled" })
    for (const ms of [200_000, 300_000, 331_000]) player.goTo(ms)
    element.tell()
    expect(element.is.ms).toBe(331_000)
    expect(player.getSnapshot()).toMatchObject({
      atMs: 331_000,
      draft: { kind: "closed" },
    })
    player.noteHere()
    expect(player.getSnapshot().draft).toMatchObject({ atMs: 331_000 })
  })

  it("plays on where the bar is moved as it plays", () => {
    const { player, element } = made()
    element.play()
    element.tell()
    player.goTo(60_000)
    element.tell()
    expect(element.is).toEqual({ playing: true, ms: 60_000 })
    expect(player.getSnapshot().draft.kind).toBe("closed")
  })

  it("takes no moment from the file running out, dragged there or played there", () => {
    const { player, element } = made()
    element.play()
    element.tell()
    player.goTo(700_000)
    element.tell()
    expect(element.is.playing).toBe(false)
    expect(player.getSnapshot().draft.kind).toBe("closed")
    // The same drag goes back.
    player.goTo(60_000)
    element.tell()
    expect(element.is.ms).toBe(60_000)
  })

  it("holds the menu's pause until the menu goes, however often it is opened", () => {
    const { player, element } = made()
    element.play()
    element.tell()
    element.is.ms = AT
    player.openMenu()
    element.tell()
    player.goTo(331_000)
    player.openMenu()
    element.tell()
    expect(element.is.ms).toBe(AT)
    player.closeMenu()
    expect(player.getSnapshot().draft).toMatchObject({ atMs: AT })
  })

  it("puts it back again when it is moved again before it was seen back, for each note", () => {
    const at = made()
    const { player, element } = at
    for (const moment of [AT, 40_000]) {
      pausedAt(at, moment)
      const events = new Map<string, EventListener>()
      const slow = {
        currentTime: 331,
        seeking: false,
        ended: false,
        pause: (): void => undefined,
        addEventListener: (name: string, heard: EventListener): void =>
          void events.set(name, heard),
        removeEventListener: (): void => undefined,
      }
      player.attach(slow)
      for (const seconds of [331, 400, 500]) {
        slow.currentTime = seconds
        events.get("timeupdate")?.(new Event("timeupdate"))
        expect(slow.currentTime).toBe(moment / 1000)
      }
      player.attach(element)
      player.note({ type: "cancelled" })
    }
  })

  it("leaves the menu's choice to say where the note is", () => {
    const back = made()
    back.element.play()
    back.element.tell()
    back.element.is.ms = AT
    back.player.openMenu()
    back.element.tell()
    expect(back.player.getSnapshot().draft.kind).toBe("closed")
    back.player.back()
    back.element.tell()
    expect(back.element.is).toEqual({ playing: false, ms: AT - 5_000 })
    expect(back.player.getSnapshot()).toMatchObject({
      menu: null,
      draft: { atMs: AT - 5_000 },
    })

    // Put away, the menu's pause is a pause like any other.
    const away = made()
    away.element.play()
    away.element.tell()
    away.element.is.ms = AT
    away.player.openMenu()
    away.element.tell()
    away.player.closeMenu()
    expect(away.player.getSnapshot().draft).toMatchObject({ atMs: AT })
    away.player.note({ type: "cancelled" })
    away.player.openMenu()
    away.player.closeMenu()
    expect(away.player.getSnapshot().draft.kind).toBe("closed")
  })

  it("on an episode takes the moment only when a note is asked for, pausing it", () => {
    const at = made(false)
    const { player, element } = at
    pausedAt(at, 1_000)
    expect(player.getSnapshot().draft.kind).toBe("closed")
    element.play()
    element.is.ms = AT
    player.noteHere()
    element.tell()
    expect(element.is.playing).toBe(false)
    element.currentTime = 2
    element.tell()
    expect(element.is.ms).toBe(AT)
    expect(player.getSnapshot().draft).toMatchObject({ atMs: AT })
  })

  it("doesn't ask again of a file that can't be put back", () => {
    const at = made()
    pausedAt(at, AT)
    let asked = 0
    const stuck = new EventTarget()
    at.player.attach({
      get currentTime(): number {
        return 1
      },
      set currentTime(_: number) {
        asked += 1
      },
      seeking: false,
      ended: false,
      pause: () => undefined,
      addEventListener: stuck.addEventListener.bind(stuck),
      removeEventListener: stuck.removeEventListener.bind(stuck),
    })
    for (let i = 0; i < 5; i += 1) stuck.dispatchEvent(new Event("timeupdate"))
    expect(asked).toBe(1)
    expect(at.player.getSnapshot().atMs).toBe(AT)
  })

  it("puts it back when it is moved to the same place again on its way back", () => {
    const at = made()
    pausedAt(at, AT)
    const is = { ms: AT, seeking: false }
    let told: Array<string> = []
    const twice = new EventTarget()
    const other = {
      get currentTime(): number {
        return is.ms / 1000
      },
      set currentTime(seconds: number) {
        is.ms = seconds * 1000
        is.seeking = true
        told.push("seeking")
      },
      get seeking(): boolean {
        return is.seeking
      },
      ended: false,
      pause: (): void => undefined,
      addEventListener: twice.addEventListener.bind(twice),
      removeEventListener: twice.removeEventListener.bind(twice),
    }
    at.player.attach(other)
    const tell = (names: ReadonlyArray<string>): void => {
      for (const name of names) twice.dispatchEvent(new Event(name))
    }
    /** What was asked begins, then lands. */
    const land = (): void => {
      const begun = told
      told = []
      tell(begun)
      is.seeking = false
      tell(["timeupdate", "seeked"])
    }
    other.currentTime = 331
    land()
    // Sent back, and moved again before it is there.
    expect(is).toEqual({ ms: AT, seeking: true })
    other.currentTime = 331
    land()
    land()
    expect(is).toEqual({ ms: AT, seeking: false })
    expect(at.player.getSnapshot().strayed).toBeNull()
  })

  it("doesn't chase a file that lands beside where it is put", () => {
    const at = made()
    let asked = 0
    const is = { ms: 0, seeking: false }
    const beside = new EventTarget()
    at.player.attach({
      get currentTime(): number {
        return is.ms / 1000
      },
      set currentTime(seconds: number) {
        asked += 1
        is.ms = seconds * 1000
        is.seeking = true
      },
      get seeking(): boolean {
        return is.seeking
      },
      ended: false,
      pause: () => undefined,
      addEventListener: beside.addEventListener.bind(beside),
      removeEventListener: beside.removeEventListener.bind(beside),
    })
    at.player.goTo(AT)
    at.player.back()
    asked = 0
    let begun = 0
    for (let i = 0; i < 20; i += 1) {
      for (; begun < asked; begun += 1)
        beside.dispatchEvent(new Event("seeking"))
      if (is.seeking) is.ms = AT - 5_000 + 400
      is.seeking = false
      // Both were queued as it landed.
      beside.dispatchEvent(new Event("timeupdate"))
      beside.dispatchEvent(new Event("seeked"))
    }
    expect(asked).toBe(1)
    expect(at.player.getSnapshot().atMs).toBe(AT - 5_000)
  })

  it("hears an element no more once another is attached", () => {
    const { player, element } = made()
    player.attach(null)
    element.play()
    element.tell()
    expect(player.getSnapshot().playing).toBe(false)
  })

  it("holds one note's moment through any order of what can happen", () => {
    let seed = 7
    const next = (below: number): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
      return Math.floor((seed / 2_147_483_648) * below)
    }
    for (let run = 0; run < 400; run += 1) {
      const { player, element } = made(run % 2 === 0)
      const acts: ReadonlyArray<() => void> = [
        (): void => player.goTo(next(600_000)),
        (): void => player.back(),
        (): void => player.noteHere(),
        (): void => player.openMenu(),
        (): void => player.closeMenu(),
        (): void => player.pause(),
        (): void => player.note({ type: "toggled", category: "voice" }),
        (): void => player.note({ type: "kept", came: "unwritable" }),
        (): void => element.play(),
        (): void => {
          element.currentTime = next(600)
        },
        (): void => {
          if (element.is.playing) element.is.ms += next(5_000)
        },
        (): void => element.tell(),
        (): void => element.tell(),
        (): void => {
          if (next(4) === 0) player.note({ type: "cancelled" })
        },
      ]
      let open: Extract<Draft, { kind: "open" }> | null = null
      for (let i = 0; i < 60; i += 1) {
        acts[next(acts.length)]?.()
        const { draft, atMs } = player.getSnapshot()
        if (draft.kind === "open") {
          if (open?.id === draft.id) expect(draft.atMs).toBe(open.atMs)
          else expect(open).toBeNull()
          expect(atMs).toBe(draft.atMs)
          open = draft
        } else open = null
        if (draft.kind !== "open") continue
        element.tell()
        expect(element.is.playing).toBe(false)
        expect(Math.abs(element.is.ms - draft.atMs)).toBeLessThanOrEqual(250)
      }
    }
  })
})
