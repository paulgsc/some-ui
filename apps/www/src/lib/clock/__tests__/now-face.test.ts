import { describe, expect, it } from "vitest"

import type { DayView } from "@/lib/clock/day"
import { SEED } from "@/lib/clock/mode-seed"
import type { ModeTree, Task } from "@/lib/clock/modes"
import { taskOfPractice, treeOf } from "@/lib/clock/modes"
import { nowFace } from "@/lib/clock/now-face"
import type { World } from "@/lib/clock/observed"
import { plan } from "@/lib/clock/plan"
import type {
  CheckIn,
  Day,
  Happened,
  Minute,
  StepMark,
} from "@/lib/clock/types"
import { dayOf } from "@/lib/clock/types"
import { usualOf } from "@/lib/clock/usual"

import { at, said, world } from "./world"

/** A Wednesday: a 09:00–17:00 shift. */
const WED: Day = 2 + 7 * 4

/** Today's view at `now`, its plan the one Clock would make. */
function today(w: World): DayView {
  const day = dayOf(w.now)
  return {
    day,
    when: "today",
    kept: null,
    shown: plan(day, w.facts, w.policy),
    world: w,
  }
}

/** A cleaning said on the dial, `minutes` long, `back` days before WED at 19:00. */
const cleaned = (back: number, minutes: number): CheckIn =>
  said({
    from: at(WED - back, 19),
    until: at(WED - back, 19) + minutes,
    kind: "other",
    via: "dial",
    mode: "home/clean",
  })

const cleaningSince = (from: Minute): CheckIn =>
  said({ from, kind: "other", via: "dial", mode: "home/clean" })

const at1940 = (happened: Partial<Happened>): DayView =>
  today(world(at(WED, 19, 40), happened))

describe("CLL1: a task's usual length is learned from what was said, once it was often enough", () => {
  it("says nothing until the task ran the policy's least times", () => {
    const w = world(at(WED, 20), {
      checkIns: [cleaned(1, 30), cleaned(2, 60)],
    })
    expect(usualOf("home/clean", w, w.now)).toBeNull()
  })

  it("is the middle length, on the plan's step, counting only the policy's days", () => {
    const w = world(at(WED, 20), {
      checkIns: [
        cleaned(1, 30),
        cleaned(2, 47),
        cleaned(3, 60),
        // Older than the policy's four weeks: not counted.
        cleaned(40, 5),
      ],
    })
    expect(usualOf("home/clean", w, w.now)).toBe(45)
  })

  it("ends a check-in where a recorded sitting cuts it, as the timeline does", () => {
    const w = world(at(WED, 20), {
      checkIns: [1, 2, 3].map((back) =>
        said({
          from: at(WED - back, 19),
          kind: "other",
          via: "dial",
          mode: "home/clean",
        })
      ),
      recorded: [1, 2, 3].map((back) => ({
        from: at(WED - back, 19, 30),
        minutes: 40,
        practice: "topik" as const,
        reached: "finished" as const,
      })),
    })
    expect(usualOf("home/clean", w, w.now)).toBe(30)
  })

  it("counts a practice dialled and then recorded once, as the app recorded it", () => {
    const w = world(at(WED, 20), {
      checkIns: [1, 2, 3].map((back) =>
        said({
          from: at(WED - back, 19),
          kind: "practice",
          practice: "topik",
          via: "dial",
          mode: "home/study/topik",
        })
      ),
      recorded: [1, 2, 3].map((back) => ({
        from: at(WED - back, 19, 1),
        minutes: 40,
        practice: "topik" as const,
        reached: "finished" as const,
      })),
    })
    expect(usualOf("home/study/topik", w, w.now)).toBe(40)
  })

  it("keeps a practice said up to where a separate sitting starts", () => {
    const w = world(at(WED, 20), {
      checkIns: [1, 2, 3].map((back) =>
        said({
          from: at(WED - back, 9),
          until: at(WED - back, 9, 20),
          kind: "practice",
          practice: "topik",
          via: "dial",
          mode: "home/study/topik",
        })
      ),
      recorded: [1, 2, 3].map((back) => ({
        from: at(WED - back, 9, 20),
        minutes: 40,
        practice: "topik" as const,
        reached: "finished" as const,
      })),
    })
    // Six lengths, three said of 20 and three recorded of 40: the lower middle is 20.
    expect(usualOf("home/study/topik", w, w.now)).toBe(20)
  })

  it("counts a practice's recorded sittings as its task's lengths", () => {
    const w = world(at(WED, 20), {
      recorded: [1, 2, 3].map((back) => ({
        from: at(WED - back, 20),
        minutes: 40,
        practice: "topik",
        reached: "finished",
      })),
    })
    expect(usualOf(taskOfPractice("topik"), w, w.now)).toBe(40)
  })
})

