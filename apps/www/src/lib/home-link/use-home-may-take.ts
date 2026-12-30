/** `homeMayTake` for a screen, which follows what home says. Never asks. */
import { useSyncExternalStore } from "react"

import { homeMayTake } from "./home-takes"
import { onServes, servesNow } from "./serves-now"

export const useHomeMayTake = (epoch: number): boolean =>
  homeMayTake(epoch, useSyncExternalStore(onServes, servesNow))
