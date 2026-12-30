/**
 * What Rust Rounds shows of home's, read beside the queue (`./beside`,
 * HERD9): the weeks and the open week's time first, which its screen opens
 * on, from any screen as the app comes to the front; then the rounds of the
 * cards, only while Rust Rounds is open (C3106), since they can be many and
 * go ahead of what waits to be sent. The lane (`./rust-rounds`) only sends,
 * and reads back the time it sent.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { currentWeek, exchangeWeeks, readRounds } from "@some-ui/rust-rounds"

import { phoneRounds, phoneWeeks } from "@/lib/rust-rounds"
import { RUST_PULLS } from "@/lib/rust-rounds/words"

import { createBeside } from "./beside"
import { pullsBeside } from "./beside-pull"
import { readRustSpans } from "./rust-spans"

/** The weeks home holds, then the time spent on the one open now. */
export const rustWeeks = createBeside(() => [
  (send: HomeCall): Promise<HomeExchanged> => exchangeWeeks(phoneWeeks(), send),
  async (send: HomeCall): Promise<HomeExchanged> => {
    const week = currentWeek(phoneWeeks().held().weeks, Date.now())
    return readRustSpans(send, week?.week.id ?? null)
  },
])

/** The rounds this phone lacks, and the runs its cards wait for. */
export const rustCards = createBeside(() => [
  (send: HomeCall): Promise<HomeExchanged> => readRounds(phoneRounds(), send),
])

/** Reads the weeks while the app is in front (`./beside`'s `watch`). */
export const watchRustWeeks = (): (() => void) => rustWeeks.watch()

/** Reads the weeks at every pull on a screen that says which is open; returns the stop. */
export const pullRustWeeks = (): (() => void) =>
  pullsBeside([[RUST_PULLS.weeks, rustWeeks]])

/** Reads what Rust Rounds shows while it does, and at every pull; returns the stop. */
export function watchRustScreen(): () => void {
  const stops = [
    rustWeeks.watch(),
    rustCards.watch(),
    pullRustWeeks(),
    pullsBeside([[RUST_PULLS.cards, rustCards]]),
  ]
  return () => {
    for (const stop of stops) stop()
  }
}
