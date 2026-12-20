/**
 * Today's waits on home's reading of a day said (CLK9), on the phone: one
 * runtime (`./day-hearing`) over the shared wait (`lib/home-hearing`), each
 * read through `GET /voice-notes/:id/day` (`lib/home-link/day-heard`), its
 * rows made offers on the day the take is about (`./heard-day`).
 */
import { assertNever } from "@some-ui/core-utils"

import type { DayHearingRuntime, DayRead } from "@/lib/clock/day-hearing"
import { createDayHearing } from "@/lib/clock/day-hearing"
import { offersOf } from "@/lib/clock/heard-day"
import type { Day } from "@/lib/clock/types"
import type { Reading } from "@/lib/home-hearing"
import { hearOnHome } from "@/lib/home-hearing"
import { askDay } from "@/lib/home-link/day-heard"
import { askFastTrack } from "@/lib/home-link/fast-track"

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

/** Home's reading of note `id`, about `day`, as the shared wait reads it. */
async function readDay(
  id: string,
  day: Day,
  now: number | null
): Promise<Reading<DayRead>> {
  const said = await askDay(id, now)
  switch (said.kind) {
    case "heard": {
      return {
        kind: "heard",
        value: {
          k: "rows",
          offers: offersOf(said.rows, day),
          unread: said.unread,
        },
      }
    }
    case "unheard": {
      return { kind: "heard", value: { k: "unheard" } }
    }
    case "notYet":
    case "notHeld":
    case "busy":
    case "unpaired":
    case "unreadable":
    case "unreachable": {
      return said
    }
    default: {
      return assertNever(said)
    }
  }
}

let runtime: DayHearingRuntime | null = null

/** The phone's waits on home's reading of each day said. */
export function phoneDayHearing(): DayHearingRuntime {
  runtime ??= createDayHearing({
    hear: (id, day, now, gone) =>
      hearOnHome(
        id,
        {
          fastTrack: askFastTrack,
          read: (note) => readDay(note, day, now),
          wait,
          now: Date.now,
        },
        gone
      ),
  })
  return runtime
}
