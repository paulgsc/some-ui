/**
 * What moves when home says it runs another version than the one that refused
 * something this phone keeps (RFA1, `./sent`): the lanes that send it hear it
 * and go again. Hearing the same version, or one with nothing refused, moves
 * nothing, so no lane runs for it.
 */
import { localStorageOrNull } from "@some-ui/core-utils"

import { movesSignal } from "@/lib/moves"

import { homeIs } from "./home-version"
import { pairing } from "./index"
import { heldUnder, refusesAny } from "./sent"

const shelf = movesSignal()
const rest = movesSignal()

/** Kept shelf items go again (Practice's lane). */
export const shelfAgain = shelf.moves

/** Ideas, episode notes, videos, the work tracker's spans, notes around a session or the app events go again. */
export const refusedAgain = rest.moves

/** Home said it runs `version`. */
export function heardHomeVersion(version: string): void {
  const before = heldUnder(localStorageOrNull(), pairing())
  homeIs(version)
  if (before === null || before.home === version) return
  const refuses = refusesAny(before)
  if (refuses.shelf) shelf.moved()
  if (refuses.rest) rest.moved()
}
