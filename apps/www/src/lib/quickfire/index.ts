/**
 * Quickfire on the phone (QF2, paulgsc/some-ui#4471): this device's storage,
 * clipboard and desk of spoken reasons, one current take a card, its item the
 * card's ref (`reasonRef`, `<set>:<card>`). A reason has no Let go: it is the
 * owner's words, kept as said. Phone-only (`build.paths.ts`).
 */
import { ONE_TAKE } from "@some-ui/voice-capture"

import { copyText } from "@/lib/clipboard"
import { patternDesk, patternPort } from "@/lib/takes-desk"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { QUICKFIRE_TAKE_MAX_MS, QUICKFIRE_TAKES_MAX } from "./budget"
import type { WithReasons } from "./reasons"
import { withReasons } from "./reasons"
import type { Quickfire, QuickfirePorts } from "./runtime"
import { createQuickfire } from "./runtime"
import type { QuickfireStore } from "./store"
import { quickfireStore } from "./store"

/** No Let go: the take is the owner's words, and home keeps it as said. */
export const QUICKFIRE_SHAPE = {
  takes: ONE_TAKE.takes,
  play: ONE_TAKE.play,
  letGo: "none",
} as const

export const quickfireDesk = patternDesk({
  key: "some-ui:quickfire.takes",
  screen: "quickfire",
  from: null,
  dbName: "some-ui.quickfire-takes",
  limits: { max: QUICKFIRE_TAKES_MAX, maxMs: QUICKFIRE_TAKE_MAX_MS },
  shape: QUICKFIRE_SHAPE,
})

export const sweepQuickfireTakes = quickfireDesk.sweep

/** A reason as the desk keeps it. */
export type { Take as QuickfireTake } from "@/lib/takes-desk"

let store: QuickfireStore | null = null

/** This phone's one store: the screen writes to it and the lane sends from it. */
export function phoneQuickfireStore(): QuickfireStore {
  store ??= quickfireStore(browserLocalStorage)
  return store
}

export type QuickfireTakes = WithReasons<ReturnType<typeof patternPort>>

let takes: QuickfireTakes | null = null

/** The phone's spoken reasons, each tied to its pick as it is kept. */
export function phoneQuickfireTakes(): QuickfireTakes {
  takes ??= withReasons(patternPort(quickfireDesk), phoneQuickfireStore(), () =>
    Date.now()
  )
  return takes
}

/** Quickfire on this phone, with what `home` holds (`lib/home-link/quickfire-copy`). */
export const phoneQuickfire = (
  home: Pick<QuickfirePorts, "home" | "hear" | "came">
): Quickfire =>
  createQuickfire({
    ...home,
    store: phoneQuickfireStore(),
    write: copyText,
    now: () => Date.now(),
  })
