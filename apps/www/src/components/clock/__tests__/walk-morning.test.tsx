/**
 * @vitest-environment jsdom
 *
 * The Clock walk's morning on Now (#3937; C2372): the walk's sample
 * (`tests/walk/clock-morning.json`) seeded into the phone's records, read at
 * the snips' frozen minute, the steps the walk takes
 * (`packages/video-motion/src/walk/clock.ts`). What the landing's Clock
 * story says of its frames holds here before a capture runs: Clock guesses
 * the morning's routine with getting dressed still open, one piece changed
 * to Eating and its start saved, then Interview offered for the time left
 * of breakfast. A change to Clock's guess that would break the walk fails
 * here, not in Snips Capture after merge.
 */
import { ThemeProvider } from "@/providers/theme"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import sample from "@tests/walk/clock-morning.json"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { deckShown } from "@/lib/clock/deck-shown"
import { fold } from "@/lib/clock/fold"
import { OFFER_WORDS } from "@/lib/clock/offer-words"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import { clockRecords } from "@/lib/clock/records"
import { minuteOf, timeOf } from "@/lib/clock/time"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { FROZEN_AT } from "@/lib/snips"
import { NowView } from "@/components/clock/now"

const N = CLOCK_WORDS.now

/** The frozen minute on the emulator's wall clock, which is in UTC. */
const FROZEN = ((): number => {
  const at = new Date(FROZEN_AT)
  return minuteOf(
    new Date(
      at.getUTCFullYear(),
      at.getUTCMonth(),
      at.getUTCDate(),
      at.getUTCHours(),
      at.getUTCMinutes()
    )
  )
})()

beforeEach(() => {
  localStorage.clear()
  for (const [key, value] of Object.entries(sample.storage))
    localStorage.setItem(key, value)
  deckShown(FROZEN, CLOCK_POLICY, 0)
})
afterEach(() => {
  cleanup()
})

/** Now as the phone draws it, re-reading what was kept, as each step does. */
function show(): void {
  cleanup()
  render(
    <ThemeProvider>
      <NowView
        now={FROZEN}
        known={fold(clockRecords())}
        policy={CLOCK_POLICY}
        placeNow={null}
        deckIsDue={false}
        onDeckShown={vi.fn()}
        onTimesheet={vi.fn()}
        onLearned={vi.fn()}
        onPractice={vi.fn()}
      />
    </ThemeProvider>
  )
}

describe("the Clock walk's morning (C2372)", () => {
  it("guesses the routine, takes one piece changed, and offers practice that fits", () => {
    show()
    // Clock's guess: the morning's routine, with getting dressed under
    // Last reported, its end unknown; nothing offered yet.
    const routine = screen.getByRole("button", { name: /^Routine: Getting up/ })
    expect(
      within(screen.getByRole("region", { name: N.lastReported })).getByText(
        "Getting dressed"
      )
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: /^Open Interview/ })).toBeNull()

    // Change only this piece: Eating, the place kept.
    fireEvent.click(routine)
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /^Eating$/,
      })
    )
    // What the walk waits for: the changed piece marked so, the place
    // still Clock's guess.
    screen.getByRole("button", { name: /^Activity: Eating, You changed$/ })
    screen.getByRole("button", { name: /^Place: Home, Clock guessed$/ })

    // Breakfast saved from now.
    fireEvent.click(
      screen.getByRole("button", {
        name: N.quickAt(N.startNow, timeOf(FROZEN)),
      })
    )
    expect(fold(clockRecords()).happened.checkIns.at(-1)).toEqual(
      expect.objectContaining({ mode: "home/eat", from: FROZEN })
    )

    // Breakfast as said, under Recorded, as the walk waits for it; then the
    // practice that fits what is left of it.
    show()
    expect(
      within(screen.getByRole("region", { name: N.recorded })).getAllByText(
        "Eating"
      ).length
    ).toBeGreaterThan(0)
    const offer = within(
      screen.getByRole("region", { name: OFFER_WORDS.heading })
    )
    expect(offer.getByRole("button", { name: /Interview/ })).toBeTruthy()
    expect(offer.getByRole("button", { name: /Not now/ })).toBeTruthy()
  })
})
