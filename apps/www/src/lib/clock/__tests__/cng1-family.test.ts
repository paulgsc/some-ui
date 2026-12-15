/**
 * CNG1 (#3953): Now never proposes, guesses for now, or guesses next a
 * planned practice already done today, and no guess runs across an hour
 * skipped.
 *
 * Family, by the dimensions that generate it:
 * - how Now reaches the plan: nothing said (its guess), past a report gone
 *   quiet (its proposal through what comes next, or through what usually
 *   follows that report), or with something under way (Clock's guess next);
 * - how the practice was done: a session an app recorded, or practice said;
 * - when: before the planned hour, or inside it before now;
 * - a skipped hour at either end of a run.
 * The not-done control in each path shows the test can fail.
 */
import { describe, expect, it } from "vitest"

import type { DayView } from "@/lib/clock/day"
import { practiceOf, SEED_TREE } from "@/lib/clock/modes"
import type { NowRead } from "@/lib/clock/now-say"
import { nowOf } from "@/lib/clock/now-say"
import type { World } from "@/lib/clock/observed"
import { plan } from "@/lib/clock/plan"
import type {
  CheckIn,
  DayPlan,
  Happened,
  Minute,
  Recorded,
} from "@/lib/clock/types"
import { DAY, dayOf, STEP } from "@/lib/clock/types"

import { at, said, world } from "./world"

/** A Wednesday: its plan holds TOPIK 19:00–20:00 and Interview 20:00–21:00. */
const WED = 2 + 7 * 4

function read(
  t: Minute,
  happened: Partial<Happened> = {},
  shown?: DayPlan
): NowRead {
  const w: World = world(t, happened)
  const day = dayOf(t)
  const view: DayView = {
    day,
    when: "today",
    kept: null,
    shown: shown ?? plan(day, w.facts, w.policy),
    world: w,
  }
  return nowOf(view, null)
}

/** A task dialled, as the fold keeps it (`fold.ts`, `dialled`): a practice names itself. */
const dial = (
  mode: NonNullable<CheckIn["mode"]>,
  from: Minute,
  until?: Minute
): CheckIn => {
  const practice = practiceOf(mode)
  return said({
    from,
    kind: SEED_TREE.kindOf(mode),
    via: "dial",
    mode,
    ...(practice === null ? {} : { practice }),
    ...(until === undefined ? {} : { until }),
  })
}

/** Three earlier breaks of 45 minutes, so a break said today goes quiet at 45. */
const BREAKS: ReadonlyArray<CheckIn> = [1, 2, 3].map((back) =>
  dial("work/break", at(WED - back, 12), at(WED - back, 12, 45))
)

