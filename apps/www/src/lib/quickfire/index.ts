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
import type { Quickfire } from "./runtime"
import { createQuickfire } from "./runtime"
import { quickfireStore } from "./store"

const desk = patternDesk({
  key: "some-ui:quickfire.takes",
  screen: "quickfire",
  from: null,
  dbName: "some-ui.quickfire-takes",
  limits: { max: QUICKFIRE_TAKES_MAX, maxMs: QUICKFIRE_TAKE_MAX_MS },
  // No Let go: the take is the owner's words, and home keeps it as said.
  shape: { takes: ONE_TAKE.takes, play: ONE_TAKE.play, letGo: "none" },
})

export type { Take as QuickfireTake } from "@/lib/takes-desk"

export const sweepQuickfireTakes = desk.sweep
/** The desk, for the copy home (`lib/home-link/voice-copy`). */
export const quickfireDesk = desk

export type QuickfireTakes = ReturnType<typeof patternPort>

let takes: QuickfireTakes | null = null

export function phoneQuickfireTakes(): QuickfireTakes {
  takes ??= patternPort(desk)
  return takes
}

export const phoneQuickfire = (): Quickfire =>
  createQuickfire({
    store: quickfireStore(browserLocalStorage),
    write: copyText,
    now: () => Date.now(),
  })
