/**
 * Clock's screens as its walks find them (#3937, C2425, C2428): one place
 * for the selectors every Clock walk (`./clock`, `./clock-jump`,
 * `./clock-day`) waits for and taps, and the steps they share. Each is
 * Clock's own words (`apps/www/src/lib/clock/words.ts`), read as source,
 * not imported: this package doesn't depend on the app.
 */

import type { Step } from "./run"

/** Now's Save start time, under Clock's guess. */
export const SAVE_START = 'section[aria-label="Save start time"]'
/** Now while Clock guesses: "What are you doing?". */
export const GUESS = 'section[aria-label="What are you doing?"]'
/** Now while it holds what was said. */
export const RECORDED = 'section[aria-label="Recorded"]'
/** What was last said, on the guess. */
export const LAST_REPORTED = 'section[aria-label="Last reported"]'
/** Timesheet's day, which only Timesheet shows. */
export const TIMESHEET = 'section[aria-label="The day, hour by hour"]'
/** Now's Timesheet button, and Timesheet's own way back is "‹ Now". */
export const TIMESHEET_BUTTON = 'button:has-text("Timesheet")'
/** Practice that fits now, Now's offer. */
export const PRACTICE_NOW = 'section[aria-label="Practice that fits now"]'

/**
 * Clock's gap deck, put off with Later if it came (#4008): it comes at its
 * own moment, over Now, so the tap is optional, and evidence.json says
 * whether it was there.
 */
export function putOffDeck(
  label: string,
  more?: Pick<Step, "until" | "reads" | "mocked">
): Step {
  return {
    label,
    action: { kind: "tap", target: 'button:has-text("Later")', optional: true },
    holdMs: 1500,
    ...more,
  }
}

/** The close of a notice on the plane over the screen (`@some-ui/shared`'s `Notice`). */
export const NOTICE_CLOSE = '[data-notice-plane] button[aria-label="Dismiss"]'

/**
 * WALK16: Clock's "Saved…" notice, closed by its own × as a person closes
 * it, before the first tap after a save and before every tap on
 * Timesheet's button. It stays up after a save (#4011), fixed over the top
 * of the screen, and takes the tap of what lies beneath it: Now's Timesheet
 * button, Timesheet's "‹ Now" (#4020; run 49745338707). Its first step photographs the
 * covered screen; the close is optional, so a notice already gone is no
 * failure, and evidence.json says whether it was there.
 */
export function closeNotice(over: string): ReadonlyArray<Step> {
  return [
    {
      label: `The Saved notice over ${over}`,
      action: { kind: "dwell", ms: 500 },
      holdMs: 2000,
    },
    {
      label: `The Saved notice, closed for ${over}`,
      action: { kind: "tap", target: NOTICE_CLOSE, optional: true },
      holdMs: 1000,
    },
  ]
}