/** The ways Now reaches the plan, each at a minute inside TOPIK's hour or before it. */
const PATHS: ReadonlyArray<{
  name: string
  now: Minute
  happened: Partial<Happened>
}> = [
  { name: "nothing said", now: at(WED, 19, 20), happened: {} },
  {
    name: "past a report gone quiet",
    now: at(WED, 19, 20),
    happened: { checkIns: [...BREAKS, dial("work/break", at(WED, 18))] },
  },
  {
    // A break said inside TOPIK's hour, after any practice done in it, and
    // gone quiet: three earlier breaks of 20 minutes, so 19:12 is quiet by
    // 19:32. (Said at 18:00, a session recorded at 19:00 would replace it,
    // and the case would be "nothing said".)
    name: "past a report gone quiet, inside the hour",
    now: at(WED, 19, 40),
    happened: {
      checkIns: [
        ...[1, 2, 3].map((back) =>
          dial("work/break", at(WED - back, 12), at(WED - back, 12, 20))
        ),
        dial("work/break", at(WED, 19, 12)),
      ],
    },
  },
  {
    // Eating, whose ring leads on to study: what usually follows it.
    name: "after a meal gone quiet",
    now: at(WED, 18, 50),
    happened: {
      checkIns: [
        ...[1, 2, 3].map((back) =>
          dial("home/eat", at(WED - back, 18), at(WED - back, 18, 30))
        ),
        dial("home/eat", at(WED, 18)),
      ],
    },
  },
  {
    // The same, with the meal begun inside TOPIK's hour and gone quiet. Its
    // control puts TOPIK forward from the plan (what comes next), not from
    // what follows the meal; only its done cases reach the after basis too.
    name: "after a meal gone quiet, inside the hour",
    now: at(WED, 19, 50),
    happened: {
      checkIns: [
        ...[1, 2, 3].map((back) =>
          dial("home/eat", at(WED - back, 18), at(WED - back, 18, 30))
        ),
        dial("home/eat", at(WED, 19, 12)),
      ],
    },
  },
  {
    // Interview said and gone quiet: its ring wraps on to TOPIK, so what
    // follows it is TOPIK unless TOPIK is done. Three earlier interviews of
    // 20 minutes; today's said at 18:00, quiet by 18:20.
    name: "after a practice gone quiet",
    now: at(WED, 18, 40),
    happened: {
      checkIns: [
        ...[1, 2, 3].map((back) =>
          dial(
            "home/study/interview",
            at(WED - back, 18),
            at(WED - back, 18, 20)
          )
        ),
        dial("home/study/interview", at(WED, 18)),
      ],
    },
  },
  {
    // The same inside TOPIK's hour: said at 19:12, after any practice in
    // the hour, quiet by 19:32. Its control puts TOPIK forward from the plan
    // (what comes next), not from what follows the interview; only its done
    // cases reach the after basis too.
    name: "after a practice gone quiet, inside the hour",
    now: at(WED, 19, 40),
    happened: {
      checkIns: [
        ...[1, 2, 3].map((back) =>
          dial(
            "home/study/interview",
            at(WED - back, 18),
            at(WED - back, 18, 20)
          )
        ),
        dial("home/study/interview", at(WED, 19, 12)),
      ],
    },
  },
  {
    name: "something under way, inside the hour",
    now: at(WED, 19, 20),
    happened: { checkIns: [dial("home/leisure", at(WED, 19, 12))] },
  },
  {
    name: "something under way",
    now: at(WED, 18, 40),
    happened: { checkIns: [dial("home/leisure", at(WED, 18, 30))] },
  },
]

/** The ways TOPIK was done today. */
const DONE: ReadonlyArray<{
  name: string
  happened: (now: Minute) => Partial<Happened>
}> = [
  {
    name: "a session an app recorded, before the hour",
    happened: () => ({
      recorded: [
        {
          practice: "topik",
          from: at(WED, 7),
          minutes: 20,
          reached: "finished",
        } satisfies Recorded,
      ],
    }),
  },
  {
    name: "practice said, before the hour",
    happened: () => ({
      checkIns: [
        said({
          from: at(WED, 7),
          until: at(WED, 7, 30),
          kind: "practice",
          practice: "topik",
        }),
      ],
    }),
  },
  {
    name: "practice said, inside the hour before now",
    happened: (now) =>
      now < at(WED, 19, 10)
        ? {}
        : {
            checkIns: [
              said({
                from: at(WED, 19),
                until: at(WED, 19, 10),
                kind: "practice",
                practice: "topik",
              }),
            ],
          },
  },
  {
    name: "a session an app recorded, inside the hour before now",
    happened: (now) =>
      now < at(WED, 19, 10)
        ? {}
        : {
            recorded: [
              {
                practice: "topik",
                from: at(WED, 19),
                minutes: 10,
                reached: "finished",
              } satisfies Recorded,
            ],
          },
  },
]

/** Whether Now offers TOPIK anywhere it says what is or comes next. */
function offersTopik(r: NowRead): ReadonlyArray<string> {
  const out: Array<string> = []
  if (r.face.guess?.task === "home/study/topik") out.push("guess")
  if (r.face.next?.task === "home/study/topik") out.push("next")
  if (r.proposal.task === "home/study/topik") out.push("proposal")
  return out
}

