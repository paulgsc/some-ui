/**
 * Clock's dial (#3845), as the phone draws it, for `../clock-fit.spec.ts`:
 * open on the places, at 21:07 on a fixed day, with two windows kept since
 * the evening began (eating, then leisure) so the time face has arcs to
 * draw and Keep this? has a stretch to name.
 */
import type { JSX } from "react"
import { useTheme } from "@/providers/theme"
import { nightOf } from "@some-ui/styles/theme"

import { modeRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { DAY } from "@/lib/clock/types"
import { DialSheet } from "@/components/clock/dial-sheet"

/** 21:07 on a Thursday. */
const NOW = 1045 * DAY + 21 * 60 + 7

const at = (hh: number, mm = 0): number => NOW - (NOW % DAY) + hh * 60 + mm

function kept(): ReadonlyArray<ClockRecord> {
  const out: Array<ClockRecord> = []
  const windows = [
    { task: "home/eat", from: at(18), until: at(18, 40) },
    { task: "home/leisure", from: at(18, 40), until: at(20, 30) },
  ] as const
  windows.forEach(({ task, from, until }, i) => {
    out.push(
      modeRecord(task, { from, until }, out, {
        id: `fit-${String(i)}`,
        at: "2026-12-11T20:30:00.000Z",
        now: until,
      })
    )
  })
  return out
}

const KNOWN = fold(kept())
const noop = (): void => undefined

/** The dial in the page's theme's night, as Today draws it. */
const Dial = (): JSX.Element => (
  <DialSheet
    night={nightOf(useTheme().resolved.id)}
    open
    now={NOW}
    known={KNOWN}
    policy={CLOCK_POLICY}
    onClose={noop}
    onKept={noop}
  />
)

export const CLOCK_FIXTURES = { "clock-dial": Dial }

export type ClockId = keyof typeof CLOCK_FIXTURES
