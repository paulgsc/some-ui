/**
 * What this phone saw happen as it ran (CK2, #2381; epic #2369): one event
 * per obligation it ran to an ending, saying how it ended, how long it took,
 * which screen it came from and which build, kept here until home holds it
 * (`lib/home-link/app-events`, through the outbox every record takes). Every
 * real use is then evidence, not only the paths someone thought to try.
 *
 * Two families ride it: `outcome`, whether the machinery worked (every take
 * of every screen on the take kit, `@some-ui/voice-capture`'s
 * `setTakeOutcomes`; a listening, a spoken line and a note sent home later),
 * and `engagement`, whether the owner used what a pipeline offered (ENGAGE
 * ENG2, #2535: `recordEngagement`, in `@some-ui/engagement`'s vocabulary).
 * One store, one lane, one home route (`PUT /app-events/:id`) and one home
 * table.
 *
 * What an event carries is the owner's C3 (#2369): the ending, timings and
 * the screen, or the pipeline, affordance and surface, by the code's own
 * names. No audio, no words, no item content (`checkEvent` holds it for an
 * engagement event before it is kept; read back, one is held to its shape
 * alone, `isEventShape`, so a later build's registry strands none);
 * home refuses any field outside its family's own (paulgsc/server
 * `app_event_repo`, docs/identity.md invariant 33).
 *
 * Kept in the page's storage, so the viewer build's in-memory copy holds it
 * there (`lib/demo/viewer-storage`) and nothing is sent. At most
 * `APP_EVENTS_WAITING` wait; past that a new one is not kept, and the old
 * ones stay until home holds them: nothing waiting is let go before home has
 * it.
 */
import { isRecord } from "@some-ui/core-utils"
import type { EngagementEvent } from "@some-ui/engagement"
import {
  checkEvent,
  isEventShape,
  PIPELINES,
  setEngagementSink,
} from "@some-ui/engagement"
import { reportNotKept } from "@some-ui/intent-kit"
import type { TakeOutcome } from "@some-ui/voice-capture"
import { setTakeOutcomes } from "@some-ui/voice-capture"

import { boundedList } from "@/lib/bounded-list"
import { stampEntry } from "@/lib/practice-entry"

const APP_EVENTS_KEY = "some-ui:app-events"

/** How many may wait for home; a new one past it is not kept. */
export const APP_EVENTS_WAITING = 500

/** How an ending reads: it worked, it failed, or the person stopped it. */
export type Went = "worked" | "failed" | "stopped"

/** One obligation run to an ending, in the form home keeps it. */
export type OutcomeEvent = {
  readonly family: "outcome"
  /** This phone's id for it, so a retried send stores nothing new. */
  readonly id: string
  /** When it started, as an ISO 8601 instant. */
  readonly at: string
  /** The build's commit, when the build knows it. */
  readonly build: string | null
  /** The registry's process family (`packages/assurance`, `processes`). */
  readonly process: string
  readonly screen: string
  readonly ending: string
  readonly went: Went
  readonly readyMs: number | null
  readonly durationMs: number | null
  readonly peak: number | null
}

/** Whether the owner used what was offered (ENG1's union), as home keeps it. */
export type EngagementAppEvent = EngagementEvent & {
  readonly family: "engagement"
  readonly id: string
  readonly build: string | null
}

export type AppEvent = OutcomeEvent | EngagementAppEvent

/**
 * Every take ending as the event names it, and how it reads. A take kept
 * but never heard (D4) reads as failed: a silent microphone is what a broken
 * one looks like (MIC0, #2370). A take refused because another screen holds
 * the microphone is the app keeping its rule, so it reads as stopped.
 */
export const TAKE_WENT = {
  kept: "worked",
  "kept-unheard": "failed",
  short: "stopped",
  early: "stopped",
  full: "failed",
  failed: "failed",
  "blocked-denied": "failed",
  "blocked-unsupported": "failed",
  "blocked-busy": "failed",
  "blocked-elsewhere": "stopped",
  "blocked-full": "failed",
  "blocked-failed": "failed",
} as const satisfies Record<string, Went>

type TakeEndingId = keyof typeof TAKE_WENT

/** The registry's process family every take belongs to. */
const TAKE_PROCESS = "phone-recording"

/** The ending id a take's outcome names. */
function takeEndingId({ ended }: TakeOutcome): TakeEndingId {
  if (ended.ending === "blocked") return `blocked-${ended.reason ?? "failed"}`
  if (ended.ending === "kept" && ended.unheard) return "kept-unheard"
  return ended.ending
}

const roundPeak = (peak: number): number => Math.round(peak * 1_000) / 1_000

/** The longest time home takes for a step; longer is a clock that jumped, not a take. */
const MOST_MS = 86_400_000

/**
 * A step's time as home takes it: whole milliseconds, though the recorder's
 * clock counts in fractions, and none where a clock that jumped gave no time a
 * take can have.
 */
function wholeMs(ms: number | null): number | null {
  if (ms === null) return null
  const whole = Math.round(ms)
  return whole >= 0 && whole <= MOST_MS ? whole : null
}