describe("CLL2: the face shows what is under way against its usual length, calm past it unless it costs", () => {
  const before = [cleaned(1, 30), cleaned(2, 45), cleaned(3, 60)]

  it("says how much of the usual is left", () => {
    const f = nowFace(
      at1940({ checkIns: [...before, cleaningSince(at(WED, 19, 15))] }),
      "home"
    )
    expect(f.live).toMatchObject({
      task: "home/clean",
      from: at(WED, 19, 15),
      usual: 45,
      pill: { case: "left", minutes: 20, of: "usual" },
    })
    expect(f.place).toBe("home")
  })

  it("stays calm past it while nothing planned waits on it (C2202)", () => {
    // 18:20: Korean at 19:00 is past the reach, and the week has its room.
    const f = nowFace(
      today(
        world(at(WED, 18, 20), {
          checkIns: [...before, cleaningSince(at(WED, 17, 30))],
        })
      ),
      "home"
    )
    expect(f.live?.pill).toEqual({ case: "calm", of: "usual" })
  })

  it("says no usual length for a task not yet said often enough", () => {
    const f = nowFace(
      at1940({ checkIns: [cleaningSince(at(WED, 19, 15))] }),
      "home"
    )
    expect(f.live).toMatchObject({ usual: null, pill: { case: "none" } })
  })

  it("shows a fact with its own end, and where the owner is from it", () => {
    const f = nowFace(today(world(at(WED, 12))), null)
    expect(f.live).toMatchObject({
      task: "work/working",
      source: "timesheet",
      from: at(WED, 9),
      until: at(WED, 17),
      pill: { case: "none" },
    })
    expect(f.place).toBe("work")
  })

  it("with nothing under way, says where only while home is sensed", () => {
    const w = world(at(WED, 21, 30))
    expect(nowFace(today(w), "home")).toMatchObject({
      live: null,
      place: "home",
    })
    expect(nowFace(today(w), null).place).toBeNull()
  })
})

