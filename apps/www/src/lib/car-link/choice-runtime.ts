/**
 * The runtime behind Settings' choice of the car's Bluetooth (#3907): it
 * steps `./choice` with what each call to the phone answers, and tells the
 * car's sensing to read again once a choice is kept. One per page load; the
 * section reads its snapshot.
 */
import { assertNever, createListeners } from "@some-ui/core-utils"
import type { ForeignOutcome } from "@some-ui/intent-kit"

import { keepCarSoFar, rereadCar } from "@/lib/clock/sensed-car"
import { askPhone } from "@/lib/phone-permissions"

import type { Choice, ChoiceEvent } from "./choice"
import { CHOICE_START, stepChoice } from "./choice"
import type { CarDevice } from "./index"
import { chooseDevice, chosenDevice, pairedDevices } from "./index"
import { CAR_LINK_WORDS as W } from "./words"

const listeners = createListeners()
let choice: Choice = CHOICE_START

function dispatch(event: ChoiceEvent): void {
  const next = stepChoice(choice, event)
  if (next === choice) return
  choice = next
  listeners.notify()
}

/** Steps with `outcome`'s value as `ok` makes it, or its failure in the owner's words. */
async function answer<T>(
  outcome: Promise<ForeignOutcome<T>>,
  ok: (value: T) => ChoiceEvent
): Promise<void> {
  const done = await outcome
  if (done.status === "succeeded") dispatch(ok(done.value))
  else if (done.status === "failed")
    dispatch({ type: "failed", problem: done.error.summary })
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
  void listAfterAsking()
}

async function listAfterAsking(): Promise<void> {
  const asked = await askPhone("nearby")
  if (asked.kind !== "ok") {
    dispatch({ type: "failed", problem: W.failed })
    return
  }
  switch (asked.value) {
    case "granted": {
      await answer(pairedDevices(), (devices) => ({ type: "listed", devices }))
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
  dispatch({ type: "cancel" })
}
