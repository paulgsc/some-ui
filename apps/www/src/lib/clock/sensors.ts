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
import type { Span } from "@/lib/clock/types"

export const SENSORS = {
  /** Home answered the phone on its own network. */
  link: "home",
  /** The owner's car Bluetooth (an FM radio adapter) is connected. */
  bluetooth: "car",
} as const satisfies Readonly<Record<string, Place>>

export type Sensor = keyof typeof SENSORS
export type SensedPlace = (typeof SENSORS)[Sensor]

export const isSensor = (v: unknown): v is Sensor =>
  typeof v === "string" && Object.hasOwn(SENSORS, v)

/**
 * Sensed places, the one that wins first when two are sensed at once
 * (C2241): in the car on the driveway, home's network still answers.
 */
const SENSED_PLACES = [
  "car",
  "home",
] as const satisfies ReadonlyArray<SensedPlace>

/** A stretch a place was sensed in. */
export type SensedSpan = Span & { readonly place: SensedPlace }

/** Each sensed place's stretches, oldest first. */
export type SensedSpans = Readonly<Record<SensedPlace, ReadonlyArray<Span>>>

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
