/**
 * The runtime behind Settings' choice of the car's Bluetooth (#3907): it
 * steps `./choice` with what each call to the phone answers, and tells the
 * car's sensing to read again once a choice is kept. One per page load; the
 * section reads its snapshot.
 * Each pick's calls hang on its own `AbortController`, which "Not now"
 * aborts (CBT1, #3959).
 */
import { assertNever, createListeners } from "@some-ui/core-utils"
import type { ForeignOutcome, Waiting } from "@some-ui/intent-kit"
import { waiting } from "@some-ui/intent-kit"

import { keepCarSoFar, rereadCar } from "@/lib/clock/sensed-car"
import { askPhone, isOnPhone } from "@/lib/phone-permissions"

import type { Choice, ChoiceEvent } from "./choice"
import { CHOICE_START, stepChoice } from "./choice"
import type { CarDevice } from "./index"
import { chooseDevice, chosenDevice, pairedDevices } from "./index"
import { CAR_LINK_WORDS as W } from "./words"

const listeners = createListeners()
let choice: Choice = CHOICE_START
/** The latest pick; aborting one that has ended changes nothing. */
let picking: AbortController | null = null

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
  void save(device)
}

/** Keeps what the phone heard of the device chosen before, then the choice, then reads anew. */
async function save(device: CarDevice | null): Promise<void> {
  // A choice lets go of what the phone holds: never before it was read and
  // kept, the stretch under way to now included.
  if (!(await rereadCar()) || !keepCarSoFar()) {
    dispatch({ type: "failed", problem: W.failed })
    return
  }
  await answer(chooseDevice(device), () => ({ type: "saved" }))
  await rereadCar()
}

export function cancelCarPick(): void {
  picking?.abort()
  picking = null
  dispatch({ type: "cancel" })
}

/**
 * What the screen says while Choose or Change waits on Android (WT1): asking
 * for nearby devices and listing the paired ones, either of which the person
 * can let go. Keeping a choice is not one of them yet: it chains up to three
 * calls of `READ_DEADLINE_MS` each, so it is no brief wait, and it has no way
 * out (#3972's row 3); the screen says it on its own.
 */
export function carWaiting(c: Choice): Waiting | null {
  switch (c.at) {
    case "asking":
    case "listing": {
      return waiting(W[c.at], cancelCarPick)
    }
    case "reading":
    case "shown":
    case "picking":
    case "saving": {
      return null
    }
    default: {
      return assertNever(c)
    }
  }
}
