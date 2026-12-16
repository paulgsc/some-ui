/**
 * Clock through one whole made-up working day on the APK (C2428; the walk
 * family, WALK1, #3282), for the promo (`apps/www/tests/walk/
 * clock-day-walkthrough.json`): wake and get ready, the drive to work, the
 * morning's work, lunch parked in the car, back to work, the drive home, an
 * evening's leisure and study, getting ready for bed, and sleep.
 *
 * Time is the device's clock, moved forward between stretches while the
 * app is in the background (`resume` with `afterMinutes`, each move marked
 * in `evidence.json` and said as a jump in the captions), as a phone put
 * away and picked up again is. Clock's gap deck, when it comes, is photographed and put off
 * with Later (#4008).
 *
 * Two things are made up, and every step that rests on them says so
 * (`Step.mocked`): the car's Bluetooth, played by a stand-in for the
 * phone's car link (`./car`, C2427), and the home network, the stand-in
 * home answering at home and not while away (`network`, C2428).
 *
 * Each stretch is said through Now's own controls: the place tile, then
 * the activity tile, then a start under Save start time. Lunch is left
 * unsaid on purpose: in the car only the car can be said (frame "Parked:
 * only the car can be said"), so it is filled in afterwards from
 * Timesheet's Fill in, as a kind (Rest), which is all Fill in offers. What
 * the app does at each step, rough edges included (#4006–#4012), is what
 * the pictures show; nothing here steers around it.
 *
 * Its selectors are Clock's own words (`apps/www/src/lib/clock/words.ts`)
 * and the modes' names as the seed has them (`mode-seed.ts`). Read as
 * source, not imported: this package doesn't depend on the app.
 */

import { z } from "zod"

import { CAR_MOCKED_KEY } from "./car"
import type { Step, Walk } from "./run"
import { apkStage } from "./stage-apk"

const SampleSchema = z.object({
  schema: z.literal("some-ui.walk-sample/clock-day/1"),
  start: z.string(),
  car: z.array(z.object({ from: z.string(), until: z.string() })),
  storage: z.record(z.string(), z.string()),
})

/** Clock's kept records, and the car stand-in's log. */
const READS = ["some-ui:clock-records", CAR_MOCKED_KEY]

const CAR = ["car (Bluetooth stand-in)"]
const AWAY = ["home network (stand-in home not answering)"]
const CAR_AWAY = [...CAR, ...AWAY]

const SAVE_START = 'section[aria-label="Save start time"]'
const GUESS = 'section[aria-label="What are you doing?"]'
/** The guess's tiles: the place, then each layer after it. */
const PLACE_TILE = `${GUESS} button[aria-label^="Place: "]`
const SECOND_TILE = `${PLACE_TILE} + button`
const THIRD_TILE = `${SECOND_TILE} + button`
/** A choice in the open layer sheet. */
const pick = (name: string): string =>
  `[role="dialog"] button:has-text("${name}")`
const TIMESHEET = 'section[aria-label="The day, hour by hour"]'
/** The quick starts under Save start time. */
const NOW = `${SAVE_START} button >> nth=0`
const FIVE_AGO = `${SAVE_START} button >> nth=1`

/**
 * The phone put away for `minutes` and picked up again: the app goes to the
 * background, the clock moves on while it is there (a jump, marked as one),
 * and it comes back; then the gap deck is put off, if it came.
 */
function arrive(
  label: string,
  minutes: number,
  mocked?: ReadonlyArray<string>
): ReadonlyArray<Step> {
  const said = mocked === undefined ? {} : { mocked }
  return [
    {
      label: `${label}: picked up again`,
      action: { kind: "resume", afterMinutes: minutes },
      holdMs: 2500,
      reads: READS,
      ...said,
    },
    {
      label: `${label}: the gap deck, put off if it came`,
      action: {
        kind: "tap",
        target: 'button:has-text("Later")',
        optional: true,
      },
      until: GUESS,
      holdMs: 1500,
      ...said,
    },
  ]
}

/** Changes one tile of the guess to `name`, as "Tap only the piece that's wrong" asks. */
function change(
  label: string,
  tile: string,
  name: string,
  mocked?: ReadonlyArray<string>
): ReadonlyArray<Step> {
  const said = mocked === undefined ? {} : { mocked }
  return [
    {
      label: `${label}: change this piece`,
      action: { kind: "tap", target: tile },
      until: pick(name),
      holdMs: 1500,
      ...said,
    },
    {
      label: `${label}: ${name}`,
      action: { kind: "tap", target: pick(name) },
      until: GUESS,
      holdMs: 1500,
      ...said,
    },
  ]
}

/** Saves the start under Save start time. */
function save(
  label: string,
  quick: string,
  mocked?: ReadonlyArray<string>
): Step {
  return {
    label: `${label}: saved`,
    action: { kind: "tap", target: quick },
    until: 'section[aria-label="Recorded"]',
    holdMs: 2500,
    reads: READS,
    ...(mocked === undefined ? {} : { mocked }),
  }
}

