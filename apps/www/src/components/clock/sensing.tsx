/**
 * Starts Clock's sensing of where the owner is for the page's life: home's
 * answers (C2133, `lib/clock/sensed-home`) and the car's Bluetooth (#3907,
 * `lib/clock/sensed-car`). Mounted once by the Android app's shell, beside
 * the lanes. It draws nothing.
 */
import { useEffect } from "react"

import { startSensingCar } from "@/lib/clock/sensed-car"
import { startSensingHome } from "@/lib/clock/sensed-home"

export const ClockSensing = (): null => {
  useEffect(startSensingHome, [])
  useEffect(startSensingCar, [])
  return null
}
