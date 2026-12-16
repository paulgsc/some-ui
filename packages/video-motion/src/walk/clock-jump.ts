/**
 * Clock's time-jump probe on the APK (C2425, C2426; the walk family, WALK1,
 * #3282): a test, not a film. It asks whether Clock, left open, follows a
 * forward jump of the device's clock: what Now and Timesheet show once the
 * jump is past My projects' expected end, whether Now moved by itself or
 * only on coming back, whether Clock's guess stayed out of what is kept, and
 * what happens when the owner tries to say "I was still doing that until
 * now".
 *
 * Its sample is the page storage it seeds (`Walk.storage`), the morning
 * `apps/www/tests/walk/clock-morning.ts` makes for it
 * (`clock-projects.json`): Clock's walk's morning, with My projects said
 * 10:00 to 11:00 on every habit day, so its usual length is an hour.
 *
 * Every step reads Clock's kept records (`some-ui:clock-records`) into the
 * walk's `evidence.json`, beside each step's device and page clocks, so the
 * record before and after the jump, and after each repair, can be compared.
 * Clock's gap deck may come up over Now once the jump passes its moment: a
 * step puts it off with Later if it did (an optional tap), so the
 * repair can still be tried. Nothing is asserted beyond each step's screen: a repair the app refuses,
 * or one that makes a second entry, is the finding, never a failure to hide.
 *
 * Its selectors are Clock's own words (`apps/www/src/lib/clock/words.ts`)
 * and the modes' names as the seed has them (`mode-seed.ts`). Read as
 * source, not imported: this package doesn't depend on the app.
 */

import { clock } from "./clock"
import type { Walk } from "./run"
import { apkStage } from "./stage-apk"

/** Clock's kept records (`CLOCK_RECORDS_KEY`, `apps/www/src/lib/clock/records.ts`). */
const RECORDS = ["some-ui:clock-records"] as const

const SAVE_START = 'section[aria-label="Save start time"]'
const GUESS = 'section[aria-label="What are you doing?"]'
const LAST_REPORTED = 'section[aria-label="Last reported"]'
/** Timesheet's day, which only Timesheet shows. */
const TIMESHEET = 'section[aria-label="The day, hour by hour"]'

/**
 * How far the clock jumps: from about 9:31, two hours, well past My
 * projects' expected end (an hour after it started, at its usual length).
 */
const JUMP_MINUTES = 120

/** Long enough for Clock's minute tick to come round once after the jump. */
const A_MINUTE_ON_MS = 65_000

function walk(sample: Parameters<typeof clock.walk>[0]): Walk {
  return {
    app: "clock-jump",
    stage: apkStage("/clock"),
    storage: sample.storage,
    steps: [
      {
        label: "Clock's guess at 9:30",
        action: { kind: "open" },
        until: SAVE_START,
        holdMs: 2000,
        reads: RECORDS,
      },
      {
        label: "Change the routine",
        action: { kind: "tap", target: 'button:has-text("Getting up")' },
        until: 'button:has-text("My projects")',
        holdMs: 1500,
      },
      {
        label: "My projects, you changed",
        action: { kind: "tap", target: 'button:has-text("My projects")' },
        until: 'button:has-text("You changed")',
        holdMs: 1500,
      },
      {
        label: "My projects started now",
        action: { kind: "tap", target: `${SAVE_START} button >> nth=0` },
        until: 'section[aria-label="Recorded"]',
        holdMs: 2500,
        reads: RECORDS,
      },
      {
        label: "The clock jumps two hours",
        action: { kind: "jump", minutes: JUMP_MINUTES },
        holdMs: 2500,
        reads: RECORDS,
      },
      {
        label: "A minute on, untouched",
        action: { kind: "dwell", ms: A_MINUTE_ON_MS },
        holdMs: 2500,
        reads: RECORDS,
      },
      {
        label: "Back from the background",
        action: { kind: "resume" },
        holdMs: 2500,
        reads: RECORDS,
      },
      {
        // Clock's gap deck comes at its own moment (two minutes after Clock
        // first opened), which the jump has passed: if it came, it is in the
        // pictures above, and Later puts it away so the walk can go on. Its
        // coming is a finding; evidence.json says whether it did.
        label: "The gap deck, put off if it came",
        action: {
          kind: "tap",
          target: 'button:has-text("Later")',
          optional: true,
        },
        holdMs: 2000,
        reads: RECORDS,
      },
      {
        label: "Timesheet after the jump",
        action: { kind: "tap", target: 'button:has-text("Timesheet")' },
        until: TIMESHEET,
        holdMs: 3000,
        reads: RECORDS,
      },
      {
        label: "Back to Now",
        action: { kind: "tap", target: 'button:has-text("Now") >> nth=0' },
        until: LAST_REPORTED,
        holdMs: 2500,
      },
      {
        label: "Edit what was last reported",
        action: { kind: "tap", target: `${LAST_REPORTED} button` },
        until: "text=Change start",
        holdMs: 3000,
      },
      {
        label: "Leave it as it was",
        action: { kind: "tap", target: 'button:has-text("Cancel")' },
        until: LAST_REPORTED,
        holdMs: 1500,
        reads: RECORDS,
      },
      {
        label: "Change Clock's guess",
        // The tile after the place: what Clock guesses is being done there.
        action: {
          kind: "tap",
          target: `${GUESS} button[aria-label^="Place: "] + button`,
        },
        until: 'button:has-text("My projects")',
        holdMs: 1500,
      },
      {
        label: "Still My projects",
        action: { kind: "tap", target: 'button:has-text("My projects")' },
        until: 'button:has-text("You changed")',
        holdMs: 2000,
      },
      {
        label: "Say when, before saving",
        action: { kind: "tap", target: 'button:has-text("Other time…")' },
        until: "text=When did it start?",
        holdMs: 3000,
        reads: RECORDS,
      },
      {
        label: "Save it from now",
        action: { kind: "tap", target: 'button:has-text("Save start")' },
        holdMs: 3000,
        reads: RECORDS,
      },
      {
        label: "Timesheet after the repair",
        action: { kind: "tap", target: 'button:has-text("Timesheet")' },
        until: TIMESHEET,
        holdMs: 3000,
        reads: RECORDS,
      },
    ],
  }
}

/** Clock's sample schema: the page storage the walk seeds. */
export const clockJump = { sample: clock.sample, walk }
