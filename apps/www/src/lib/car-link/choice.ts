/**
 * Choosing the car's Bluetooth in Settings (#3907), as one closed state and a
 * pure `step`: what was chosen is read, the owner asks to choose, "Nearby
 * devices" is asked for through Settings › Permissions' one path, the paired
 * devices are listed, and the one picked, or none, is kept. A failure is said in the owner's words
 * (`./words`), and what was chosen stays as it was.
 *
 * CBT1 (#3959): every state a tap leads to ends in `shown`, by an answer or
 * by `cancel` ("Not now") from each wait on the phone; `waitOf` names what
 * the screen says meanwhile (`__tests__/choice-runtime.test.ts`).
 */
import { assertNever } from "@some-ui/core-utils"

import type { CarDevice } from "./index"

export type Choice =
  /** Reading what was chosen. */
  | { readonly at: "reading" }
  /** What is chosen, and what last failed, if anything. */
  | {
      readonly at: "shown"
      readonly chosen: CarDevice | null
      readonly problem: string | null
    }
  /** Asking Android for "Nearby devices", which may put its question up. */
  | { readonly at: "asking"; readonly chosen: CarDevice | null }
  /** Listing the paired devices. */
  | { readonly at: "listing"; readonly chosen: CarDevice | null }
  /** The owner picks from `devices`. */
  | {
      readonly at: "picking"
      readonly chosen: CarDevice | null
      readonly devices: ReadonlyArray<CarDevice>
    }
  /** Keeping `to`, the device picked, or null: stop sensing. */
  | {
      readonly at: "saving"
      readonly chosen: CarDevice | null
      readonly to: CarDevice | null
    }

export type ChoiceEvent =
  | { readonly type: "read"; readonly chosen: CarDevice | null }
  | { readonly type: "failed"; readonly problem: string }
  | { readonly type: "pick" }
  /** "Nearby devices" is on. */
  | { readonly type: "allowed" }
  | { readonly type: "listed"; readonly devices: ReadonlyArray<CarDevice> }
  | { readonly type: "choose"; readonly device: CarDevice | null }
  | { readonly type: "saved" }
  /** "Not now": lets go of asking, listing or picking. */
  | { readonly type: "cancel" }

export const CHOICE_START: Choice = { at: "reading" }

const chosenOf = (c: Choice): CarDevice | null =>
  c.at === "reading" ? null : c.chosen

const shown = (chosen: CarDevice | null, problem: string | null): Choice => ({
  at: "shown",
  chosen,
  problem,
})

export function stepChoice(c: Choice, e: ChoiceEvent): Choice {
  switch (e.type) {
    case "read": {
      return c.at === "reading" ? shown(e.chosen, null) : c
    }
    case "failed": {
      return c.at === "shown" || c.at === "picking"
        ? c
        : shown(chosenOf(c), e.problem)
    }
    case "pick": {
      return c.at === "shown" ? { at: "asking", chosen: c.chosen } : c
    }
    case "allowed": {
      return c.at === "asking" ? { at: "listing", chosen: c.chosen } : c
    }
    case "listed": {
      return c.at === "listing"
        ? { at: "picking", chosen: c.chosen, devices: e.devices }
        : c
    }
    case "choose": {
      return c.at === "picking" || (c.at === "shown" && e.device === null)
        ? { at: "saving", chosen: c.chosen, to: e.device }
        : c
    }
    case "saved": {
      return c.at === "saving" ? shown(c.to, null) : c
    }
    case "cancel": {
      return c.at === "asking" || c.at === "listing" || c.at === "picking"
        ? shown(c.chosen, null)
        : c
    }
    default: {
      return assertNever(e)
    }
  }
}

/** What the screen says while it waits on the phone after a tap, and whether "Not now" lets go of it; null when it doesn't wait. */
export type ChoiceWait = {
  readonly on: "asking" | "listing" | "saving"
  readonly cancellable: boolean
}

export function waitOf(c: Choice): ChoiceWait | null {
  switch (c.at) {
    case "reading":
    case "shown":
    case "picking": {
      return null
    }
    case "asking":
    case "listing": {
      return { on: c.at, cancellable: true }
    }
    case "saving": {
      return { on: c.at, cancellable: false }
    }
    default: {
      return assertNever(c)
    }
  }
}
