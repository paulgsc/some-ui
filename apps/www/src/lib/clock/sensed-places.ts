/**
 * Every sensed place at once (#3907): which one the owner is sensed at now,
 * and each one's stretches, from the sensors' own sensing (`./sensed` for
 * home, `./sensed-stretches` for the car). Pure; the dial and the Now face read
 * it.
 */
import type { Sensing } from "@/lib/clock/sensed"
import { homeAt, sensedSpans } from "@/lib/clock/sensed"
import type { StretchSensing } from "@/lib/clock/sensed-stretches"
import { connectedNow, stretchSpans } from "@/lib/clock/sensed-stretches"
import type { SensedPlace, SensedSpans } from "@/lib/clock/sensors"
import { placeNowOf } from "@/lib/clock/sensors"
import type { Minute } from "@/lib/clock/types"

export type Sensings = { readonly home: Sensing; readonly car: StretchSensing }

/** The place the owner is sensed at `now`, or null (C2241: the car first). */
export const placeAt = (s: Sensings, now: Minute): SensedPlace | null =>
  placeNowOf({ home: homeAt(s.home, now), car: connectedNow(s.car) })

/** Each place's stretches: those kept, and the one under way. */
export const sensedNow = (
  kept: SensedSpans,
  s: Sensings,
  now: Minute
): SensedSpans => ({
  home: sensedSpans(kept.home, s.home),
  car: stretchSpans(kept.car, s.car, now),
})