const merge = (
  a: Partial<Happened>,
  b: Partial<Happened>
): Partial<Happened> => ({
  ...a,
  ...b,
  checkIns: [...(a.checkIns ?? []), ...(b.checkIns ?? [])],
  recorded: [...(a.recorded ?? []), ...(b.recorded ?? [])],
})

describe("CNG1: Now never puts forward a planned practice done today", () => {
  for (const path of PATHS) {
    it(`control: ${path.name}, not done, TOPIK is put forward`, () => {
      expect(offersTopik(read(path.now, path.happened))).not.toEqual([])
    })
    for (const done of DONE) {
      // Done inside the hour is only before now inside it.
      if (path.now < at(WED, 19, 10) && done.name.includes("inside")) continue
      // A session recorded at 19:00 comes after the 18:00 break and stands
      // in its place, so this cell would be "nothing said";
      // "past a report gone quiet, inside the hour" is that cell.
      if (
        path.name === "past a report gone quiet" &&
        done.name === "a session an app recorded, inside the hour before now"
      )
        continue
      it(`${path.name}, done by ${done.name}: never put forward`, () => {
        const happened = merge(path.happened, done.happened(path.now))
        expect(offersTopik(read(path.now, happened))).toEqual([])
      })
    }
  }
})

describe("CNG1: what follows the last report is never practice done today", () => {
  const recorded = (practice: Recorded["practice"], h: number): Recorded => ({
    practice,
    from: at(WED, h),
    minutes: 20,
    reached: "finished",
  })

  it("control: after a meal gone quiet, what follows is TOPIK, on the after basis", () => {
    const meal = PATHS.find((p) => p.name === "after a meal gone quiet")
    if (meal === undefined) throw new Error("no meal path")
    const r = read(meal.now, meal.happened)
    expect(r.proposal.basis.k).toBe("after")
    expect(r.proposal.task).toBe("home/study/topik")
  })

  it("with TOPIK done, the next practice not done under study follows a meal", () => {
    const meal = PATHS.find((p) => p.name === "after a meal gone quiet")
    if (meal === undefined) throw new Error("no meal path")
    const r = read(
      meal.now,
      merge(meal.happened, { recorded: [recorded("topik", 7)] })
    )
    expect(r.proposal.basis.k).toBe("after")
    expect(r.proposal.task).toBe("home/study/rust-rounds")
  })

  it("after a practice gone quiet, with every practice done, no practice follows", () => {
    const happened: Partial<Happened> = {
      checkIns: [dial("home/study/topik", at(WED, 9))],
      recorded: [recorded("rust-rounds", 7), recorded("interview", 8)],
    }
    const r = read(at(WED, 10, 30), happened)
    expect(r.proposal.basis.k).toBe("after")
    expect(r.proposal.task.startsWith("home/study/")).toBe(false)
  })
})

describe("CNG1: no guess runs across an hour skipped", () => {
  /** TOPIK 19:00–21:00 and nothing else. */
  const twoHours: DayPlan = Array.from({ length: DAY / STEP }, (_, i) => {
    const m = WED * DAY + i * STEP
    return m >= at(WED, 19) && m < at(WED, 21)
      ? { k: "planned" as const, practice: "topik" as const }
      : null
  })
  const skip = (h: number): Partial<Happened> => ({
    skips: [{ hour: at(WED, h), practice: "topik", why: "out" }],
  })

  it("ends a guess where the hour after it was skipped", () => {
    const r = read(at(WED, 19, 10), skip(20), twoHours)
    expect(r.face.guess?.from).toBe(at(WED, 19))
    expect(r.face.guess?.until).toBe(at(WED, 20))
  })

  it("starts a guess after the hour before it was skipped", () => {
    const r = read(at(WED, 20, 10), skip(19), twoHours)
    expect(r.face.guess?.from).toBe(at(WED, 20))
    expect(r.face.guess?.until).toBe(at(WED, 21))
  })

  it("control: with nothing skipped, the guess is the whole run", () => {
    const r = read(at(WED, 19, 10), {}, twoHours)
    expect(r.face.guess?.until).toBe(at(WED, 21))
  })
})
