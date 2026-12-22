import { HOST_CHARACTERS, SHOT_SIZE, SHOTS } from "@some-ui/styles/brand/host"
import type { HostCharacter, Shot } from "@some-ui/styles/brand/host"
import { describe, expect, it } from "vitest"

import {
  CAST_CORNERS,
  CAST_FRAMING_POLICY,
  castFraming,
  framedBeats,
  framedScene,
  type CastFraming,
  type FramedScene,
} from "@video-render/cast-framing"
import type { Shot as CutShot } from "@video-render/cut-list"

const { punchInMs, holdMs } = CAST_FRAMING_POLICY
const SHORT = punchInMs + holdMs - 1
const LONG = punchInMs + holdMs

const talk = (
  speaker: HostCharacter | null,
  durationMs: number,
  asks = false,
  shared = true
): FramedScene => ({ kind: "talk", speaker, asks, durationMs, shared })
const SHOWS: FramedScene = { kind: "shows", card: true }

const shotsOf = (scenes: ReadonlyArray<FramedScene>): ReadonlySet<Shot> =>
  new Set(
    castFraming(scenes, "always").flatMap((f) =>
      HOST_CHARACTERS.flatMap((who) => f[who].map((x) => x.shot))
    )
  )

describe("castFraming: the cast's shot follows the scene (HFR1, #3994)", () => {
  it("an essay of talk and shown scenes takes every shot in SHOTS", () => {
    const essay = [
      talk("mochi", SHORT),
      talk("tin-owlet", LONG),
      talk("mochi", SHORT, true),
      talk("mochi", LONG),
      SHOWS,
      talk("tin-owlet", LONG),
      talk(null, SHORT),
    ]
    expect([...shotsOf(essay)].sort()).toEqual([...SHOTS].sort())
  })

  it("a scene that shows a card or picture yields: both long, in corner bubbles", () => {
    for (const before of [[], [talk("mochi", LONG)], [SHOWS]])
      for (const who of HOST_CHARACTERS) {
        const f = castFraming([...before, SHOWS], "always").at(-1)
        expect(f?.[who]).toEqual([
          {
            atMs: 0,
            shot: "long",
            placement: CAST_CORNERS[who],
            frame: "circle",
          },
        ])
      }
  })

  // The family: every talk scene, by who speaks, whether it asks, its
  // length, and how it opens (the essay's start, after a shown scene, after
  // talk).
  const openings: ReadonlyArray<readonly [string, ReadonlyArray<FramedScene>]> =
    [
      ["the essay's start", []],
      ["after a shown scene", [SHOWS]],
      ["after talk", [talk("mochi", SHORT)]],
    ]
  const size = (s: Shot): number => SHOT_SIZE[s]
  for (const [opening, before] of openings)
    for (const speaker of [...HOST_CHARACTERS, null])
      for (const asks of [false, true])
        for (const durationMs of [SHORT, LONG])
          for (const shared of [true, false])
            it(`talk by ${String(speaker)}, ${asks ? "asking" : "telling"}, ${String(durationMs)} ms, ${opening}, ${shared ? "shared" : "own stages"}`, () => {
              const scene = talk(speaker, durationMs, asks, shared)
              const f = castFraming([...before, scene], "always").at(-1)
              if (f === undefined) throw new Error("no framing")
              for (const who of HOST_CHARACTERS) {
                const steps = f[who]
                expect(steps[0]?.atMs).toBe(0)
                for (const [i, s] of steps.entries()) {
                  expect(s.placement).toBe(CAST_CORNERS[who])
                  expect(s.atMs).toBeLessThan(durationMs)
                  if (i > 0) {
                    // A step comes later and is held at least `holdMs`.
                    const prev = steps[i - 1]
                    if (prev === undefined) throw new Error("no step")
                    expect(s.atMs).toBeGreaterThan(prev.atMs)
                    expect(durationMs - s.atMs).toBeGreaterThanOrEqual(holdMs)
                    if (who === speaker)
                      expect(size(s.shot)).toBeGreaterThan(size(prev.shot))
                  }
                }
              }
              const listeners = HOST_CHARACTERS.filter((w) => w !== speaker)
              for (const who of listeners)
                for (const s of f[who]) expect(s.shot).toBe("long")
              if (speaker !== null) {
                // The listener steps aside exactly while the speaker is close,
                // and only where the two share one area.
                const spoken = f[speaker]
                for (const who of listeners)
                  expect(f[who].map((s) => [s.atMs, s.opacity])).toEqual(
                    spoken.map((s) => [
                      s.atMs,
                      shared && s.shot === "close-up" ? 0 : undefined,
                    ])
                  )
              } else
                for (const who of HOST_CHARACTERS)
                  expect(f[who].map((s) => s.opacity)).toEqual([undefined])
              if (speaker !== null) {
                const first = f[speaker][0]?.shot
                const wide =
                  before.length === 0 || before.at(-1)?.kind === "shows"
                expect(first).toBe(wide ? "long" : "medium")
                // A question keeps the listener in view to react to it.
                if (asks)
                  for (const who of listeners)
                    for (const st of f[who]) expect(st.opacity).toBeUndefined()
              }
            })
})

