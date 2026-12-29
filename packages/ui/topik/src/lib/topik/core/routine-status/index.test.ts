import type {
  HeldRuns,
  RoutineRun,
} from "@topik/lib/topik/adapter/routine-runs"
import type {
  RoutineShape,
  RoutineView,
} from "@topik/lib/topik/core/routine-status"
import {
  ROUTINE_WORDS,
  routineView,
  runLine,
  SHAPE_ORDER,
  VOICE_ORDER,
} from "@topik/lib/topik/core/routine-status"
import { MACHINERY } from "@topik/lib/topik/read-aloud/__tests__/machinery"
import { describe, expect, it } from "vitest"

// Noon UTC keeps every timezone on the same local day.
const TODAY = "2026-10-24"
const RAN = "2026-10-24T12:00:00.000Z"
const NOW = new Date("2026-10-24T13:00:00.000Z")
const SCENE = {
  folder: "scene",
  name: "scene-a.json",
  title: "TOPIK 2 · 로맨스 · 첫 만남",
} as const
const DRAMA = { folder: "drama", name: "drama-b.json", title: "숨" } as const

const run = (over: Partial<RoutineRun> = {}): RoutineRun => ({
  name: "run-reflections-20261024T120000Z.json",
  startedAt: RAN,
  finishedAt: RAN,
  outcome: "done",
  found: { reflections: 1, prompts: 1 },
  added: [SCENE, DRAMA],
  problems: [],
  voice: null,
  spoken: null,
  nextBy: null,
  ...over,
})
const held = (
  runs: Array<RoutineRun>,
  lookedAt = RAN,
  // Every lesson of the runs, unless a test says fewer are listed still.
  listed = runs.flatMap((one) =>
    one.added.map(({ folder, name }) => `${folder}/${name}`)
  )
): HeldRuns => ({
  runs,
  listed: new Set(listed),
  opened: new Set(),
  lookedAt,
})
const UNHEARD: HeldRuns = {
  runs: [],
  listed: new Set(),
  opened: new Set(),
  lookedAt: null,
}
const shapeOf = (
  runs: HeldRuns,
  opened: ReadonlySet<string> = new Set(),
  now = NOW
): RoutineShape => routineView(runs, opened, now, TODAY).shape

