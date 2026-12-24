/**
 * The phone's game bites (`./runtime`): one store per page load, its record
 * in this device's storage, its audio on a shelf of its own, and the bites
 * it could not keep yet held here for the page load, apart from any
 * screen. Phone-only (`build.paths.ts`). The recorder is
 * `@some-ui/game-week`; what sends a bite home is the home link's voice
 * lane (`lib/home-link/voice-copy`).
 */
import type { GameWeekPorts } from "@some-ui/game-week"
import { SOUNDBITE_BITS_PER_SECOND } from "@some-ui/soundbites/contract"
import {
  blobShelf,
  micRecorder,
  onPageVisibility,
} from "@some-ui/voice-capture"

import { after } from "@/lib/clock"
import { browserLocalStorage } from "@/lib/tenant/storage"

import type { GameBites } from "./runtime"
import { createGameBites } from "./runtime"

let bites: GameBites | null = null

/** Made on first use, so importing this module reads nothing. */
export function phoneGameBites(): GameBites {
  bites ??= createGameBites({
    storage: browserLocalStorage,
    // No byte cap on the shelf: a keep it refused would hold the bite in
    // memory only. The bites' own limit refuses a new bite before it is
    // said (`@some-ui/game-week`'s GWR1, #2264); every bite kept stays until
    // home holds it (GW3).
    shelf: blobShelf({
      dbName: "some-ui.game-bites",
      maxBytes: Number.POSITIVE_INFINITY,
    }),
    now: () => Date.now(),
    after,
    onVisibility: onPageVisibility,
  })
  return bites
}

/**
 * The recorder's ports this phone provides; home's feed, the choices and
 * which bites wait for home no more or have no sound there (the home link's
 * `gameDoneWaiting`, `gameNoSound`) are the page's.
 */
export function phoneBitePorts(): Omit<
  GameWeekPorts,
  "feed" | "prefs" | "doneWaiting"
> {
  return {
    startRecording: micRecorder({ bitsPerSecond: SOUNDBITE_BITS_PER_SECOND }),
    store: phoneGameBites(),
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
    onVisibility: onPageVisibility,
  }
}
