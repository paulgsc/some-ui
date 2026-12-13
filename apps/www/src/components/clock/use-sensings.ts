/**
 * Where the phone senses the owner, as the screens read it (#3907): home's
 * sensing and the car's, each from its runtime's snapshot.
 */
import { useMemo, useSyncExternalStore } from "react"

import { sensedCar, subscribeSensedCar } from "@/lib/clock/sensed-car"
import { sensedHome, subscribeSensedHome } from "@/lib/clock/sensed-home"
import type { Sensings } from "@/lib/clock/sensed-places"

export function useSensings(): Sensings {
  const home = useSyncExternalStore(subscribeSensedHome, sensedHome)
  const car = useSyncExternalStore(subscribeSensedCar, sensedCar)
  return useMemo(() => ({ home, car }), [home, car])
}
