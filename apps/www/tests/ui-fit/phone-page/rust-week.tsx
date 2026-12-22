/**
 * A week of Rust Rounds as the phone shows it (RR13), on the `/2` sample
 * week (Tallowbrook) with a take per point (RR24): its brief, then each
 * ticket's flow, read, academy, an exercise and voice (RR25, RR29), for
 * `../rust-week-fit.spec.ts`, which walks it by its own buttons. What it
 * keeps is in memory, so each load opens the week afresh; the microphone
 * is the simulated one, at rest, and home is near.
 */
import type { JSX } from "react"
import { useState } from "react"
import { inMemoryStorage } from "@some-ui/core-utils"
import type { RustWeekPorts } from "@some-ui/rust-rounds"
import { RustWeek, TALLOWBROOK_HELD } from "@some-ui/rust-rounds"
import { ONE_TAKE } from "@some-ui/voice-capture"
import { simulatedPattern } from "@some-ui/voice-capture/testing"

/**
 * The sample week, its first ticket with a reading at each place one can be
 * (RR39): the ticket, a fork and an academy step. The week as it was written
 * points at none.
 */
const WEEK: NonNullable<RustWeekPorts["week"]> = {
  ...TALLOWBROOK_HELD,
  week: {
    ...TALLOWBROOK_HELD.week,
    tickets: TALLOWBROOK_HELD.week.tickets.map((ticket, i) =>
      i === 0
        ? {
            ...ticket,
            readings: [
              { kind: "ticket" as const },
              { kind: "fork" as const, fork: 1 },
              { kind: "academy" as const, item: 1 },
            ].map((place) => ({
              for: place,
              source: "ownership-paper" as const,
              what: "What the borrow checker keeps count of",
              part: "The abstract, from its second sentence",
              why: "It names the permissions a move or a borrow takes away, which each option here turns on.",
              minutes: 2,
              url: "https://arxiv.org/abs/2309.04134",
              chapter: "https://drive.google.com/file/d/sample/view",
            })),
          }
        : ticket
    ),
  },
}

/** Midweek, while the sample week is open. */
const NOW = Date.parse("2026-11-19T18:00:00Z")

function fixturePorts(): RustWeekPorts {
  const { pattern, store } = simulatedPattern({
    options: { ...ONE_TAKE, send: "on-confirm" },
  })
  return {
    week: WEEK,
    takes: {
      pattern,
      takes: { getSnapshot: store.getSnapshot, subscribe: store.subscribe },
      discard: store.discard,
      release: store.release,
    },
    storage: inMemoryStorage(),
    home: { reach: () => "near", subscribe: () => (): void => undefined },
    heard: () => Promise.resolve({ kind: "notYet" }),
    homeHolds: () => false,
    onHomeHolds: () => (): void => undefined,
    now: () => NOW,
    newId: () => "fit",
    onVisibility: (listener) => {
      listener(false)
      return (): void => undefined
    },
    engage: () => undefined,
    perPoint: true,
    verdicts: false,
  }
}

export const RustWeekFixture = (): JSX.Element => {
  const [ports] = useState(fixturePorts)
  return <RustWeek ports={ports} />
}
