/**
 * The runtime behind Settings' choice of the car's Bluetooth (#3907): it
 * steps `./choice` with what each call to the phone answers, and tells the
 * car's sensing to read again once a choice is kept. One per page load; the
 * section reads its snapshot.
 * Each pick's calls hang on its own `AbortController`, which "Not now"
 * aborts (CBT1, #3959), and so does each keep: letting go of one stops the
 * screen waiting, and once its calls end, what is chosen is read again
 * (WT1).
 */
import { assertNever, createListeners } from "@some-ui/core-utils"
import type { ForeignOutcome, Waiting } from "@some-ui/intent-kit"
import { briefWait, waiting } from "@some-ui/intent-kit"

import { keepCarSoFar, rereadCar } from "@/lib/clock/sensed-car"
import { askPhone, isOnPhone } from "@/lib/phone-permissions"

import type { Choice, ChoiceEvent } from "./choice"
import { CHOICE_START, stepChoice } from "./choice"
import type { CarDevice } from "./index"
import {
  chooseDevice,
  chosenDevice,
  pairedDevices,
  READ_DEADLINE_MS,
} from "./index"
import { CAR_LINK_WORDS as W } from "./words"

const listeners = createListeners()
let choice: Choice = CHOICE_START
/** The latest pick; aborting one that has ended changes nothing. */
let picking: AbortController | null = null
/** The keep under way, until it ends or is let go. */
let keeping: AbortController | null = null
/**
 * Bumped by every tap that starts something (a pick, a keep, a let-go): a
 * keep let go reads what is chosen only if nothing started since, before
 * and after that read.
 */
let generation = 0

function dispatch(event: ChoiceEvent): void {
  const next = stepChoice(choice, event)
  if (next === choice) return
  choice = next
  listeners.notify()
}

/** Steps with `outcome`'s value as `ok` makes it, or its failure in the owner's words; nothing once `signal` aborted. */
async function answer<T>(
  outcome: Promise<ForeignOutcome<T>>,
  ok: (value: T) => ChoiceEvent,
  signal?: AbortSignal
): Promise<void> {
  const done = await outcome
  if (signal?.aborted === true) return
  switch (done.status) {
    case "succeeded": {
      dispatch(ok(done.value))
      return
    }
    case "failed": {
      dispatch({ type: "failed", problem: done.error.summary })
      return
    }
    case "abandoned": {
      return
    }
    default: {
      assertNever(done)
    }
  }
}

export const carChoice = (): Choice => choice

export const subscribeCarChoice = listeners.add

/** Reads what was chosen, once the section shows. */
export function readCarChoice(): void {
  if (choice.at !== "reading") return
  void answer(chosenDevice(), (chosen) => ({ type: "read", chosen }))
}

/** Asks for "Nearby devices" through the phone's one permissions path, then lists the paired devices to pick from. */
export function pickCar(): void {
  if (choice.at !== "shown") return
  dispatch({ type: "pick" })
  generation += 1
  picking?.abort()
  picking = new AbortController()
  void listAfterAsking(picking.signal)
}

/** Back at the front while asking: lists at once if "Nearby devices" is on now, else keeps waiting on the ask. */
async function lookAgain(): Promise<void> {
  const before = picking
  if (!(await isOnPhone("nearby"))) return
  if (picking !== before || choice.at !== "asking") return
  before?.abort()
  picking = new AbortController()
  await listAllowed(picking.signal)
}

/**
 * While the section shows: back at the front while still asking, the owner
 * may have turned "Nearby devices" on in Android's settings meanwhile, so it
 * reads whether it is on, which never asks again. Returns what stops it.
 */
export function watchCarChoice(
  doc: Pick<
    Document,
    "visibilityState" | "addEventListener" | "removeEventListener"
  > = document
): () => void {
  const back = (): void => {
    if (doc.visibilityState === "visible" && choice.at === "asking")
      void lookAgain()
  }
  doc.addEventListener("visibilitychange", back)
  // Back on this section from within the app (Settings › Permissions, say)
  // changes no visibility, so it looks once as it shows.
  back()
  return (): void => {
    doc.removeEventListener("visibilitychange", back)
  }
}

