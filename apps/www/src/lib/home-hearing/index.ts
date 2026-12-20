/**
 * A voice note heard by home, while a screen waits on it (KP4 C1607, CLK9):
 * once the voice lane has taken the take home, the screen asks home to hear
 * it next (`home-link/fast-track`), then reads home's reading of it every
 * few seconds until home has heard it, for a few minutes at most, and not
 * once the screen is gone. Each kind reads its own reading through `read`:
 * the shop's hunch its words (`home-link/heard`), Clock's day its rows
 * (`home-link/day-heard`). A take not heard in time is `held` when home said
 * it holds it, else `going`: not yet known on home, which a home busy
 * throughout is read as too. A home that can't give its reading is `held`
 * once it said it holds the take, and rejects before; the take stays here
 * until home has it either way. A phone not paired is read as a home that
 * can't give its reading, and a reading this build can't read rejects, held
 * or not: these readers have no words for either yet (#3156's sibling list,
 * HA1's Tolerance), so neither is said as "hasn't heard it yet".
 */
import { assertNever } from "@some-ui/core-utils"
import type { HearingTiming } from "@some-ui/soundbites/contract"
import { HEARING_TIMING } from "@some-ui/soundbites/contract"
import type { NotHeard } from "@some-ui/voice-capture"

import type { FastTracked } from "@/lib/home-link/fast-track"

/** Home's reading of a note, once asked: what each kind reads, or why not yet. */
export type Reading<T> =
  | { readonly kind: "heard"; readonly value: T }
  | NotHeard

/** How a wait on home's hearing ends. */
export type Hearing<T> =
  | { readonly kind: "heard"; readonly value: T }
  /** Home holds the take and hasn't heard it in time. */
  | { readonly kind: "held" }
  /** Not yet known on home. */
  | { readonly kind: "going" }

export type HearPorts<T> = {
  readonly fastTrack: (note: string) => Promise<FastTracked>
  readonly read: (note: string) => Promise<Reading<T>>
  readonly wait: (ms: number) => Promise<void>
  readonly now: () => number
}

/** The take `note`'s reading, once home has heard it, or why not yet. */
export async function hearOnHome<T>(
  note: string,
  ports: HearPorts<T>,
  gone: AbortSignal,
  // As often and as long as Studio's idea answers wait for theirs.
  timing: HearingTiming = HEARING_TIMING
): Promise<Hearing<T>> {
  const until = ports.now() + timing.deadlineMs
  let asked = false
  // Home said it holds the take: by its fast-track, or by hearing it.
  let held = false
  for (;;) {
    if (gone.aborted) throw new Error("the screen is gone")
    if (!asked) {
      const tracked = await ports.fastTrack(note)
      // Home holds it and will hear it next, or can't hurry it: just read.
      asked = tracked === "asked" || tracked === "unreachable"
      held ||= tracked === "asked"
    }
    const said = await ports.read(note)
    switch (said.kind) {
      case "heard": {
        return { kind: "heard", value: said.value }
      }
      case "unpaired":
      case "unreachable": {
        if (held) return { kind: "held" }
        throw new Error("home couldn't give the take's reading")
      }
      case "unreadable": {
        throw new Error("home's reading of the take can't be read here")
      }
      case "notYet": {
        held = true
        break
      }
      case "notHeld":
      case "busy": {
        break
      }
      default: {
        return assertNever(said)
      }
    }
    if (ports.now() >= until) return { kind: held ? "held" : "going" }
    await ports.wait(timing.pollMs)
  }
}