/**
 * A take's outcome as an event: `now` stands in for a start not timed.
 *
 * **TE5 (promise): home takes every event a take leaves.**
 * - _Claim:_ `takeEventOf` makes an event of the shape home's `PUT
 *   /app-events/:id` takes: its times whole milliseconds up to a day, or none.
 * - _Family:_ every ending, on every screen that records × each time as the recorder and the kit give it
 *   (none, whole, a fraction, past a day, negative, not a number).
 * - _Proof:_ `index.test.ts` runs every such event through the shape, and the
 *   `app_events.take_named_otherwise` contract (`@some-ui/contract-harness`)
 *   asks home itself about the body this makes from a recorder's own times.
 * - _Tolerance:_ an event kept by a build before this waits as it was made.
 */
export function takeEventOf(
  outcome: TakeOutcome,
  id: string,
  build: string | null,
  now: number
): OutcomeEvent {
  const ending = takeEndingId(outcome)
  return {
    family: "outcome",
    id,
    at: new Date(outcome.startedAt ?? now).toISOString(),
    build,
    process: TAKE_PROCESS,
    screen: outcome.screen,
    ending,
    went: TAKE_WENT[ending],
    readyMs: wholeMs(outcome.readyMs),
    durationMs: wholeMs(outcome.durationMs),
    peak: outcome.peak === null ? null : roundPeak(outcome.peak),
  }
}

function isEngagementAppEvent(value: unknown): value is EngagementAppEvent {
  if (!isRecord(value) || value.family !== "engagement") return false
  const { family: _family, id, build, ...event } = value
  return (
    typeof id === "string" &&
    (build === null || typeof build === "string") &&
    isEventShape(event)
  )
}

function isAppEvent(value: unknown): value is AppEvent {
  if (isEngagementAppEvent(value)) return true
  return (
    isRecord(value) &&
    value.family === "outcome" &&
    typeof value.id === "string" &&
    typeof value.at === "string" &&
    typeof value.process === "string" &&
    typeof value.screen === "string" &&
    typeof value.ending === "string" &&
    typeof value.went === "string"
  )
}

const waiting = boundedList(APP_EVENTS_KEY, APP_EVENTS_WAITING, isAppEvent)
const listeners = new Set<() => void>()
let snapshot: ReadonlyArray<AppEvent> | null = null
let revision = 0

function changed(): void {
  snapshot = null
  revision += 1
  for (const listener of listeners) listener()
}

/** The events waiting for home, newest first: the same array until one changes. */
export function appEventsWaiting(): ReadonlyArray<AppEvent> {
  snapshot ??= waiting.read()
  return snapshot
}

/** Moves each time an event is kept or let go: what asks the lane for a run. */
export function appEventsRevision(): number {
  return revision
}

export function subscribeAppEvents(listener: () => void): () => void {
  listeners.add(listener)
  return (): void => {
    listeners.delete(listener)
  }
}

/**
 * Keeps `event` to wait for home; false when full, which Settings › Status
 * says (`STATUS_LIMITS.appEvents`), or when storage refuses, which is told.
 */
export function keepAppEvent(event: AppEvent): boolean {
  if (appEventsWaiting().length >= APP_EVENTS_WAITING) return false
  if (waiting.put(event, (other) => other.id === event.id) === "unwritable") {
    reportNotKept("usage")
    return false
  }
  changed()
  return true
}

/** Lets go of the events home holds as they were sent, by id. */
export function letGoHeldAppEvents(ids: ReadonlySet<string>): void {
  if (ids.size === 0) return
  if (waiting.remove((event) => ids.has(event.id))) changed()
}

/**
 * Keeps one engagement event to wait for home, under a new id and `build`:
 * what `installAppEvents` makes the page's engagement sink. False when the
 * registry doesn't pass it (`checkEvent`: an affordance it doesn't list, a
 * field outside its kind's, a place or answer not the affordance's), or when
 * the store is full or refuses.
 */
export function recordEngagement(
  event: EngagementEvent,
  build: string | null,
  id: string = crypto.randomUUID()
): boolean {
  const checked = checkEvent(event, PIPELINES)
  if (!checked.ok) return false
  return keepAppEvent({ ...checked.event, family: "engagement", id, build })
}

let installed = false

/**
 * Keeps every take's outcome, and every engagement event a pipeline hands
 * `@some-ui/engagement`'s `engage`, from now on, under the build `build`
 * names. Once per page. A practice's own `taken` and `left` are stamped here
 * with the way in it was reached (`lib/practice-entry`, RD3b), so no
 * practice's code has to know it.
 */
export function installAppEvents(
  build: string | null = import.meta.env.VITE_BUILD_COMMIT || null
): void {
  if (installed) return
  installed = true
  setTakeOutcomes((outcome) => {
    keepAppEvent(takeEventOf(outcome, crypto.randomUUID(), build, Date.now()))
  })
  setEngagementSink((event) => {
    recordEngagement(stampEntry(event), build)
  })
}
