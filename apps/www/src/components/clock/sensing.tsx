/**
 * Starts Clock's reading of home's answers for the page's life (C2133,
 * `lib/clock/sensed-home`): mounted once by the Android app's shell, beside
 * the lanes. It draws nothing.
 */
import { useEffect } from "react"

import { startSensingHome } from "@/lib/clock/sensed-home"

export const ClockSensing = (): null => {
  useEffect(startSensingHome, [])
  return null
}
