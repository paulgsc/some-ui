// @vitest-environment node
/**
 * `recordTake` alone: the scene's take as the take pattern's parts draw it,
 * over where the take is kept and what the machine is doing.
 */
import type { Paired, TakeKept } from "@some-ui/voice-capture"
import { isSoundless } from "@some-ui/voice-capture"
import type { LetGoStanding } from "@soundbites/lib/project/let-go"
import type { ProjectTake } from "@soundbites/lib/project/model"
import { recordTake } from "@soundbites/lib/studio/view"
import { describe, expect, it } from "vitest"

const homeHas = (): boolean => true
const CHOICES: ReadonlyArray<LetGoStanding> = [null, "home", "drive", "unread"]
const IDLE = {
  activity: { kind: "idle" },
  paired: "paired",
  homeHas,
  letGo: null,
} as const

function take(over: Partial<ProjectTake> = {}): ProjectTake {
  return {
    id: "t1",
    shot: "s1",
    recordedAt: "2026-10-30T09:00:00.000Z",
    durationMs: 4_000,
    mimeType: "audio/webm",
    keptBy: [],
    onPhone: true,
    ...over,
  }
}

describe("recordTake", () => {
  it("says which rule keeps a take here once home has it, a choice this phone can't read being one (#4304, #4348)", () => {
    const keeps = (letGo: LetGoStanding): unknown =>
      recordTake(
        { ...IDLE, letGo },
        { take: take({ keptBy: ["home"], onPhone: true }) }
      ).row?.take.keeps
    expect(CHOICES.map(keeps)).toEqual([
      undefined,
      undefined,
      "drive",
      "unsure",
    ])
  })

  it("says where the chosen take is kept: home, going home on a paired phone, kept on an unpaired one, on this phone while that isn't known, or no place", () => {
    const kept = (
      over: Partial<ProjectTake>,
      paired: Paired = "paired"
    ): TakeKept | null | undefined =>
      recordTake({ ...IDLE, paired }, { take: take(over) }).row?.take.kept
    expect(kept({ keptBy: ["home"], onPhone: true })).toEqual({
      place: "home",
      since: null,
    })
    expect(kept({ keptBy: ["home"], onPhone: false })).toEqual({
      place: "home",
      since: null,
    })
    expect(kept({ keptBy: [], onPhone: true })).toEqual({ place: "going" })
    // Known not to be paired (ST34), it is kept here; what home already
    // holds stays on home.
    expect(kept({ keptBy: [], onPhone: true }, "unpaired")).toEqual({
      place: "phone",
    })
    expect(kept({ keptBy: ["home"], onPhone: true }, "unpaired")).toEqual({
      place: "home",
      since: null,
    })
    // While the phone reads whether it is paired, nothing is said of home
    // (PO1, #3157); what home already holds stays on home.
    expect(kept({ keptBy: [], onPhone: true }, "unknown")).toEqual({
      place: "unknown",
    })
    expect(kept({ keptBy: ["home"], onPhone: true }, "unknown")).toEqual({
      place: "home",
      since: null,
    })
    // A home held it once, and the one paired with now doesn't (HP1, #4300).
    expect(
      recordTake(
        { ...IDLE, homeHas: (): boolean => false },
        { take: take({ keptBy: ["home"], onPhone: true }) }
      ).row?.take.kept
    ).toEqual({ place: "going" })
    // Carried in without its audio, and home doesn't hold it.
    expect(kept({ keptBy: [], onPhone: false })).toBeNull()
  })

  it("plays only a take whose audio is on this phone, and only while settled", () => {
    expect(recordTake(IDLE, { take: take() }).row?.canPlay).toBe(true)
    expect(
      recordTake(IDLE, { take: take({ onPhone: false }) }).row?.canPlay
    ).toBe(false)
    const playing = {
      activity: { kind: "playing", take: "t1", seq: 1 },
      paired: "paired",
      homeHas,
      letGo: null,
    } as const
    expect(recordTake(playing, { take: take() }).row).toMatchObject({
      playing: true,
      canPlay: true,
      canRedo: false,
      canLetGo: false,
      unplayable: false,
      unsent: false,
    })
  })

  it("OHS1: says home has no sound for one that left, once home answered so, and offers no Play of it", () => {
    const left = { take: take({ keptBy: ["home"], onPhone: false }) }
    const row = (lacks: boolean): unknown => {
      const drawn = recordTake(IDLE, left, () => lacks).row
      return [drawn?.canPlay, drawn && isSoundless(drawn.take)]
    }
    expect(row(false)).toEqual([true, false])
    expect(row(true)).toEqual([false, true])
    // One still on this phone plays here, whatever home answered, and is
    // going to the home paired now where another home's word marked it (HP1).
    const here = { take: take({ keptBy: ["home"], onPhone: true }) }
    for (const homeHas of [true, false]) {
      const drawn = recordTake(
        { ...IDLE, homeHas: () => homeHas },
        here,
        () => true
      ).row
      expect(drawn?.canPlay).toBe(true)
      expect(drawn?.take.kept?.place).toBe(homeHas ? "home" : "going")
      expect(drawn !== null && isSoundless(drawn.take)).toBe(false)
    }
  })

  it("records the scene, or records it again once it has a take", () => {
    expect(recordTake(IDLE, { take: null })).toEqual({
      button: { kind: "ready", again: false },
      row: null,
    })
    expect(recordTake(IDLE, { take: take() }).button).toEqual({
      kind: "ready",
      again: true,
    })
    const recording = {
      activity: {
        kind: "recording",
        startedAt: 0,
        elapsed: 52_000,
        level: 0.4,
        shot: "s1",
        capMs: 60_000,
        project: "p",
      },
      paired: "paired",
      homeHas,
      letGo: null,
    } as const
    expect(recordTake(recording, { take: null }).button).toEqual({
      kind: "recording",
      elapsedMs: 52_000,
      capMs: 60_000,
      level: 0.4,
      nearlyUp: true,
      clock: "elapsed",
    })
  })
})