describe("what the routine's mark says", () => {
  it("is fresh while something it left is not opened, and says what", () => {
    const view = routineView(
      held([run()]),
      new Set(["scene/scene-a.json"]),
      NOW,
      TODAY
    )
    expect(view.shape).toBe("fresh")
    expect(view.word).toBe("1 new")
    expect(view.line).toContain(
      "New from the routine: a drama, not opened yet."
    )
    // An earlier run's file, still not opened, counts too.
    expect(
      routineView(
        held([
          run({ added: [] }),
          run({ name: "older", added: [SCENE, SCENE] }),
        ]),
        new Set(),
        NOW,
        TODAY
      ).word
    ).toBe("2 new")
  })

  it("is opened once all it left is, and rested when it had nothing to answer", () => {
    expect(
      shapeOf(
        held([run()]),
        new Set(["scene/scene-a.json", "drama/drama-b.json"])
      )
    ).toBe("opened")
    const rested = routineView(
      held([run({ added: [], found: { reflections: 0, prompts: 0 } })]),
      new Set(),
      NOW,
      TODAY
    )
    expect(rested.shape).toBe("rested")
    expect(rested.line).toContain("there were none since its last run")
  })

  it("counts as opened what home says another phone opened (HS5)", () => {
    const from = held([run()])
    const another = { ...from, opened: new Set(["drama/drama-b.json"]) }
    expect(routineView(another, new Set(), NOW, TODAY).word).toBe("1 new")
    expect(shapeOf(another, new Set(["scene/scene-a.json"]))).toBe("opened")
  })

  it("calls new only a lesson home still lists, since no other can be opened", () => {
    const some = held([run()], RAN, ["scene/scene-a.json"])
    expect(routineView(some, new Set(), NOW, TODAY).word).toBe("1 new")
    expect(shapeOf(held([run()], RAN, []))).toBe("opened")
  })

  it("tells a run that ended early from one that left some, each with the routine's own sentence", () => {
    const stopped = routineView(
      held([run({ outcome: "stopped", problems: ["Drive wasn't there."] })]),
      new Set(),
      NOW,
      TODAY
    )
    expect(stopped.shape).toBe("stopped")
    expect(stopped.line).toMatch(/ended early: Drive wasn't there\.$/)
    const partly = routineView(
      held([run({ outcome: "partly", problems: ["A drama wouldn't play."] })]),
      new Set(),
      NOW,
      TODAY
    )
    expect(partly.shape).toBe("partly")
    expect(partly.line).toMatch(
      /left some of what it found: A drama wouldn't play\.$/
    )
  })

  it("says each voice-note state on its own, beside whatever the run did", () => {
    const view = (
      voice: RoutineRun["voice"],
      outcome: RoutineRun["outcome"] = "done"
    ): RoutineView =>
      routineView(held([run({ voice, outcome })]), new Set(), NOW, TODAY)
    // A run from before it said: nothing either way.
    expect(view(null).voice).toEqual([])
    expect(view({ waiting: 0, missed: 0, unread: false }).voice).toEqual([])
    const all = view({ waiting: 2, missed: 1, unread: true }, "partly")
    expect(all.shape).toBe("partly")
    expect(all.voice.map((v) => v.shape)).toEqual([
      "unread",
      "missed",
      "waiting",
    ])
    expect(all.voice.map((v) => v.line)).toEqual([
      "The routine couldn't read what home heard in your voice notes, so they wait for its next run.",
      "One thing you shared was answered without its voice note, because home never heard it. Voice notes reach home only while this phone keeps them there.",
      "2 things you shared wait for home to hear a voice note.",
    ])
    // A note answered without still leaves a done run done, and says so.
    const missed = view({ waiting: 0, missed: 2, unread: false })
    expect(missed.shape).toBe("fresh")
    expect(missed.voice.map((v) => v.shape)).toEqual(["missed"])
    expect(ROUTINE_WORDS.open(missed)).toContain(
      "2 things you shared were answered without their voice notes, because home never heard them."
    )
    // A tally this build can't read is said as such, never as nothing.
    expect(view("garbled").voice.map((v) => v.shape)).toEqual(["garbled"])
  })

  it("orders every mark once, so each reaches the legend", () => {
    expect([...SHAPE_ORDER].sort()).toEqual(
      Object.keys(ROUTINE_WORDS.shapes).sort()
    )
    expect([...VOICE_ORDER].sort()).toEqual(
      Object.keys(ROUTINE_WORDS.voiceShapes).sort()
    )
  })

  it("says the voice states in the run's history row too", () => {
    expect(
      runLine(run({ voice: { waiting: 1, missed: 0, unread: false } }), TODAY)
    ).toMatch(/One thing you shared waits for home to hear a voice note\.$/)
  })

  it("is quiet only when home answered after a run was due and told of none", () => {
    const late = new Date("2026-10-25T15:00:00.000Z")
    // Due a day and two hours on: 14:00 the next day.
    expect(
      shapeOf(held([run()], "2026-10-25T14:30:00.000Z"), new Set(), late)
    ).toBe("quiet")
    expect(shapeOf(held([run()], RAN), new Set(), late)).toBe("away")
    // The run's own word for when the next is due wins.
    expect(
      shapeOf(
        held(
          [run({ nextBy: "2026-10-25T17:00:00.000Z" })],
          "2026-10-25T14:30:00.000Z"
        ),
        new Set(),
        late
      )
    ).toBe("fresh")
  })

  it("has heard of nothing before home first tells of a run", () => {
    expect(shapeOf(UNHEARD)).toBe("unheard")
    expect(shapeOf(held([]))).toBe("unheard")
  })

  it("says why a done run may have found nothing, never that there was nothing (RB2)", () => {
    const why =
      "Home hadn't caught up, so any session you only spoke about waits for the next run."
    const view = routineView(
      held([
        run({
          added: [],
          found: { reflections: 0, prompts: 0 },
          problems: [why],
        }),
      ]),
      new Set(),
      NOW,
      TODAY
    )
    expect(view.shape).toBe("rested")
    expect(view.line).toMatch(/ and found nothing to answer\. Home hadn't/)
    expect(view.line.endsWith(why)).toBe(true)
    expect(view.line).not.toMatch(/there were none/)
  })

  it("never says a done run found nothing when it found something and added nothing", () => {
    const line = (problems: Array<string>): string =>
      routineView(held([run({ added: [], problems })]), new Set(), NOW, TODAY)
        .line
    expect(line([])).toMatch(/ and added nothing new\.$/)
    expect(line(["An issue couldn't be filed."])).toMatch(
      / and added nothing new\. An issue couldn't be filed\.$/
    )
  })

  it("says of each run what became of the reflections only spoken (RB2)", () => {
    const line = (answered: number, left: number): string =>
      runLine(run({ spoken: { answered, left } }), TODAY)
    expect(line(2, 1)).toMatch(
      / 3 reflections were only spoken: 2 answered, 1 left for a later run\.$/
    )
    expect(line(1, 0)).toMatch(/ 1 reflection was only spoken: answered\.$/)
    expect(line(0, 2)).toMatch(/only spoken: left for a later run\.$/)
    expect(line(0, 0)).toBe(runLine(run(), TODAY))
  })

  it("says each run as what it found and added", () => {
    expect(runLine(run(), TODAY)).toMatch(
      /^today at .+\. Added a word set and a drama: TOPIK 2 · 로맨스 · 첫 만남; 숨\.$/
    )
    expect(
      runLine(run({ added: [], found: { reflections: 0, prompts: 0 } }), TODAY)
    ).toMatch(/Nothing to answer\.$/)
    expect(
      runLine(
        run({
          added: [],
          found: { reflections: 2, prompts: 0 },
          outcome: "partly",
          problems: ["A voice note couldn't be heard."],
        }),
        TODAY
      )
    ).toMatch(
      /Found 2 reflections, and added nothing\. Some of it couldn't be done\. A voice note couldn't be heard\.$/
    )
  })

  it("never reaches for the machinery's terms", () => {
    const lookedAt = "2026-10-25T14:30:00.000Z"
    const late = new Date("2026-10-25T15:00:00.000Z")
    const views = [
      routineView(held([run()]), new Set(), NOW, TODAY),
      routineView(held([run({ added: [] })]), new Set(), NOW, TODAY),
      routineView(held([run({ outcome: "partly" })]), new Set(), NOW, TODAY),
      routineView(held([run({ outcome: "stopped" })]), new Set(), NOW, TODAY),
      routineView(
        held([run({ voice: { waiting: 1, missed: 2, unread: true } })]),
        new Set(),
        NOW,
        TODAY
      ),
      routineView(held([run({ voice: "garbled" })]), new Set(), NOW, TODAY),
      routineView(held([run()], lookedAt), new Set(), late, TODAY),
      routineView(held([run()]), new Set(), late, TODAY),
      routineView(UNHEARD, new Set(), NOW, TODAY),
    ]
    const words = [
      ...views.flatMap((view) => [
        view.word,
        view.line,
        ROUTINE_WORDS.open(view),
        ...view.voice.map((v) => v.line),
      ]),
      ...Object.values(ROUTINE_WORDS.shapes),
      ...Object.values(ROUTINE_WORDS.voiceShapes),
      ROUTINE_WORDS.title,
      ROUTINE_WORDS.what,
      ROUTINE_WORDS.history(1, 1),
      ROUTINE_WORDS.history(1, 2),
      ROUTINE_WORDS.legend,
      ROUTINE_WORDS.done,
      runLine(run({ outcome: "stopped" }), TODAY),
    ]
    for (const word of words) {
      expect([word, word.match(MACHINERY)]).toEqual([word, null])
      expect(word).not.toMatch(/\b(mailbox|run record|folder|seq)\b/i)
    }
  })
})