function walk(sample: z.infer<typeof SampleSchema>): Walk {
  return {
    app: "clock-day",
    stage: apkStage("/clock"),
    storage: sample.storage,
    car: sample.car,
    steps: [
      // 06:30: awake. Last night's sleep is open; Clock guesses the morning.
      {
        label: "06:30, Clock's guess on waking",
        action: { kind: "open" },
        until: SAVE_START,
        holdMs: 3000,
        reads: READS,
      },
      ...change("Getting up", SECOND_TILE, "Getting up"),
      save("Getting up", NOW),
      // 07:50: in the car on the way to work. Leaving home: the stand-in
      // home stops answering, and the car's stand-in is in the car from 07:45.
      {
        label: "Leaving home",
        action: { kind: "network", at: "away" },
        holdMs: 800,
        mocked: AWAY,
      },
      ...arrive("07:50, in the car", 80, CAR_AWAY),
      save("The drive, from 07:45", FIVE_AGO, CAR_AWAY),
      // 08:20: at work; the car ended at 08:15.
      ...arrive("08:20, at work", 30, AWAY),
      ...change("At work", PLACE_TILE, "Work", AWAY),
      ...change("At work", SECOND_TILE, "Working", AWAY),
      save("Working, from 08:15", FIVE_AGO, AWAY),
      // 12:20: lunch, parked in the car from 12:00. Left unsaid on purpose.
      ...arrive("12:20, parked for lunch", 240, CAR_AWAY),
      {
        label: "Parked: only the car can be said",
        action: { kind: "tap", target: PLACE_TILE },
        until: pick("In the car"),
        holdMs: 3500,
        mocked: CAR_AWAY,
      },
      {
        label: "Parked: left as it is",
        action: { kind: "tap", target: pick("In the car") },
        until: GUESS,
        holdMs: 2500,
        reads: READS,
        mocked: CAR_AWAY,
      },
      // 12:55: back at work, the car ended at 12:50.
      ...arrive("12:55, back at work", 35, AWAY),
      ...change("Back at work", PLACE_TILE, "Work", AWAY),
      ...change("Back at work", SECOND_TILE, "Working", AWAY),
      save("Working again", NOW, AWAY),
      // Lunch, filled in from Timesheet.
      {
        label: "Timesheet at 12:55",
        action: { kind: "tap", target: 'button:has-text("Timesheet")' },
        until: TIMESHEET,
        holdMs: 3000,
        reads: READS,
        mocked: AWAY,
      },
      {
        label: "Fill in the gaps",
        action: { kind: "tap", target: 'button:has-text("Fill in ›")' },
        until: "text=What happened in the gaps?",
        holdMs: 3000,
        mocked: AWAY,
      },
      {
        label: "Lunch: tick the last gap",
        action: {
          kind: "tap",
          target: '[role="dialog"] li >> nth=-1 >> input[type="checkbox"]',
        },
        holdMs: 1500,
        mocked: AWAY,
      },
      {
        label: "Lunch: Rest, the nearest kind",
        action: {
          kind: "select",
          target: '[role="dialog"] li >> nth=-1 >> select[id$="-what"]',
          label: "Rest",
        },
        holdMs: 2000,
        mocked: AWAY,
      },
      {
        label: "Lunch: saved",
        action: { kind: "tap", target: 'button:has-text("Save ticked lines")' },
        until: TIMESHEET,
        holdMs: 3000,
        reads: READS,
        mocked: AWAY,
      },
      {
        label: "Back to Now",
        action: { kind: "tap", target: 'button:has-text("Now") >> nth=0' },
        until: 'section[aria-label="Recorded"]',
        holdMs: 1500,
        mocked: AWAY,
      },
      // 17:05: in the car on the way home, from 17:00.
      ...arrive("17:05, in the car", 250, CAR_AWAY),
      save("The drive home, from 17:00", FIVE_AGO, CAR_AWAY),
      // 17:40: home; the car ended at 17:30, and home answers again.
      {
        label: "Home again",
        action: { kind: "network", at: "home" },
        holdMs: 800,
      },
      ...arrive("17:40, home", 35),
      ...change("Home", PLACE_TILE, "Home"),
      ...change("Home", SECOND_TILE, "Leisure"),
      save("Leisure, from 17:35", FIVE_AGO),
      // 19:40: an evening's study.
      ...arrive("19:40, study", 125),
      ...change("Study", SECOND_TILE, "Studying"),
      save("Studying", NOW),
      // 22:20: getting ready for bed.
      ...arrive("22:20, bedtime", 160),
      ...change("Bedtime", SECOND_TILE, "Sleep"),
      ...change("Bedtime", THIRD_TILE, "Getting ready for bed"),
      save("Getting ready for bed", NOW),
      // 23:05: asleep.
      ...arrive("23:05, lights out", 45),
      ...change("Asleep", SECOND_TILE, "Sleep"),
      ...change("Asleep", THIRD_TILE, "Asleep"),
      save("Asleep", NOW),
      {
        label: "The day in Timesheet",
        action: { kind: "tap", target: 'button:has-text("Timesheet")' },
        until: TIMESHEET,
        holdMs: 4000,
        reads: READS,
      },
    ],
  }
}

export const clockDay = { sample: SampleSchema, walk }
