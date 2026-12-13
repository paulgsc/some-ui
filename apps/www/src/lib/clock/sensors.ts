/**
 * Where the phone senses the owner is (#3907): each sensor and the one place
 * it senses, as a table known at compile time. Home is sensed from home's
 * answers (C2133, `./sensed`); the car from its Bluetooth radio adapter
 * connecting (C2240, `./sensed-car`). A sensed place is kept as a `mode`
 * record whose `via` is the sensor and `path` its place, so a new sensor is a
 * new row here, never a new kind of record.
 *
 * Pure.
 */
import type { Mode, Place } from "@/lib/clock/modes"
import { placeOf } from "@/lib/clock/modes"
import type { Minute, Span } from "@/lib/clock/types"

export const SENSORS = {
  /** Home answered the phone on its own network. */
  link: "home",
  /** The owner's car Bluetooth (an FM radio adapter) is connected. */
  bluetooth: "car",
} as const satisfies Readonly<Record<string, Place>>

export type Sensor = keyof typeof SENSORS
export type SensedPlace = (typeof SENSORS)[Sensor]

/**
 * Whether a sensor's stretch can end unheard, its end unknown (C2243): a
 * connection's can (the phone missed the disconnect); home's answers can't,
 * since a stretch of them ends at its last answer.
 */
export const ENDS_UNHEARD = {
  link: false,
  bluetooth: true,
} as const satisfies Readonly<Record<Sensor, boolean>>

export const isSensor = (v: unknown): v is Sensor =>
  typeof v === "string" && Object.hasOwn(SENSORS, v)

/**
 * Sensed places, the one that wins first when two are sensed at once
 * (C2241): in the car on the driveway, home's network still answers.
 */
export const SENSED_PLACES = [
  "car",
  "home",
] as const satisfies ReadonlyArray<SensedPlace>

/**
 * A stretch a place was sensed in. `unended`: it ended unheard (C2243), and
 * `until` is the last minute it was known to hold; the owner says the rest.
 */
export type SensedStretch = Span & { readonly unended?: true }

/** A stretch a place was sensed in, and the place. */
export type SensedSpan = SensedStretch & { readonly place: SensedPlace }

/** Each sensed place's stretches, oldest first. */
export type SensedSpans = Readonly<
  Record<SensedPlace, ReadonlyArray<SensedStretch>>
>

/** Where the owner is sensed now, given which places are: the first in `SENSED_PLACES`, or null. */
export const placeNowOf = (
  now: Readonly<Record<SensedPlace, boolean>>
): SensedPlace | null => SENSED_PLACES.find((p) => now[p]) ?? null

/** Whether `mode` claims a place other than the one sensed now: an impossible claim. */
export const elsewhere = (mode: Mode, placeNow: SensedPlace | null): boolean =>
  placeNow !== null && placeOf(mode) !== placeNow

/** Every sensed stretch, tagged with its place, by start. */
export const allSensed = (spans: SensedSpans): ReadonlyArray<SensedSpan> =>
  SENSED_PLACES.flatMap((place) =>
    spans[place].map((s) => ({ ...s, place }))
  ).sort((a, b) => a.from - b.from)

/**
 * The first stretch sensed at another place than `mode`'s that a window
 * from `from` to `until` overlaps where no stretch at its place was sensed
 * too: what the keep sheet warns of. Sensed at both (the car on the
 * driveway, home's network still answering) is no warning; only the part
 * of the window no stretch at its place covers counts.
 */
export function sensedElsewhere(
  sensed: ReadonlyArray<SensedSpan>,
  mode: Mode,
  from: Minute,
  until: Minute
): SensedSpan | undefined {
  const at = placeOf(mode)
  const own = sensed.filter((s) => s.place === at)
  return sensed.find((s) => {
    if (s.place === at) return false
    // The part of the window this stretch covers, less every own-place stretch.
    let left: Array<Span> = [
      { from: Math.max(s.from, from), until: Math.min(s.until, until) },
    ]
    for (const o of own)
      left = left.flatMap((l) =>
        [
          { from: l.from, until: Math.min(l.until, o.from) },
          { from: Math.max(l.from, o.until), until: l.until },
        ].filter((r) => r.until > r.from)
      )
    return left.some((l) => l.until > l.from)
  })
}