async function listAfterAsking(signal: AbortSignal): Promise<void> {
  const asked = await askPhone("nearby", signal)
  if (signal.aborted) return
  if (asked.kind !== "ok") {
    dispatch({
      type: "failed",
      problem: asked.kind === "unavailable" ? W.cantAsk : W.unasked,
    })
    return
  }
  switch (asked.value) {
    case "granted": {
      await listAllowed(signal)
      return
    }
    case "denied": {
      dispatch({ type: "failed", problem: W.denied })
      return
    }
    case "blocked":
    case "settings-only": {
      dispatch({ type: "failed", problem: W.blocked })
      return
    }
    default: {
      assertNever(asked.value)
    }
  }
}

async function listAllowed(signal: AbortSignal): Promise<void> {
  dispatch({ type: "allowed" })
  await answer(
    pairedDevices(signal),
    (devices) => ({ type: "listed", devices }),
    signal
  )
}

/** Keeps `device` as the car's, or with null, stops sensing the car. */
export function chooseCar(device: CarDevice | null): void {
  const before = choice
  dispatch({ type: "choose", device })
  if (choice === before) return
  generation += 1
  keeping?.abort()
  keeping = new AbortController()
  void save(device, keeping.signal)
}

/**
 * Keeps what the phone heard of the device chosen before, then the choice,
 * then reads anew. Let go, it says nothing, and once its calls end it reads
 * what is chosen, since the phone may have kept the new one.
 */
async function save(
  device: CarDevice | null,
  signal: AbortSignal
): Promise<void> {
  // A choice lets go of what the phone holds: never before it was read and
  // kept, the stretch under way to now included.
  if (!(await rereadCar()) || !keepCarSoFar()) {
    if (!signal.aborted) dispatch({ type: "failed", problem: W.failed })
    return
  }
  await answer(chooseDevice(device), () => ({ type: "saved" }), signal)
  await rereadCar()
  if (keeping?.signal === signal) keeping = null
  else if (signal.aborted) await rereadAfterLetGo(lettingGo.get(signal))
}

/** The generation each keep was let go at. */
const lettingGo = new WeakMap<AbortSignal, number>()

/**
 * A keep let go has ended: shows what the phone holds, unless a pick or a
 * keep started since, before the read or while it ran. A failed read says
 * nothing: the choice shown is the one the person left.
 */
async function rereadAfterLetGo(at: number | undefined): Promise<void> {
  if (at !== generation) return
  const read = await chosenDevice()
  if (at !== generation || read.status !== "succeeded") return
  dispatch({ type: "reread", chosen: read.value })
}

/** "Not now" while a choice is kept: the screen stops waiting on it. */
export function letGoOfKeeping(): void {
  if (choice.at !== "saving") return
  generation += 1
  if (keeping !== null) lettingGo.set(keeping.signal, generation)
  keeping?.abort()
  keeping = null
  dispatch({ type: "let-go" })
}

export function cancelCarPick(): void {
  picking?.abort()
  picking = null
  dispatch({ type: "cancel" })
}

/**
 * What the screen says while a tap waits on the phone (WT1): reading what
 * was chosen is one call of at most `READ_DEADLINE_MS`, waited through;
 * asking for nearby devices, listing the paired ones and keeping a choice
 * (up to three calls of that bound) can each be let go.
 */
export function carWaiting(c: Choice): Waiting | null {
  switch (c.at) {
    case "reading": {
      return briefWait(W.reading, READ_DEADLINE_MS)
    }
    case "asking":
    case "listing": {
      return waiting(W[c.at], cancelCarPick)
    }
    case "saving": {
      return waiting(W.saving, letGoOfKeeping)
    }
    case "shown":
    case "picking": {
      return null
    }
    default: {
      return assertNever(c)
    }
  }
}
