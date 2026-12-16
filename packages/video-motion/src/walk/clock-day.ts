/**
 * Clock through one whole made-up working day on the APK (C2428; the walk
 * family, WALK1, #3282), for the promo (`apps/www/tests/walk/
 * clock-day-walkthrough.json`): wake and get ready, the drive to work, the
 * morning's work, lunch parked in the car, back to work, the drive home, an
 * evening's leisure and study, getting ready for bed, and sleep.
 *
 * Time is the device's clock, set to each stretch's time on the sample's
 * day while the app is in the background (`resume` with `at`), as a phone
 * put away and picked up again: each move is marked in `evidence.json` and
 * said as a jump in the captions, and the time each arrival names is the
 * time the device shows, however long the steps before it took. Clock's
 * gap deck, when it comes, is photographed and put off with Later (#4008).
 *
 * Two things are made up, and every step that rests on them says so
 * (`Step.mocked`, `mockedAt`): the car's Bluetooth, played by a stand-in for
 * the phone's car link (`./car`, C2427), on every step in one of the car's
 * stretches and on the arrival that first reads one ended; and the home
 * network, the stand-in home answering at home and not while away
 * (`network`, C2428), on every step from leaving to coming home.
 *
 * Each stretch is said through Now's own controls: the place tile, then
 * the activity tile, then a start under Save start time. Lunch is left
 * unsaid on purpose: in the car only the car can be said (frame "Parked:
 * only the car can be said"), so it is filled in afterwards from
 * Timesheet's Fill in, as a kind (Rest), which is all Fill in offers. What
 * the app does at each step, rough edges included (#4006–#4012), is what
 * the pictures show; nothing here steers around it.
 *
 * Its selectors are Clock's own words (`apps/www/src/lib/clock/words.ts`,
 * `./clock-screens`) and the modes' names as the seed has them
 * (`mode-seed.ts`). Read as source, not imported: this package doesn't
 * depend on the app.
 */

import { timeOfDay } from "@some-ui/core-utils"
import { z } from "zod"

import { CAR_MOCKED_KEY } from "./car"
import {
  closeNotice,
  GUESS,
  putOffDeck,
  RECORDED,
  SAVE_START,
  TIMESHEET,
  TIMESHEET_BUTTON,
} from "./clock-screens"
import type { Step, Walk } from "./run"
import { apkStage } from "./stage-apk"

const SampleSchema = z.object({
  schema: z.literal("some-ui.walk-sample/clock-day/1"),
  start: z.string(),
  car: z.array(z.object({ from: z.string(), until: z.string() })),
  storage: z.record(z.string(), z.string()),
})
type Sample = z.infer<typeof SampleSchema>

/** Clock's kept records, and the car stand-in's log. */
const READS = ["some-ui:clock-records", CAR_MOCKED_KEY]

/** What a step rests on that is made up, as `evidence.json` says it. */
export const MOCKED = {
  car: "car (Bluetooth stand-in)",
  home: "home network (stand-in home)",
} as const

/** The guess's tiles: the place, then each layer after it. */
const PLACE_TILE = `${GUESS} button[aria-label^="Place: "]`
const SECOND_TILE = `${PLACE_TILE} + button`
const THIRD_TILE = `${SECOND_TILE} + button`
/** A choice in the open layer sheet. */
const pick = (name: string): string =>
  `[role="dialog"] button:has-text("${name}")`
/** The quick starts under Save start time. */
const NOW = `${SAVE_START} button >> nth=0`
const FIVE_AGO = `${SAVE_START} button >> nth=1`

/** An instant's time of day, "HH:MM", as labels write it. */
const hhmmOf = (iso: string): string => iso.slice(11, 16)

/** "HH:MM", `minutes` before an instant's. */
const before = (iso: string, minutes: number): string =>
  hhmmOf(new Date(Date.parse(iso) - minutes * 60_000).toISOString())

/** "HH:MM", `later` minutes on, as Clock's face writes it, by its own `timeOfDay`: "7:50 AM". */
export function faceTime(hhmm: string, later = 0): string {
  const [h = 0, m = 0] = hhmm.split(":").map(Number)
  return timeOfDay(h * 60 + m + later)
}

/**
 * Now's own time, "Now · 7:50 AM" (Clock's `nowAt`), whole: a bare "1:10 PM"
 * is found inside "11:10 PM" too.
 */
const nowAt = (time: string): string => `time:has-text("Now · ${time}")`