describe("framedBeats: each framing carries its own words (HFR1, HN1's split)", () => {
  const words = Array.from({ length: 30 }, (_, k) => ({
    startMs: k * 500,
    endMs: k * 500 + 400,
  }))
  const hears = words.map((w) => ({ ...w }))
  const scenes = [talk("mochi", SHORT), talk("tin-owlet", 15_000)]
  const f = castFraming(scenes, "always")[1]
  if (f === undefined) throw new Error("no framing")

  it("a long line's speaker steps in, its words split across the steps, each once", () => {
    const beats = framedBeats(f["tin-owlet"], { speaking: true, words })
    expect(beats.map((b) => b.shot)).toEqual(["medium", "close-up"])
    expect(beats.flatMap((b) => b.words ?? [])).toEqual(words)
    for (const [i, b] of beats.entries())
      for (const w of b.words ?? []) {
        expect(w.startMs).toBeGreaterThanOrEqual(i === 0 ? 0 : b.atMs)
        const next = beats[i + 1]
        if (next !== undefined) expect(w.startMs).toBeLessThan(next.atMs)
      }
  })

  it("the listener's hearing splits the same way, and it steps aside in the close-up", () => {
    const beats = framedBeats(f.mochi, { speaking: false, hears })
    expect(beats.map((b) => b.opacity)).toEqual([undefined, 0])
    expect(beats.flatMap((b) => b.hears ?? [])).toEqual(hears)
  })

  it("a first step whose window holds no word takes the first word after it", () => {
    const late = words.slice(-4)
    const beats = framedBeats(f["tin-owlet"], { speaking: true, words: late })
    expect(beats[0]?.words).toEqual(late.slice(0, 1))
    expect(beats[1]?.words).toEqual(late)
  })

  it("a step whose window holds no word keeps the last word before it", () => {
    const early = words.slice(0, 4)
    const beats = framedBeats(f["tin-owlet"], { speaking: true, words: early })
    expect(beats[0]?.words).toEqual(early)
    expect(beats[1]?.words).toEqual(early.slice(-1))
  })
})

describe("framedScene: a cut list's scene as castFraming reads it", () => {
  const shot: CutShot = {
    id: "t1",
    picture: { kind: "card" },
    durationMs: 9000,
    voiceInMs: 200,
    overrides: {},
    burnIns: [],
    idea: { origin: "agent" },
  }
  it("a picture or a card shows; talk shares one area only in the cards layout", () => {
    expect(
      framedScene(
        { ...shot, burnIns: [{ kind: "chart", params: {} }] },
        "mochi",
        false
      )
    ).toEqual({ kind: "shows", card: true })
    expect(framedScene({ ...shot, layout: "cards" }, "mochi", true)).toEqual(
      talk("mochi", 9000, true, true)
    )
    expect(
      framedScene({ ...shot, layout: "sideline-talk" }, null, false)
    ).toEqual(talk(null, 9000, false, false))
    // A scene naming no layout is drawn in its series' default, the cards.
    expect(framedScene(shot, "tin-owlet", false)).toEqual(
      talk("tin-owlet", 9000, false, true)
    )
    expect(
      framedScene(
        { ...shot, picture: { kind: "still", source: "a.png" } },
        "mochi",
        false
      )
    ).toEqual({ kind: "shows", card: false })
    // A walk of the app is what a guide's viewer acts on, as a card is (C2742).
    expect(
      framedScene(
        {
          ...shot,
          picture: {
            kind: "composition",
            ref: "screen-zoom",
            variables: {},
            files: [],
          },
        },
        "mochi",
        false
      )
    ).toEqual({ kind: "shows", card: true })
  })
})

describe("castFraming in a guide: the cast in the opening and the questions only (C2673)", () => {
  const talk = (asks: boolean): FramedScene => ({
    kind: "talk",
    speaker: "tin-owlet",
    asks,
    durationMs: 3000,
    shared: true,
  })
  const SHOWN: FramedScene = { kind: "shows", card: true }
  const FOOTAGE: FramedScene = { kind: "shows", card: false }
  const scenes = [
    talk(false),
    talk(true),
    SHOWN,
    talk(false),
    talk(true),
    SHOWN,
    talk(false),
  ]
  const seen = (f: CastFraming): boolean =>
    [...f.mochi, ...f["tin-owlet"]].some((x) => x.opacity !== 0)

  it("is there in the opening and in a question, gone at every shown scene and other line", () => {
    expect(castFraming(scenes, "guide").map(seen)).toEqual([
      true,
      true,
      false,
      false,
      true,
      false,
      false,
    ])
  })

  it("frames each scene as an essay would, so only whether it is drawn changes", () => {
    const strip = (f: CastFraming): CastFraming => ({
      mochi: f.mochi.map(({ opacity: _, ...x }) => x),
      "tin-owlet": f["tin-owlet"].map(({ opacity: _, ...x }) => x),
    })
    expect(castFraming(scenes, "guide").map(strip)).toEqual(
      castFraming(scenes, "always").map(strip)
    )
    expect(castFraming(scenes, "always").every(seen)).toBe(true)
  })

  it("keeps footage or a picture in the opening, which runs to the first card, and the whole of a guide with no card", () => {
    expect(
      castFraming(
        [FOOTAGE, talk(false), SHOWN, FOOTAGE, talk(false)],
        "guide"
      ).map(seen)
    ).toEqual([true, true, false, false, false])
    expect(
      castFraming([talk(false), FOOTAGE, talk(false)], "guide").every(seen)
    ).toBe(true)
  })
})
