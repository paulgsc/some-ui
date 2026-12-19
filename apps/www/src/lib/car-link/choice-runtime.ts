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
/** Keeps whose calls have not ended, let go or not. */
let inFlight = 0
/** Bumped by each keep started: a read under way when one starts is stale. */
let keepGeneration = 0
/**
 * A keep was let go, or a read of what is chosen has not yet landed since:
 * the screen may not show what the phone holds.
 */
let unsettled = false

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
    if (doc.visibilityState !== "visible") return
    if (choice.at === "asking") void lookAgain()
    // A keep let go whose read back failed: read it again.
    if (inFlight === 0) void settle()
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
  keepGeneration += 1
  inFlight += 1
  keeping?.abort()
  keeping = new AbortController()
  void save(device, keeping.signal)
}

/**
 * Keeps what the phone heard of the device chosen before, then the choice,
 * then reads anew. Let go, it says nothing, and sends no choice it has not
 * sent yet; once the last keep under way ends, what is chosen is read again,
 * since one let go may have reached the phone.
 */
async function save(
  device: CarDevice | null,
  signal: AbortSignal
): Promise<void> {
  try {
    // A choice lets go of what the phone holds: never before it was read and
    // kept, the stretch under way to now included.
    if (!(await rereadCar()) || !keepCarSoFar()) {
      if (!signal.aborted) dispatch({ type: "failed", problem: W.failed })
      return
    }
    if (signal.aborted) return
    await answer(chooseDevice(device), () => ({ type: "saved" }), signal)
    await rereadCar()
  } finally {
    inFlight -= 1
    if (keeping?.signal === signal) keeping = null
    if (inFlight === 0 && unsettled) await settle()
  }
}

/** Whether a read back is under way, so two never run at once. */
let settling = false

/**
 * Shows what the phone holds once no keep is under way, reading again while
 * a keep started during the read leaves it stale and none is under way now.
 * A failed read says nothing; the next keep's end, or the app's return to
 * the front, reads again.
 */
async function settle(): Promise<void> {
  if (settling) return
  settling = true
  try {
    while (unsettled && inFlight === 0) {
      const at = keepGeneration
      const read = await chosenDevice()
      if (at !== keepGeneration) continue
      if (read.status !== "succeeded") return
      unsettled = false
      dispatch({ type: "reread", chosen: read.value })
    }
  } finally {
    settling = false
  }
}

/** "Not now" while a choice is kept: the screen stops waiting on it. */
export function letGoOfKeeping(): void {
  if (choice.at !== "saving") return
  unsettled = true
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
 * (two reads of the car, each of which may wait behind one under way, and
 * the choice itself: no single bound) can each be let go.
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