/** How long an arrival waits for Clock's face to show its time: a minute's tick, and room past it. */
const CATCH_UP_MS = 75_000

/** A time of the sample's day, "HH:MM", as an instant. */
const instantOf = (sample: Sample, hhmm: string): string =>
  `${sample.start.slice(0, 10)}T${hhmm}:00.000Z`

/**
 * What a step at `at` rests on that is made up: the car while `at` is in
 * one of its stretches, or when `endedRead` (the arrival that first reads
 * a stretch ended since the last), and the home network while `away`.
 */
function mockedAt(
  car: Sample["car"],
  at: string,
  endedRead: boolean,
  away: boolean
): ReadonlyArray<string> | undefined {
  const t = Date.parse(at)
  const inCar = car.some(
    (s) => Date.parse(s.from) <= t && t < Date.parse(s.until)
  )
  const said = [
    ...(inCar || endedRead ? [MOCKED.car] : []),
    ...(away ? [MOCKED.home] : []),
  ]
  return said.length === 0 ? undefined : said
}

/** Builds the day's steps in order, knowing the time and what is mocked at each. */
function dayOf(sample: Sample): ReadonlyArray<Step> {
  /** The car's stretches, by order: in, lunch, home (the sample's). */
  const stretch = (i: number): { from: string; until: string } => {
    const s = sample.car[i]
    if (s === undefined)
      throw new Error(`the sample has no car stretch ${String(i)}`)
    return { from: hhmmOf(s.from), until: hhmmOf(s.until) }
  }
  const steps: Array<Step> = []
  let at = sample.start
  let away = false
  let endedRead = false
  const add = (...more: ReadonlyArray<Step>): void => {
    const said = mockedAt(sample.car, at, endedRead, away)
    for (const step of more)
      steps.push(said === undefined ? step : { ...step, mocked: said })
  }
  /** The phone put away and picked up at `hhmm`; the deck put off if it came. */
  const arrive = (hhmm: string, what: string): void => {
    const before = Date.parse(at)
    at = instantOf(sample, hhmm)
    const now = Date.parse(at)
    endedRead = sample.car.some(
      (s) => Date.parse(s.until) > before && Date.parse(s.until) <= now
    )
    add(
      {
        label: `${hhmm}, ${what}: picked up again`,
        action: { kind: "resume", at },
        holdMs: 2500,
        reads: READS,
      },
      {
        // WALK14: Clock's face moves on its own minute tick, not when the
        // app comes back (#4017), so the screen it came back to (kept
        // above) can still say the old time. Nothing reads the guess until
        // the face says the time it is: past one tick, and its settle.
        label: `${hhmm}, ${what}: the face catches up`,
        action: { kind: "dwell", ms: 500 },
        // That minute or the next: a tick aimed before the app went away can
        // land a minute on, past the arrival's.
        until: `${nowAt(faceTime(hhmm))}, ${nowAt(faceTime(hhmm, 1))}`,
        waitMs: CATCH_UP_MS,
        holdMs: 2000,
      },
      putOffDeck(`${hhmm}, ${what}: the gap deck, put off if it came`, {
        until: GUESS,
      })
    )
    endedRead = false
  }
  /** Changes one tile of the guess to `name`, as "Tap only the piece that's wrong" asks. */
  const change = (label: string, tile: string, name: string): void => {
    add(
      {
        label: `${label}: change this piece`,
        action: { kind: "tap", target: tile },
        until: pick(name),
        holdMs: 1500,
      },
      {
        label: `${label}: ${name}`,
        action: { kind: "tap", target: pick(name) },
        until: GUESS,
        holdMs: 1500,
      }
    )
  }
  /** Saves the start under Save start time. */
  const save = (label: string, quick: string): void => {
    add({
      label: `${label}: saved`,
      action: { kind: "tap", target: quick },
      until: RECORDED,
      holdMs: 2500,
      reads: READS,
    })
  }
  const timesheet = (label: string): void => {
    add(...closeNotice(`Timesheet at ${hhmmOf(at)}`))
    add({
      label,
      action: { kind: "tap", target: TIMESHEET_BUTTON },
      until: TIMESHEET,
      holdMs: 3000,
      reads: READS,
    })
  }

  // 06:30: awake. Last night's sleep is open; Clock guesses the morning.
  add({
    label: "06:30, Clock's guess on waking",
    action: { kind: "open" },
    until: SAVE_START,
    holdMs: 3000,
    reads: READS,
  })
  change("Getting up", SECOND_TILE, "Getting up")
  save("Getting up", NOW)
  // Leaving home: the stand-in home stops answering.
  away = true
  add({
    label: "Leaving home",
    action: { kind: "network", at: "away" },
    holdMs: 800,
  })
  // In the car on the way to work, from 07:45.
  arrive("07:50", "in the car")
  save(`The drive, from ${stretch(0).from}`, FIVE_AGO)
  // At work; the car ended at 08:15.
  arrive("08:20", "at work")
  change("At work", PLACE_TILE, "Work")
  change("At work", SECOND_TILE, "Working")
  save(`Working, from ${stretch(0).until}`, FIVE_AGO)
  // Lunch, parked in the car from 12:00. Left unsaid on purpose.
  arrive("12:20", "parked for lunch")
  add(
    {
      label: "Parked: only the car can be said",
      action: { kind: "tap", target: PLACE_TILE },
      until: pick("In the car"),
      holdMs: 3500,
    },
    {
      label: "Parked: left as it is",
      action: { kind: "tap", target: pick("In the car") },
      until: GUESS,
      holdMs: 2500,
      reads: READS,
    }
  )
  // Back at work; the car ended at 12:50.
  arrive("12:55", "back at work")
  change("Back at work", PLACE_TILE, "Work")
  change("Back at work", SECOND_TILE, "Working")
  save("Working again", NOW)
  // Lunch, filled in from Timesheet: the last gap (held by
  // clock-walk-sample.test.ts against Clock's own fill lines).
  timesheet(`Timesheet at ${hhmmOf(at)}`)
  add(
    {
      label: "Fill in the gaps",
      action: { kind: "tap", target: 'button:has-text("Fill in ›")' },
      until: "text=What happened in the gaps?",
      holdMs: 3000,
    },
    {
      label: "Lunch: tick the last gap",
      action: {
        kind: "tap",
        target: '[role="dialog"] li >> nth=-1 >> input[type="checkbox"]',
      },
      holdMs: 1500,
    },
    {
      label: "Lunch: Rest, the nearest kind",
      action: {
        kind: "select",
        target: '[role="dialog"] li >> nth=-1 >> select[id$="-what"]',
        label: "Rest",
      },
      holdMs: 2000,
    },
    {
      label: "Lunch: saved",
      action: { kind: "tap", target: 'button:has-text("Save ticked lines")' },
      until: TIMESHEET,
      holdMs: 3000,
      reads: READS,
    }
  )
  // Fill in's "Saved 1 line" lies over Timesheet's "‹ Now" (WALK16).
  add(...closeNotice("Now"))
  add({
    label: "Back to Now",
    action: { kind: "tap", target: 'button:has-text("Now") >> nth=0' },
    until: RECORDED,
    holdMs: 1500,
  })
  // In the car on the way home, from 17:00.
  arrive("17:05", "in the car")
  save(`The drive home, from ${stretch(2).from}`, FIVE_AGO)
  // Home: the stand-in home answers again; this step is still the
  // made-up network.
  add({
    label: "Home again",
    action: { kind: "network", at: "home" },
    holdMs: 800,
  })
  away = false
  // Home; the car ended at 17:30.
  arrive("17:40", "home")
  change("Home", PLACE_TILE, "Home")
  change("Home", SECOND_TILE, "Leisure")
  save(`Leisure, from ${before(at, 5)}`, FIVE_AGO)
  // An evening's study.
  arrive("19:45", "study")
  change("Study", SECOND_TILE, "Studying")
  save("Studying", NOW)
  // Getting ready for bed.
  arrive("22:25", "bedtime")
  change("Bedtime", SECOND_TILE, "Sleep")
  change("Bedtime", THIRD_TILE, "Getting ready for bed")
  save("Getting ready for bed", NOW)
  // Asleep.
  arrive("23:10", "lights out")
  change("Asleep", SECOND_TILE, "Sleep")
  change("Asleep", THIRD_TILE, "Asleep")
  save("Asleep", NOW)
  timesheet("The day in Timesheet")
  return steps
}

function walk(sample: Sample): Walk {
  return {
    app: "clock-day",
    stage: apkStage("/clock"),
    storage: sample.storage,
    car: sample.car,
    steps: dayOf(sample),
  }
}

export const clockDay = { sample: SampleSchema, walk }
