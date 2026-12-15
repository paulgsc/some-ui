/**
 * The vocabulary every pipeline uses to say whether it gets used (ENGAGE
 * ENG1, epic #2533): six events, one closed union, so no wing invents its
 * own.
 *
 * - `offered`: an affordance was put in front of the owner, on a surface.
 *   What counts as the offer is the registry's, per affordance
 *   (`Affordance.offer`): shown on a list, served by a menu, or sent as a
 *   notification.
 * - `taken`: it was started.
 * - `passed-over`: it was offered, and the visit ended or moved on without
 *   it. How the visit ended is one of `VISIT_ENDINGS`, so no pipeline has to
 *   guess.
 * - `left`: it was started and stopped: where (one of the affordance's own
 *   places), after how long (`at` less `startedAt`), and the screen it went
 *   to (`next`).
 * - `said`: a friction answer the owner gave, one of the affordance's own
 *   answers.
 * - `entered`: one way into a practice (#3933, RD3b; the owner's C2390):
 *   its id (`entry`), how it was reached (`route`), whether the app had to
 *   start (`launch`), and the Clock offer it came from (`offer`) when it came
 *   from one. The practice's own `taken` and `left` then carry that `entry`,
 *   so practice is tied to how it was reached by id, never by time.
 *
 * "Came back" is not an event. The reading computes it from the stamps when
 * it is read (canon Prop. 3.2, "Absence is an observation"): the time since
 * a domain or an affordance was last taken is a fact about now, and a timer
 * that wrote rows for it would record the timer, not the owner.
 *
 * **What an event may carry** (CK's C3, the epic's default (a)): which
 * pipeline and affordance, which surface, timings, and how it ended. No
 * words, no audio, no item content. `checkEvent` holds it.
 */

/** What a closed screen's `left` says (`next`) when where it went has no place of its pipeline. */
export const ELSEWHERE = "elsewhere"

/** Where an affordance is: the Android app, or the desktop web. */
export type Surface = "apk" | "web"

export const SURFACES: ReadonlyArray<Surface> = ["apk", "web"]

export const EVENT_KINDS = [
  "offered",
  "taken",
  "passed-over",
  "left",
  "said",
  "entered",
] as const

export type EventKind = (typeof EVENT_KINDS)[number]

/**
 * How a visit ends, for an offer it did not take: a closed list, in the
 * order `endingOf` prefers them when more than one is true at once.
 */
export const VISIT_ENDINGS = [
  {
    id: "put-away",
    name: "You put it away",
    when: "The owner dismissed the offer itself: swiped the notification away, closed the menu, or said not now.",
  },
  {
    id: "took-another",
    name: "You took something else",
    when: "Another affordance offered alongside it was taken instead.",
  },
  {
    id: "offer-changed",
    name: "It was replaced",
    when: "The app took the offer back: a newer one stood in its place, the list it was on changed, or the time it was offered for ran out.",
  },
  {
    id: "moved-on",
    name: "You went elsewhere in the app",
    when: "The owner went to another screen, room or wing without taking it.",
  },
  {
    id: "left-the-app",
    name: "You put the app away",
    when: "The app went to the background, the tab was hidden, or the app or tab closed.",
  },
] as const

export type VisitEnding = (typeof VISIT_ENDINGS)[number]["id"]

/**
 * How a practice was reached (`entered`'s `route`), a closed list: from
 * Clock's suggestion (Now's Open, the foyer's nudge line), a reminder's tap,
 * directly (the wing, Practice Home, the practice's own menu), some other
 * way in the app, or not known.
 */
export const ENTRY_ROUTES = [
  "clock-offer",
  "reminder",
  "direct",
  "other",
  "unknown",
] as const

export type EntryRoute = (typeof ENTRY_ROUTES)[number]

/**
 * Whether the app had to start for it (`entered`'s `launch`): `cold` when
 * this stretch at the front began with the app starting, `warm` when it was
 * already open and came back, `unknown` when that wasn't seen.
 */