describe("CLL3: what comes next is the plan's first block ahead that is something else", () => {
  it("skips the plan's run of what is under way: the shift's next is the drive home", () => {
    const f = nowFace(today(world(at(WED, 12))), null)
    expect(f.next).toMatchObject({
      task: "car",
      at: at(WED, 17),
      source: "fact",
    })
  })

  it("takes planned practice under way in the plan from now, as its own task", () => {
    const f = nowFace(
      at1940({ checkIns: [cleaningSince(at(WED, 19, 15))] }),
      "home"
    )
    expect(f.next?.source).toBe("planned")
    expect(f.next?.at).toBe(at(WED, 19, 40))
    expect(f.next?.task).toMatch(/^home\/study\//)
  })
})

const step = (task: Task, from: Minute, until?: Minute): CheckIn =>
  said({
    from,
    ...(until === undefined ? {} : { until }),
    kind: "other",
    via: "dial",
    mode: task,
  })

/** The seed with each of Getting ready for bed's steps named hidden. */
const hiding = (...ids: ReadonlyArray<string>): ModeTree =>
  treeOf({
    ...SEED,
    places: SEED.places.map((p) =>
      p.id === "home"
        ? {
            ...p,
            cycle: (p.cycle ?? []).map((n) =>
              n.id === "sleep"
                ? {
                    ...n,
                    cycle: (n.cycle ?? []).map((c) =>
                      c.id === "prepare"
                        ? {
                            ...c,
                            cycle: (c.cycle ?? []).map((s) =>
                              ids.includes(s.id)
                                ? { ...s, hidden: true as const }
                                : s
                            ),
                          }
                        : c
                    ),
                  }
                : n
            ),
          }
        : p
    ),
  })

describe("CLL6: a routine's steps are on the ring, measured against their targets", () => {
  // Getting ready for bed: teeth at 10:00 PM, then bathing since 10:06 PM.
  const v = today(
    world(at(WED, 22, 15), {
      checkIns: [
        step("home/sleep/prepare/teeth", at(WED, 22)),
        step("home/sleep/prepare/bathe", at(WED, 22, 6)),
      ],
    })
  )
  const f = nowFace(v, "home")

  it("measures a step against its target, not a learned usual", () => {
    expect(f.live).toMatchObject({
      task: "home/sleep/prepare/bathe",
      target: 20,
      pill: { case: "left", minutes: 11, of: "target" },
    })
  })

  it("holds no run of a routine hidden since: no steps, no next step from it (Codex on #3968)", () => {
    const w = world(at(WED, 22, 15), {
      checkIns: [
        step("home/sleep/prepare/teeth", at(WED, 22)),
        step("home/sleep/prepare/bathe", at(WED, 22, 6)),
      ],
    })
    const hidden = treeOf({
      ...SEED,
      places: SEED.places.map((p) =>
        p.id === "home"
          ? {
              ...p,
              cycle: (p.cycle ?? []).map((n) =>
                n.id === "sleep"
                  ? {
                      ...n,
                      cycle: (n.cycle ?? []).map((c) =>
                        c.id === "prepare" ? { ...c, hidden: true as const } : c
                      ),
                    }
                  : n
              ),
            }
          : p
      ),
    })
    const g = nowFace(
      today({ ...w, policy: { ...w.policy, modes: hidden } }),
      "home"
    )
    expect(g.routine).toBeNull()
    expect(g.next?.source).not.toBe("routine")
  })

  it("holds the run of a step under way though it was hidden since, the next step counted from where it sits (Codex on #3968)", () => {
    const w = world(at(WED, 22, 15), {
      checkIns: [
        step("home/sleep/prepare/teeth", at(WED, 22)),
        step("home/sleep/prepare/bathe", at(WED, 22, 6)),
      ],
    })
    const hidden = treeOf({
      ...SEED,
      places: SEED.places.map((p) =>
        p.id === "home"
          ? {
              ...p,
              cycle: (p.cycle ?? []).map((n) =>
                n.id === "sleep"
                  ? {
                      ...n,
                      cycle: (n.cycle ?? []).map((c) =>
                        c.id === "prepare"
                          ? {
                              ...c,
                              cycle: (c.cycle ?? []).map((s) =>
                                s.id === "bathe"
                                  ? { ...s, hidden: true as const }
                                  : s
                              ),
                            }
                          : c
                      ),
                    }
                  : n
              ),
            }
          : p
      ),
    })
    const g = nowFace(
      today({ ...w, policy: { ...w.policy, modes: hidden } }),
      "home"
    )
    expect(g.routine?.steps.map((st) => [st.task, st.state])).toEqual([
      ["home/sleep/prepare/teeth", "done"],
      ["home/sleep/prepare/bathe", "live"],
      ["home/sleep/prepare/clothes", "ahead"],
      ["home/sleep/prepare/bed", "ahead"],
    ])
    expect(g.next).toMatchObject({
      task: "home/sleep/prepare/clothes",
      source: "routine",
    })
  })

  it("reads a hidden step said between two as in the run, and draws it not (review on #3968)", () => {
    // Teeth, then bathing (hidden since), then clothes now: one run.
    const w = world(at(WED, 22, 15), {
      checkIns: [
        step("home/sleep/prepare/teeth", at(WED, 22)),
        step("home/sleep/prepare/bathe", at(WED, 22, 6)),
        step("home/sleep/prepare/clothes", at(WED, 22, 12)),
      ],
    })
    const g = nowFace(
      today({ ...w, policy: { ...w.policy, modes: hiding("bathe") } }),
      "home"
    )
    expect(g.routine?.start).toBe(at(WED, 22))
    expect(g.routine?.steps.map((st) => [st.task, st.state])).toEqual([
      ["home/sleep/prepare/teeth", "done"],
      ["home/sleep/prepare/clothes", "live"],
      ["home/sleep/prepare/bed", "ahead"],
    ])
  })

  it("gives a hidden step ahead no time on the ring (review on #3968)", () => {
    const w = world(at(WED, 22, 5), {
      checkIns: [step("home/sleep/prepare/teeth", at(WED, 22))],
    })
    const g = nowFace(
      today({ ...w, policy: { ...w.policy, modes: hiding("clothes") } }),
      "home"
    )
    const of = (task: string): { from: number; until: number } | undefined =>
      g.routine?.steps.find((st) => st.task === task)
    expect(of("home/sleep/prepare/clothes")).toBeUndefined()
    expect(of("home/sleep/prepare/bed")?.from).toBe(
      of("home/sleep/prepare/bathe")?.until
    )
  })

  it("holds the run: the step done, the one under way, the rest ahead in order", () => {
    expect(f.routine?.routine).toBe("home/sleep/prepare")
    expect(f.routine?.steps.map((st) => [st.task, st.state])).toEqual([
      ["home/sleep/prepare/teeth", "done"],
      ["home/sleep/prepare/bathe", "live"],
      ["home/sleep/prepare/clothes", "ahead"],
      ["home/sleep/prepare/bed", "ahead"],
    ])
    expect(f.routine?.steps[0]).toMatchObject({
      from: at(WED, 22),
      until: at(WED, 22, 6),
    })
  })

  it("predicts the routine's next step, after the target of the one under way", () => {
    expect(f.next).toMatchObject({
      task: "home/sleep/prepare/clothes",
      at: at(WED, 22, 26),
      source: "routine",
    })
  })

  it("counts a step ticked as a window while another is under way as done", () => {
    const g = nowFace(
      today(
        world(at(WED, 22, 20), {
          checkIns: [
            step("home/sleep/prepare/teeth", at(WED, 22)),
            step("home/sleep/prepare/bathe", at(WED, 22, 6)),
            step(
              "home/sleep/prepare/clothes",
              at(WED, 22, 10),
              at(WED, 22, 15)
            ),
          ],
        })
      ),
      "home"
    )
    expect(
      g.routine?.steps.find((st) => st.task === "home/sleep/prepare/clothes")
    ).toMatchObject({
      state: "done",
      from: at(WED, 22, 10),
      until: at(WED, 22, 15),
    })
    expect(g.next?.task).toBe("home/sleep/prepare/bed")
  })

  it("keeps an earlier saying of the step under way as a link back to the steps before", () => {
    const g = nowFace(
      today(
        world(at(WED, 20, 40), {
          checkIns: [
            step("home/sleep/prepare/teeth", at(WED, 19), at(WED, 19, 5)),
            step("home/sleep/prepare/bathe", at(WED, 19, 5)),
            step("home/sleep/prepare/bathe", at(WED, 20, 30)),
          ],
        })
      ),
      "home"
    )
    expect(g.live?.from).toBe(at(WED, 20, 30))
    expect(g.routine?.steps[0]).toMatchObject({
      task: "home/sleep/prepare/teeth",
      state: "done",
    })
  })

  it("lays a step left undone before the one under way after the rest, and predicts in that order", () => {
    // Bathing first, teeth not yet: clothes and the bed come next, then teeth.
    const g = nowFace(
      today(
        world(at(WED, 22, 10), {
          checkIns: [step("home/sleep/prepare/bathe", at(WED, 22))],
        })
      ),
      "home"
    )
    const ahead = (g.routine?.steps ?? [])
      .filter((st) => st.state === "ahead")
      .sort((a, b) => a.from - b.from)
      .map((st) => st.task)
    expect(ahead).toEqual([
      "home/sleep/prepare/clothes",
      "home/sleep/prepare/bed",
      "home/sleep/prepare/teeth",
    ])
    expect(g.next).toMatchObject({
      task: "home/sleep/prepare/clothes",
      at: at(WED, 22, 20),
    })
  })

  it("ticks nothing for a step window a later one took over in full", () => {
    // Teeth 10:00–10:05 PM, then bathing said over 10:00–10:06 PM, taking it.
    const teeth = said({
      from: at(WED, 22),
      until: at(WED, 22, 5),
      kind: "other",
      via: "dial",
      mode: "home/sleep/prepare/teeth",
      recordedAt: at(WED, 22, 5),
    })
    const bathe = said({
      from: at(WED, 22),
      until: at(WED, 22, 6),
      kind: "other",
      via: "dial",
      mode: "home/sleep/prepare/bathe",
      recordedAt: at(WED, 22, 7),
    })
    const g = nowFace(
      today(
        world(at(WED, 22, 10), {
          checkIns: [
            teeth,
            bathe,
            step("home/sleep/prepare/clothes", at(WED, 22, 6)),
          ],
        })
      ),
      "home"
    )
    const state = (t: Task): string | undefined =>
      g.routine?.steps.find((st) => st.task === t)?.state
    expect(state("home/sleep/prepare/bathe")).toBe("done")
    expect(state("home/sleep/prepare/teeth")).toBe("ahead")
  })

  it("ticks a step said for a few minutes off the plan's grid", () => {
    // Teeth from 10:03 PM, bathing from 10:04 PM: teeth held a minute.
    const g = nowFace(
      today(
        world(at(WED, 22, 10), {
          checkIns: [
            step("home/sleep/prepare/teeth", at(WED, 22, 3)),
            step("home/sleep/prepare/bathe", at(WED, 22, 4)),
          ],
        })
      ),
      "home"
    )
    expect(g.routine?.steps[0]).toMatchObject({
      task: "home/sleep/prepare/teeth",
      state: "done",
    })
  })

  it("leaves a step said long before out of the run", () => {
    const g = nowFace(
      today(
        world(at(WED, 22, 15), {
          checkIns: [
            step("home/sleep/prepare/teeth", at(WED, 19), at(WED, 19, 5)),
            step("home/sleep/prepare/bathe", at(WED, 22, 6)),
          ],
        })
      ),
      "home"
    )
    expect(g.routine?.steps[0]?.state).toBe("ahead")
  })
})

const marked = (
  task: Task,
  routine: Minute,
  mark: "done" | "skipped",
  recordedAt = routine + 30,
  seq = 900
): StepMark => ({ task, routine, mark, recordedAt, seq })

describe("CLL9: a step marked with no time is done or skipped in its run, never ahead (C2187)", () => {
  const checkIns = [
    step("home/sleep/prepare/teeth", at(WED, 22), at(WED, 22, 6)),
    step("home/sleep/prepare/bathe", at(WED, 22, 6)),
  ]

  it("draws a step marked done or skipped as such, and predicts past it", () => {
    const f = nowFace(
      today(
        world(at(WED, 22, 15), {
          checkIns,
          marks: [marked("home/sleep/prepare/clothes", at(WED, 22), "skipped")],
        })
      ),
      "home"
    )
    expect(f.routine?.start).toBe(at(WED, 22))
    expect(
      f.routine?.steps.find((st) => st.task === "home/sleep/prepare/clothes")
        ?.state
    ).toBe("skipped")
    expect(f.next?.task).toBe("home/sleep/prepare/bed")
  })

  it("holds the newest mark of a step, and ignores one from an earlier run", () => {
    const f = nowFace(
      today(
        world(at(WED, 22, 15), {
          checkIns,
          marks: [
            marked(
              "home/sleep/prepare/bed",
              at(WED, 22),
              "skipped",
              at(WED, 22, 10)
            ),
            marked(
              "home/sleep/prepare/bed",
              at(WED, 22),
              "done",
              at(WED, 22, 12)
            ),
            marked("home/sleep/prepare/clothes", at(WED - 1, 22), "done"),
          ],
        })
      ),
      "home"
    )
    const state = (t: Task): string | undefined =>
      f.routine?.steps.find((st) => st.task === t)?.state
    expect(state("home/sleep/prepare/bed")).toBe("ticked")
    expect(state("home/sleep/prepare/clothes")).toBe("ahead")
  })
})

describe("CLL11: leaving a routine ends its run, so a return begins a new one (C2188)", () => {
  // Teeth at 9 PM, then the television at 9:05 PM: the routine was left,
  // its other steps marked skipped then. Bathing at 9:50 PM begins again.
  const tv = said({
    from: at(WED, 21, 5),
    kind: "leisure",
    via: "dial",
    mode: "home/leisure",
  })
  const leftThen = (
    [
      "home/sleep/prepare/bathe",
      "home/sleep/prepare/clothes",
      "home/sleep/prepare/bed",
    ] as const
  ).map((t) => marked(t, at(WED, 21), "skipped", at(WED, 21, 5)))
  const f = nowFace(
    today(
      world(at(WED, 21, 55), {
        checkIns: [
          step("home/sleep/prepare/teeth", at(WED, 21)),
          tv,
          step("home/sleep/prepare/bathe", at(WED, 21, 50)),
        ],
        marks: leftThen,
      })
    ),
    "home"
  )

  it("starts the run again at the return, the earlier step not part of it", () => {
    expect(f.routine?.start).toBe(at(WED, 21, 50))
    expect(
      f.routine?.steps.find((st) => st.task === "home/sleep/prepare/teeth")
        ?.state
    ).toBe("ahead")
  })

  it("carries no mark from the run that was left, and predicts the next step", () => {
    expect(
      f.routine?.steps
        .filter((st) => st.state === "skipped")
        .map((st) => st.task)
    ).toEqual([])
    expect(f.next?.task).toBe("home/sleep/prepare/clothes")
  })
})

describe("CLL12: only what left the routine on the dial ends its run", () => {
  it("keeps the run through a window said afterwards between two steps", () => {
    const f = nowFace(
      today(
        world(at(WED, 21, 25), {
          checkIns: [
            step("home/sleep/prepare/teeth", at(WED, 21)),
            said({
              from: at(WED, 21, 5),
              until: at(WED, 21, 10),
              kind: "other",
              via: "dial",
              mode: "home/clean",
            }),
            step("home/sleep/prepare/bathe", at(WED, 21, 20)),
          ],
        })
      ),
      "home"
    )
    expect(f.routine?.start).toBe(at(WED, 21))
  })

  it("keeps the run through a task kept after the next step began, backdated before it", () => {
    const bathe = said({
      from: at(WED, 21, 7),
      kind: "other",
      via: "dial",
      mode: "home/sleep/prepare/bathe",
      recordedAt: at(WED, 21, 7),
    })
    const late = said({
      from: at(WED, 21, 5),
      kind: "leisure",
      via: "dial",
      mode: "home/leisure",
      recordedAt: at(WED, 21, 9),
    })
    const f = nowFace(
      today(
        world(at(WED, 21, 12), {
          checkIns: [
            step("home/sleep/prepare/teeth", at(WED, 21)),
            bathe,
            late,
          ],
        })
      ),
      "home"
    )
    expect(f.live?.task).toBe("home/sleep/prepare/bathe")
    expect(f.routine?.start).toBe(at(WED, 21))
  })

  it("ends the run on a task kept, still going, in the same minute the next step was then said", () => {
    const away = said({
      from: at(WED, 22, 10),
      kind: "leisure",
      via: "dial",
      mode: "home/leisure",
      recordedAt: at(WED, 22, 15),
      seq: 1000,
    })
    const bathe = said({
      from: at(WED, 22, 15),
      kind: "other",
      via: "dial",
      mode: "home/sleep/prepare/bathe",
      recordedAt: at(WED, 22, 15),
      seq: 1001,
    })
    const f = nowFace(
      today(
        world(at(WED, 22, 20), {
          checkIns: [
            step("home/sleep/prepare/teeth", at(WED, 22)),
            away,
            bathe,
          ],
        })
      ),
      "home"
    )
    expect(f.routine?.start).toBe(at(WED, 22, 15))
  })

  it("keeps the run through something said on a sheet, which finishes nothing", () => {
    const sheet = said({
      from: at(WED, 22, 15),
      kind: "other",
      via: "tap",
      recordedAt: at(WED, 22, 15),
      seq: 2000,
    })
    const bathe = said({
      from: at(WED, 22, 15),
      kind: "other",
      via: "dial",
      mode: "home/sleep/prepare/bathe",
      recordedAt: at(WED, 22, 15),
      seq: 2001,
    })
    const f = nowFace(
      today(
        world(at(WED, 22, 20), {
          checkIns: [
            step("home/sleep/prepare/teeth", at(WED, 22)),
            sheet,
            bathe,
          ],
        })
      ),
      "home"
    )
    expect(f.routine?.start).toBe(at(WED, 22))
  })

  it("keeps the run through a task the step replaced, said before it at the same minute", () => {
    // Leisure dialled at 22:00, then teeth said over it from 22:00.
    const leisure = said({
      from: at(WED, 22),
      kind: "leisure",
      via: "dial",
      mode: "home/leisure",
      recordedAt: at(WED, 22),
      seq: 3000,
    })
    const teeth = said({
      from: at(WED, 22),
      kind: "other",
      via: "dial",
      mode: "home/sleep/prepare/teeth",
      recordedAt: at(WED, 22),
      seq: 3001,
    })
    const f = nowFace(
      today(
        world(at(WED, 22, 10), {
          checkIns: [
            leisure,
            teeth,
            step("home/sleep/prepare/bathe", at(WED, 22, 6)),
          ],
        })
      ),
      "home"
    )
    expect(f.routine?.start).toBe(at(WED, 22))
  })
})

describe("CLG1: with nothing said, the face shows Clock's guess for now from the plan (C2206)", () => {
  it("guesses the practice planned now, from where its hour starts", () => {
    const f = nowFace(today(world(at(WED, 19, 30))), "home")
    expect(f.live).toBeNull()
    expect(f.guess).toEqual({
      task: "home/study/topik",
      label: "TOPIK",
      from: at(WED, 19),
      until: at(WED, 20),
      source: "planned",
    })
  })

  it("says what comes after the guess's own run as next, whatever its task", () => {
    const f = nowFace(today(world(at(WED, 18, 15))), "home")
    // Winding down runs to 18:30; Korean at 19:00 comes after it.
    expect(f.guess?.until).toBe(at(WED, 18, 30))
    expect(f.next).toMatchObject({ task: "home/study/topik", at: at(WED, 19) })
  })

  it("guesses no practice already done today", () => {
    const recorded = [
      {
        practice: "topik" as const,
        reached: "finished" as const,
        from: at(WED, 19),
        minutes: 25,
      },
    ]
    expect(
      nowFace(today(world(at(WED, 19, 30), { recorded })), "home").guess
    ).toBeNull()
  })

  it("starts the guess where nothing answers it, after what was said", () => {
    // Said afterwards: cooking from 17:30 to 18:00, inside Winding down.
    const cooked = said({
      from: at(WED, 17, 30),
      until: at(WED, 18),
      kind: "other",
      via: "dial",
      mode: "home/eat",
    })
    const f = nowFace(
      today(world(at(WED, 18, 15), { checkIns: [cooked] })),
      "home"
    )
    expect(f.guess?.from).toBe(at(WED, 18))
  })

  it("starts the guess after a span said between two of the plan's steps", () => {
    // Cooking from 18:01 to 18:03: no five-minute step falls inside it.
    const cooked = said({
      from: at(WED, 18, 1),
      until: at(WED, 18, 3),
      kind: "other",
      via: "dial",
      mode: "home/eat",
    })
    const f = nowFace(
      today(world(at(WED, 18, 15), { checkIns: [cooked] })),
      "home"
    )
    expect(f.guess?.from).toBe(at(WED, 18, 3))
  })

  it("starts the guess where a check-in said live ran out, between two steps", () => {
    // Eating said live at 17:33 with no end: its cap ends it at 21:33.
    const eating = said({
      from: at(WED, 17, 33),
      kind: "other",
      via: "dial",
      mode: "home/eat",
    })
    const f = nowFace(
      today(world(at(WED, 21, 34), { checkIns: [eating] })),
      "home"
    )
    expect(f.live).toBeNull()
    expect(f.guess?.from).toBe(at(WED, 21, 33))
  })

  it("starts the guess after a session recorded between two of the plan's steps", () => {
    const recorded = [
      {
        practice: "rust-rounds" as const,
        reached: "finished" as const,
        from: at(WED, 18, 6),
        minutes: 3,
      },
    ]
    const f = nowFace(today(world(at(WED, 18, 15), { recorded })), "home")
    expect(f.guess?.from).toBe(at(WED, 18, 9))
  })

  it("guesses Clock's own guess for now, by its label", () => {
    const f = nowFace(today(world(at(WED, 18, 15))), "home")
    expect(f.guess).toMatchObject({
      label: "Winding down",
      source: "guess",
      from: at(WED, 17, 30),
    })
  })

  it("guesses nothing for an hour skipped, for free time, or once something is said", () => {
    const skips = [{ hour: at(WED, 19), practice: "topik" as const, why: "" }]
    expect(
      nowFace(today(world(at(WED, 19, 30), { skips })), "home").guess
    ).toBeNull()
    expect(nowFace(today(world(at(WED, 23, 30))), "home").guess).toBeNull()
    const said = world(at(WED, 19, 30), {
      checkIns: [cleaningSince(at(WED, 19, 20))],
    })
    expect(nowFace(today(said), "home").guess).toBeNull()
  })
})

describe("CLO3: a task kept just before the drive stays on the face through it (C1769, C2132)", () => {
  it("shows the drive kept at 7:40 at 8:50, from 7:40, never the drive fact", () => {
    const MON = 28
    const drive = said({
      from: at(MON, 7, 40),
      kind: "drive",
      via: "dial",
      mode: "car",
    })
    const f = nowFace(today(world(at(MON, 8, 50), { checkIns: [drive] })), null)
    expect(f.live).toMatchObject({
      task: "car",
      from: at(MON, 7, 40),
      source: "said",
    })
  })
})

describe("CLF3: what was said and runs into a fact of another kind is the owner's to confirm (#3900)", () => {
  const MON = 28
  const drive = (from: number): ReturnType<typeof said> =>
    said({ from, kind: "drive", via: "dial", mode: "car" })

  it("asks of the drive run into the shift, since the shift began", () => {
    const f = nowFace(
      today(world(at(MON, 9, 20), { checkIns: [drive(at(MON, 8, 35))] })),
      null
    )
    expect(f.live).toMatchObject({ task: "car", from: at(MON, 8, 35) })
    expect(f.doubt).toEqual({ since: at(MON, 9), fact: "Work" })
  })

  it("asks nothing of work said on the drive to the shift: the shift vouches for it (C2210)", () => {
    const work = said({
      from: at(MON, 8, 25),
      kind: "work",
      via: "dial",
      mode: "work/working",
    })
    const f = nowFace(today(world(at(MON, 8, 40), { checkIns: [work] })), null)
    expect(f.doubt).toBeNull()
  })

  it("asks of My projects said before the shift once the drive begins: no shift vouches for it (C2396)", () => {
    const projects = said({
      from: at(MON, 7),
      kind: "work",
      via: "dial",
      mode: "home/projects",
    })
    const f = nowFace(
      today(world(at(MON, 8, 40), { checkIns: [projects] })),
      null
    )
    expect(f.doubt).toMatchObject({ since: at(MON, 8, 30) })
  })

  it("asks of an appointment inside the shift work runs into: another fact", () => {
    const work = said({
      from: at(MON, 7, 30),
      kind: "work",
      via: "dial",
      mode: "work/working",
    })
    const events = [
      {
        id: "e1",
        kind: "appointment" as const,
        note: "Dentist",
        from: at(MON, 10),
        until: at(MON, 11),
      },
    ]
    const f = nowFace(
      today(world(at(MON, 10, 30), { checkIns: [work] }, { events })),
      null
    )
    expect(f.doubt).toEqual({ since: at(MON, 10), fact: "Dentist" })
  })

  it("asks nothing once the owner said Yes: the drive kept again from then", () => {
    const again = drive(at(MON, 9, 20))
    const f = nowFace(
      today(
        world(at(MON, 9, 40), { checkIns: [drive(at(MON, 8, 35)), again] })
      ),
      null
    )
    expect(f.live).toMatchObject({ task: "car", from: at(MON, 9, 20) })
    expect(f.doubt).toBeNull()
  })

  it("asks of a second errand of the same name, not of the first it was said in, nor once it ended", () => {
    const errand = (id: string, from: number, until: number) =>
      ({ id, kind: "errand", note: "", from, until }) as const
    const events = [
      errand("e1", at(MON, 19), at(MON, 19, 30)),
      errand("e2", at(MON, 20), at(MON, 20, 30)),
    ]
    const other = said({ from: at(MON, 19, 10), kind: "other" })
    const face = (now: number): ReturnType<typeof nowFace> =>
      nowFace(today(world(now, { checkIns: [other] }, { events })), null)
    expect(face(at(MON, 19, 20)).doubt).toBeNull()
    expect(face(at(MON, 20, 10)).doubt).toEqual({
      since: at(MON, 20),
      fact: "Appointment",
    })
    expect(face(at(MON, 21)).doubt).toBeNull()
  })

  it("asks nothing of a saying kept during the fact, nor of one the fact agrees with", () => {
    const kept = nowFace(
      today(world(at(MON, 9, 20), { checkIns: [drive(at(MON, 9, 10))] })),
      null
    )
    expect(kept.doubt).toBeNull()
    const work = said({
      from: at(MON, 9, 5),
      kind: "work",
      via: "dial",
      mode: "work/working",
    })
    expect(
      nowFace(today(world(at(MON, 12), { checkIns: [work] })), null).doubt
    ).toBeNull()
  })
})

describe("CLR7: a step the owner asked to have pointed out is, while it is still to do (C2205)", () => {
  it("points out the step ahead, and no other", () => {
    const w = world(at(WED, 22, 10), {
      checkIns: [
        step("home/sleep/prepare/teeth", at(WED, 22), at(WED, 22, 5)),
        step("home/sleep/prepare/bathe", at(WED, 22, 5)),
      ],
    })
    const f = nowFace(
      today({
        ...w,
        policy: {
          ...w.policy,
          reminders: ["home/sleep/prepare/clothes", "home/sleep/prepare/teeth"],
        },
      }),
      "home"
    )
    const pointed = f.routine?.steps
      .filter((st) => st.pointed === true)
      .map((st) => st.task)
    // Teeth is done: nothing to point out.
    expect(pointed).toEqual(["home/sleep/prepare/clothes"])
  })
})
