/**
 * Clock's Now (#3938), as the phone draws it, for `../clock-fit.spec.ts`:
 * at 21:07 on a fixed day, nothing under way, with two windows kept since
 * the evening began (eating, then leisure), so the start sheet has a stretch
 * to name (`clock-say`).
 *
 * And Today's Now face (`clock-now`), at the same minute, home sensed:
 * cleaning since 20:40, cleaned three evenings before so it has a usual
 * length, and the night's practice planned ahead of it.
 *
 * And the gap deck over that face (`clock-deck`), its moment come, with a
 * drive dialled yesterday that nothing ended, so a stuck card too.
 *
 * And an overrun with a cost (`clock-costly`): cleaning an hour, its usual
 * half an hour, twenty minutes before the day's first planned practice, so
 * the pill says which practice it pushes back.
 *
 * And practice that fits a stop (`clock-offer`, #3933): a break at work said
 * at noon, three earlier breaks of 45 minutes so Clock expects its end, the
 * car sensed (a stop said is what says it has stopped), ten minutes in.
 */
import type { ComponentProps, JSX } from "react"

import { slotsOf } from "@/lib/clock/cost"
import { modeRecord, planRecord } from "@/lib/clock/day"
import { fold } from "@/lib/clock/fold"
import type { Task } from "@/lib/clock/modes"
import { freeze } from "@/lib/clock/plan-version"
import { CLOCK_POLICY } from "@/lib/clock/policy"
import type { ClockRecord } from "@/lib/clock/record"
import { DAY } from "@/lib/clock/types"
import { NowView } from "@/components/clock/now"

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

/** The dial's evening, then cleaning since 20:40, after three evenings' cleaning of 30, 45 and 60 minutes. */
function cleaning(): ReadonlyArray<ClockRecord> {
  const out = [...kept()]
  const windows = [
    { from: at(19) - 3 * DAY, until: at(19, 30) - 3 * DAY },
    { from: at(19) - 2 * DAY, until: at(19, 45) - 2 * DAY },
    { from: at(19) - DAY, until: at(20) - DAY },
    { from: at(20, 40) },
  ]
  windows.forEach((w, i) => {
    out.push(
      modeRecord("home/clean", w, out, {
        id: `fit-clean-${String(i)}`,
        at: "2026-12-11T20:40:00.000Z",
        now: w.until ?? w.from,
      })
    )
  })
  return out
}

const CLEANING = fold(cleaning())

/** The cleaning evening, and a drive dialled yesterday at 5:30 PM that nothing ended: the deck's stuck card. */
const STUCK = fold([
  ...cleaning(),
  modeRecord("car", { from: at(17, 30) - DAY }, cleaning(), {
    id: "fit-drive",
    at: "2026-12-10T17:30:00.000Z",
    now: at(17, 30) - DAY,
  }),
])
const noop = (): void => undefined

/** Now. */
const Here = (props: ComponentProps<typeof NowView>): JSX.Element => (
  <NowView {...props} />
)

/** Now over the evening's two windows, nothing under way: its spec opens each of Now's sheets (#3938). */
const Say = (): JSX.Element => (
  <Here
    now={NOW}
    known={KNOWN}
    policy={CLOCK_POLICY}
    placeNow="home"
    deckIsDue={false}
    onDeckShown={noop}
    onTimesheet={noop}
    onLearned={noop}
    onPractice={noop}
  />
)

/** Today's Now face. */
const Now = (): JSX.Element => (
  <Here
    now={NOW}
    known={CLEANING}
    policy={CLOCK_POLICY}
    placeNow="home"
    deckIsDue={false}
    onDeckShown={noop}
    onTimesheet={noop}
    onLearned={noop}
    onPractice={noop}
  />
)

/** Getting ready for bed: teeth from 8:50 PM, bathing since 8:56 PM. */
const BEDTIME = fold(
  (
    [
      { task: "home/sleep/prepare/teeth", from: at(20, 50), until: at(20, 56) },
      { task: "home/sleep/prepare/bathe", from: at(20, 56) },
    ] satisfies ReadonlyArray<{ task: Task; from: number; until?: number }>
  ).reduce<Array<ClockRecord>>(
    (out, w, i) => [
      ...out,
      modeRecord(w.task, w, out, {
        id: `fit-bed-${String(i)}`,
        at: "2026-12-11T20:56:00.000Z",
        now: w.from,
      }),
    ],
    []
  )
)