export const ENTRY_LAUNCHES = ["cold", "warm", "unknown"] as const

export type EntryLaunch = (typeof ENTRY_LAUNCHES)[number]

/**
 * The one ending a passed-over offer records when several are true at once
 * (the owner swiped a reminder away and then left the app, say): the first
 * of `VISIT_ENDINGS` among them. Undefined when none is, which means the
 * visit has not ended for this offer yet.
 */
export function endingOf(
  seen: ReadonlySet<VisitEnding>
): VisitEnding | undefined {
  return VISIT_ENDINGS.find((ending) => seen.has(ending.id))?.id
}

/** What every event names: the affordance, where, and when (ISO 8601, UTC). */
type Stamp = {
  readonly pipeline: string
  readonly affordance: string
  readonly surface: Surface
  readonly at: string
}

export type EngagementEvent =
  | (Stamp & { readonly kind: "offered" })
  | (Stamp & {
      readonly kind: "taken"
      /** The way in it was started under (`entered`'s `entry`), when known. */
      readonly entry?: string
    })
  | (Stamp & {
      readonly kind: "passed-over"
      /** When it was offered: the visit's start, for this offer. */
      readonly offeredAt: string
      readonly ending: VisitEnding
    })
  | (Stamp & {
      readonly kind: "left"
      /** When it was taken; `at` less this is how long it lasted. */
      readonly startedAt: string
      /** One of the affordance's places: where it stopped. */
      readonly place: string
      /**
       * The screen it went to, when known: one of the affordance's places
       * (`decide`), or a place of an affordance of its pipeline, written
       * `<affordance>.<place>` (`today.today`; the next item of the same
       * affordance too), or `elsewhere` for a screen with no place of its
       * pipeline. A registry id has no dot, and no place is `elsewhere`, so
       * which is plain. Absent: the app went to the back.
       */
      readonly next?: string
      /** The way in its sitting began under (`entered`'s `entry`), when known. */
      readonly entry?: string
    })
  | (Stamp & {
      readonly kind: "said"
      /** One of the affordance's answers. */
      readonly answer: string
    })
  | (Stamp & {
      readonly kind: "entered"
      /** This way in's own id, which the practice's `taken` and `left` carry. */
      readonly entry: string
      readonly route: EntryRoute
      readonly launch: EntryLaunch
      /** The Clock offer it came from: only with `route` `clock-offer`. */
      readonly offer?: string
    })

/**
 * The fields each kind always carries (the payload limit); with
 * `EVENT_EXTRAS`, every field it may carry, and no other.
 */
export const EVENT_FIELDS: {
  readonly [K in EventKind]: ReadonlyArray<
    keyof Extract<EngagementEvent, { kind: K }>
  >
} = {
  offered: ["kind", "pipeline", "affordance", "surface", "at"],
  taken: ["kind", "pipeline", "affordance", "surface", "at"],
  "passed-over": [
    "kind",
    "pipeline",
    "affordance",
    "surface",
    "at",
    "offeredAt",
    "ending",
  ],
  left: [
    "kind",
    "pipeline",
    "affordance",
    "surface",
    "at",
    "startedAt",
    "place",
  ],
  said: ["kind", "pipeline", "affordance", "surface", "at", "answer"],
  entered: [
    "kind",
    "pipeline",
    "affordance",
    "surface",
    "at",
    "entry",
    "route",
    "launch",
  ],
}

/**
 * The fields a kind carries only when the app knows them: a `left`'s `next`,
 * the `entry` a `taken` or `left` began under, an `entered`'s `offer`. An
 * event from a build before one is whole without it.
 */
export const EVENT_EXTRAS: {
  readonly [K in EventKind]: ReadonlyArray<
    keyof Extract<EngagementEvent, { kind: K }>
  >
} = {
  offered: [],
  taken: ["entry"],
  "passed-over": [],
  left: ["next", "entry"],
  said: [],
  entered: ["offer"],
}
