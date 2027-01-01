/**
 * The runtime of each way into a practice (RD3b; `./way-in` is the model):
 * it feeds the model what the phone's page sees, sends each way in as an
 * `entered` event, and stamps the practice's own `taken` and `left` with
 * the way it was reached as they go to the sink (`lib/app-events`).
 *
 * - **What it sees:** the page starting, the app back at the front (`visibilitychange`,
 *   and `someui:launch`, which `MainActivity` sends when a notification
 *   brings the open app to the front), each place the router settles on, and
 *   the marks openers leave (`markWayIn`).
 * - **Which evidence it stamps:** the `taken` and `left` of the affordances
 *   Clock counts as each practice (`CLOCK_POLICY.sources`), never a Clock
 *   affordance's or another practice's.
 * - **Only the phone's**: installed in the Android build alone (main.tsx),
 *   so the desktop web sends no way in and stamps nothing.
 *
 * Its state lives for as long as the page does, and nowhere else.
 */
import type { EngagementEvent } from "@some-ui/engagement"
import { engage } from "@some-ui/engagement"

import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { PracticeId } from "@/lib/clock/types"
import { PRACTICES } from "@/lib/clock/types"
import { entryRoot } from "@/lib/wings/entry"

import type { Entered, EntryInput, Mark, Way } from "./way-in"
import { NO_ENTRY, stepEntry } from "./way-in"

/** The affordance each practice's way in is, in its pipeline. */
const WAY_IN = {
  topik: { pipeline: "topik", affordance: "practice-entry" },
  "rust-rounds": { pipeline: "rust-rounds", affordance: "practice-entry" },
  interview: { pipeline: "jobs", affordance: "practice-entry" },
} as const satisfies Readonly<
  Record<PracticeId, { pipeline: string; affordance: string }>
>

/** The way in as its pipeline's `entered` event, at `at`. */
function enteredEvent(
  { practice, entry, route, launch, offer }: Entered,
  at: string
): EngagementEvent {
  return {
    ...WAY_IN[practice],
    surface: "apk",
    at,
    kind: "entered",
    entry,
    route,
    launch,
    ...(offer === undefined ? {} : { offer }),
  }
}

/** The practice whose evidence `event` is, as Clock counts it, or null. */
function practiceOf(event: EngagementEvent): PracticeId | null {
  return (
    PRACTICES.find((practice) =>
      CLOCK_POLICY.sources[practice].some(
        (s) =>
          s.pipeline === event.pipeline &&
          s.affordance === event.affordance &&
          s.surface === event.surface
      )
    ) ?? null
  )
}

/**
 * How long a reminder's way in waits to be sent. `MainActivity` says the app
 * was already open (`someui:launch`) in a later turn than the tap itself, so
 * the page can hear the tap first, and would read it cold.
 */
const LAUNCH_WORD_MS = 1_000

/** What the runtime is fed: a place needs no id, which it makes itself. */
type Fed =
  | Exclude<EntryInput, { k: "at" }>
  | { readonly k: "at"; readonly path: string; readonly id?: string }

export type PracticeEntry = {
  readonly feed: (input: Fed) => void
  /** `event` with the way in its practice was reached, when it is that practice's evidence. */
  readonly stamp: (event: EngagementEvent) => EngagementEvent
  /** The last place it was told of, or null before the page's first. */
  readonly path: () => string | null
}