/** A routine on the Now face: its steps on the ring, the one under way against its target, one pointed out (C2205). */
const Routine = (): JSX.Element => (
  <Here
    now={NOW}
    known={BEDTIME}
    policy={{ ...CLOCK_POLICY, reminders: ["home/sleep/prepare/clothes"] }}
    placeNow="home"
    deckIsDue={false}
    onDeckShown={noop}
    onTimesheet={noop}
    onLearned={noop}
    onPractice={noop}
  />
)

/** The gap deck over the face, its moment come: the evening's gap before the cleaning, and the day's before it. */
const Deck = (): JSX.Element => (
  <Here
    now={NOW}
    known={STUCK}
    policy={CLOCK_POLICY}
    placeNow="home"
    deckIsDue
    onDeckShown={noop}
    onTimesheet={noop}
    onLearned={noop}
    onPractice={noop}
  />
)

/** The day's plan, kept at 6 AM, and its first planned practice. */
const PLAN = freeze(1045, fold([]).facts, CLOCK_POLICY, at(6))
const FIRST = slotsOf(PLAN.cells, 1045)[0]?.from ?? at(19)
/** Twenty minutes before it. */
const COSTLY_NOW = FIRST - 20

/** The plan kept, three days' half hour of cleaning, and cleaning for an hour now. */
const COSTLY = fold(
  [
    { from: COSTLY_NOW - 3 * DAY, until: COSTLY_NOW - 3 * DAY + 30 },
    { from: COSTLY_NOW - 2 * DAY, until: COSTLY_NOW - 2 * DAY + 30 },
    { from: COSTLY_NOW - DAY, until: COSTLY_NOW - DAY + 30 },
    { from: COSTLY_NOW - 60 },
  ].reduce<Array<ClockRecord>>(
    (out, w, i) => [
      ...out,
      modeRecord("home/clean", w, out, {
        id: `fit-cost-${String(i)}`,
        at: "2026-12-11T06:00:00.000Z",
        now: w.from,
      }),
    ],
    [
      planRecord(PLAN, CLOCK_POLICY, {
        id: "fit-plan",
        at: "2026-12-11T06:00:00.000Z",
        now: at(6),
      }),
    ]
  )
)

/** An overrun before planned practice: the pill says which practice it pushes back. */
const Costly = (): JSX.Element => (
  <Here
    now={COSTLY_NOW}
    known={COSTLY}
    policy={CLOCK_POLICY}
    placeNow="home"
    deckIsDue={false}
    onDeckShown={noop}
    onTimesheet={noop}
    onLearned={noop}
    onPractice={noop}
  />
)

/** Nothing said, ten minutes into the day's first planned practice: the face shows Clock's guess to confirm (C2206). */
const Guess = (): JSX.Element => (
  <Here
    now={FIRST + 10}
    known={fold([
      planRecord(PLAN, CLOCK_POLICY, {
        id: "fit-plan",
        at: "2026-12-11T06:00:00.000Z",
        now: at(6),
      }),
    ])}
    policy={CLOCK_POLICY}
    placeNow="home"
    deckIsDue={false}
    onDeckShown={noop}
    onTimesheet={noop}
    onLearned={noop}
    onPractice={noop}
  />
)

/** Noon on the Thursday. */
const NOON = at(12)

/** Three earlier breaks, noon to 12:45, the day's plan, and a break since noon. */
const BREAK = fold(
  [
    { from: NOON - 3 * DAY, until: NOON - 3 * DAY + 45 },
    { from: NOON - 2 * DAY, until: NOON - 2 * DAY + 45 },
    { from: NOON - DAY, until: NOON - DAY + 45 },
    { from: NOON },
  ].reduce<Array<ClockRecord>>(
    (out, w, i) => [
      ...out,
      modeRecord("work/break", w, out, {
        id: `fit-break-${String(i)}`,
        at: "2026-12-11T12:00:00.000Z",
        now: w.until ?? w.from,
      }),
    ],
    [
      planRecord(PLAN, CLOCK_POLICY, {
        id: "fit-plan",
        at: "2026-12-11T06:00:00.000Z",
        now: at(6),
      }),
    ]
  )
)

/** A break at work, the car sensed: the practice that fits it, with Open and Not now. */
const Offer = (): JSX.Element => (
  <Here
    now={NOON + 10}
    known={BREAK}
    policy={CLOCK_POLICY}
    placeNow="car"
    deckIsDue={false}
    onDeckShown={noop}
    onTimesheet={noop}
    onLearned={noop}
    onPractice={noop}
  />
)

export const CLOCK_FIXTURES = {
  "clock-say": Say,
  "clock-now": Now,
  "clock-deck": Deck,
  "clock-routine": Routine,
  "clock-costly": Costly,
  "clock-guess": Guess,
  "clock-offer": Offer,
}

export type ClockId = keyof typeof CLOCK_FIXTURES
