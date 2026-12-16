/**
 * What a probe walk leaves beside its snips (C2426): for each step, when it
 * was taken in real time, what the device's and the page's clocks said, the
 * clock jump or return from the background it made, and the page storage it
 * read. A walk's own `walk.json` stays the film's timeline; this is the
 * record a person reads to say what the app did, so nothing in it is
 * smoothed: the real waits are kept, and each jump is marked as one.
 *
 * Written only for a walk that jumps, resumes, moves the network, mocks or reads (`wantsEvidence`), so
 * the walks Snips Capture publishes leave what they always did.
 */

import { z } from "zod"

import type { Step } from "./run"

/** One step's record, as `evidence.json` holds it. */
export type StepEvidence = {
  readonly step: string
  readonly snip: string
  /** Real time from the walk's first step to just after this step's screen was taken, in ms: the waits as they were. */
  readonly elapsedMs: number
  /** The device's wall clock read just after the screen was taken (`shoot`), or null on a stage with no device. */
  readonly device: string | null
  /** The page's own `Date.now()` and time zone, read just after the device's clock. */
  readonly page: { readonly now: string; readonly zone: string }
  /** Minutes the step moved the device's clock forward: a jump, never time that passed. */
  readonly jumpedMinutes?: number
  /** The instant the step set the device's clock to while the app was away: a jump. */
  readonly jumpedTo?: string
  /** The step sent the app to the background and brought it back. */
  readonly resumed?: true
  /** The step turned the stand-in home's answers on or off. */
  readonly network?: "home" | "away"
  /** What the step's screen rests on that the walk made up. */
  readonly mocked?: ReadonlyArray<string>
  /** The step's optional control was not on screen, so nothing was tapped. */
  readonly absent?: true
  /** The page storage the step read, by key; null for a key the page did not hold. */
  readonly storage?: Readonly<Record<string, string | null>>
}

export type WalkEvidence = {
  readonly schema: "some-ui.walk-evidence/1"
  readonly app: string
  readonly version: string
  readonly steps: ReadonlyArray<StepEvidence>
}

/** Whether a walk's steps make a record worth keeping: a jump, a resume or a read. */
export function wantsEvidence(steps: ReadonlyArray<Step>): boolean {
  return steps.some(
    (s) =>
      s.action.kind === "jump" ||
      s.action.kind === "resume" ||
      s.action.kind === "network" ||
      s.mocked !== undefined ||
      (s.reads?.length ?? 0) > 0
  )
}

/** The page's clock and zone, as `PAGE_CLOCK` reads them. */
export const PageClockSchema = z.object({ now: z.string(), zone: z.string() })

/** Page storage, as `readsScript` reads it. */
export const ReadsSchema = z.record(z.string(), z.string().nullable())

/** The page's clock and zone, read in the page. */
export const PAGE_CLOCK =
  "({ now: new Date().toISOString(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone })"

/** The script that reads `keys` from the page's storage. */
export function readsScript(keys: ReadonlyArray<string>): string {
  return `Object.fromEntries(${JSON.stringify(keys)}.map((k) => [k, window.localStorage.getItem(k)]))`
}
