/**
 * Clock's walk on the APK (#3937; the walk family, WALK1, #3282): the
 * redesigned Now on a made-up Monday morning, at the snips' frozen minute.
 * Clock guesses what is going on and keeps what was last said apart; one
 * piece of the guess is changed and its start saved; Now then offers the
 * practice that fits what is left of breakfast, and Today keeps what was
 * said apart from Clock's guesses.
 *
 * Its sample is the page storage it seeds (`Walk.storage`), a morning
 * `apps/www/tests/walk/clock-morning.ts` makes and explains.
 *
 * Its selectors are Clock's own words (`apps/www/src/lib/clock/words.ts`,
 * `offer-words.ts`) and the modes' names as the seed has them
 * (`mode-seed.ts`, #3965): the sections Now labels and the tiles' names.
 * Read as source, not imported: this package doesn't depend on the app.
 */

import { z } from "zod"

import type { Walk } from "./run"
import { apkStage } from "./stage-apk"

const SampleSchema = z.object({
  schema: z.literal("some-ui.walk-sample/clock/1"),
  storage: z.record(z.string(), z.string()),
})

const SAVE_START = 'section[aria-label="Save start time"]'

function walk(sample: z.infer<typeof SampleSchema>): Walk {
  return {
    app: "clock",
    stage: apkStage("/clock"),
    storage: sample.storage,
    steps: [
      {
        label: "Clock's guess",
        action: { kind: "open" },
        until: SAVE_START,
        holdMs: 3000,
      },
      {
        label: "Change only this piece",
        action: { kind: "tap", target: 'button:has-text("Getting up")' },
        until: 'button:has-text("Eating")',
        holdMs: 1800,
      },
      {
        label: "Eating, you changed",
        action: { kind: "tap", target: 'button:has-text("Eating")' },
        until: 'button:has-text("You changed")',
        holdMs: 2500,
      },
      {
        label: "Breakfast saved",
        action: { kind: "tap", target: `${SAVE_START} button >> nth=0` },
        until: 'section[aria-label="Recorded"]',
        holdMs: 2500,
      },
      {
        label: "Practice that fits now",
        action: {
          kind: "scroll",
          target: 'section[aria-label="Practice that fits now"]',
        },
        until: 'button:has-text("Not now")',
        holdMs: 3000,
      },
      {
        label: "Today, said and guessed",
        action: { kind: "tap", target: 'button:has-text("Timesheet")' },
        until: "text=Unconfirmed time",
        holdMs: 3000,
      },
    ],
  }
}

export const clock = { sample: SampleSchema, walk }