/** A runtime over its ports: where events go, how ids and times are made. */
export function createPracticeEntry(
  send: (event: EngagementEvent) => void = engage,
  newId: () => string = () => crypto.randomUUID(),
  clock: () => Date = () => new Date()
): PracticeEntry {
  let state = NO_ENTRY
  return {
    feed: (input): void => {
      const full: EntryInput =
        input.k === "at" ? { ...input, id: input.id ?? newId() } : input
      const next = stepEntry(state, full)
      state = next.state
      const { entered } = next
      if (entered === null) return
      const at = clock().toISOString()
      if (entered.route !== "reminder") send(enteredEvent(entered, at))
      else
        setTimeout(() => {
          send(enteredEvent({ ...entered, launch: state.launch }, at))
        }, LAUNCH_WORD_MS)
    },
    stamp: (event): EngagementEvent => {
      if (event.kind !== "taken" && event.kind !== "left") return event
      const practice = practiceOf(event)
      const entry = practice === null ? undefined : state.current[practice]
      return entry === undefined ? event : { ...event, entry }
    },
    path: () => state.path,
  }
}

let runtime: PracticeEntry | null = null

/** The page's own runtime, made once. */
const page = (): PracticeEntry => (runtime ??= createPracticeEntry())

/** `event` with its way in, where the page's runtime knows one. */
export const stampEntry = (event: EngagementEvent): EngagementEvent =>
  runtime === null ? event : runtime.stamp(event)

/**
 * An opener is about to go to `practice` (or, for a wing's icon, wherever
 * it leads: null) this `way`: the next place the router settles on is
 * reached so.
 */
export function markWayIn(practice: PracticeId | null, way: Way): void {
  const mark: Mark = { practice, way }
  page().feed({ k: "mark", mark })
}

/**
 * A wing's icon was tapped while the app is open (`someui:wing`), to open
 * `to`: the app was already open, whatever order the page hears it come to
 * the front in, and the place it opens is reached directly.
 */
export function markWingIcon(to: string): void {
  const entry = page()
  entry.feed({ k: "front", started: false })
  // Already there, the router goes nowhere, so no place would use the mark
  // and the next step within the practice would take it for a way in.
  if (entry.path() === to) return
  entry.feed({ k: "mark", mark: { practice: null, way: { route: "direct" } } })
}

/** A reminder was tapped, to open `href`: whatever it leads into is reached so. */
export function markReminder(href: string): void {
  const entry = page()
  entry.feed({
    k: "mark",
    mark: { practice: null, way: { route: "reminder" } },
  })
  // Already there, it is a way in now, whatever page comes next: the reminder
  // brought the owner to it.
  const path = href.split("?")[0] ?? href
  if (entry.path() === path) entry.feed({ k: "at", path })
}

/** What the runtime reads of the router: where it is, and each place it settles on. */
export type RouterPlaces = {
  readonly pathname: () => string
  readonly onPlace: (listener: (pathname: string) => void) => () => void
}

let installed = false

/**
 * Starts the page's runtime: the page began now (cold), and from here on every place, every return to the
 * front and every warm launch is fed to it. Once per page.
 */
export function installPracticeEntry(
  router: RouterPlaces,
  doc: Pick<Document, "visibilityState" | "addEventListener"> = document,
  win: Pick<Window, "addEventListener"> = window
): void {
  if (installed) return
  installed = true
  const entry = page()
  const first = router.pathname()
  // A page that starts at a wing's root was opened by its icon: MainActivity
  // loads one only for an icon or a shortcut.
  const wing: Mark | null =
    entryRoot(first) === undefined
      ? null
      : { practice: null, way: { route: "direct" } }
  entry.feed({ k: "began", launch: "cold", mark: wing })
  entry.feed({ k: "at", path: first })
  router.onPlace((pathname) => entry.feed({ k: "at", path: pathname }))
  // A page that loaded hidden is still the app starting the first time it
  // shows; every later return to the front is the app already open.
  let shown = doc.visibilityState === "visible"
  doc.addEventListener("visibilitychange", () => {
    if (doc.visibilityState !== "visible") return
    entry.feed({ k: "front", started: !shown })
    shown = true
  })
  // MainActivity: a notification brought the open app to the front. It can
  // reach the page before or after the notification's own tap
  // (`LAUNCH_WORD_MS`).
  win.addEventListener("someui:launch", () => {
    shown = true
    entry.feed({ k: "front", started: false })
  })
}
