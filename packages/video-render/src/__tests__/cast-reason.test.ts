import { HOST_CHARACTERS } from "@some-ui/styles/brand/host"
import { castFramings } from "@video-render/cast-framing"
import { CAST_VOICES, SAID_BY, type CastVoice } from "@video-render/cast-lines"
import {
  BARE_VOICE_POLICY,
  bareVoiceProblems,
  castReasons,
  isCasts,
  movesFor,
  scriptProblems,
  type ReasonedLine,
  type StagedLine,
} from "@video-render/cast-reason"
import type { Shot } from "@video-render/cut-list"
import * as fixtures from "@video-render/testing"
import { scenePictures } from "@video-render/turn-pictures"
import { describe, expect, it } from "vitest"

const line = (
  voice: CastVoice,
  more: Partial<ReasonedLine> = {}
): ReasonedLine => ({ id: "t", voice, asks: false, shows: false, ...more })

const kinds = (lines: ReadonlyArray<ReasonedLine>): ReadonlyArray<string> =>
  castReasons(lines).map((r) => r.kind)

const AT = { x: 0.2, y: 0.4 }

/** Every line there is, by voice, question, what it shows and whether it points. */
const LINES = CAST_VOICES.flatMap((voice) =>
  [false, true].flatMap((asks) =>
    [false, true].flatMap((shows) => [
      line(voice, { asks, shows }),
      line(voice, { asks, shows, point: AT }),
    ])
  )
)

describe("castReasons: a character is on screen for a reason (CRZ1)", () => {
  it("over every script of three lines, introduces each character on its first line alone, shows who speaks in the cast's own scenes, and has nobody but a speaker who points over what is shown", () => {
    const wrong: Array<string> = []
    for (const a of LINES)
      for (const b of LINES)
        for (const c of LINES) {
          const script = [a, b, c]
          const reasons = castReasons(script)
          const introduced = HOST_CHARACTERS.map((who) =>
            script.findIndex((l) => SAID_BY[l.voice] === who)
          )
          for (const [i, reason] of reasons.entries()) {
            const at = script[i]
            if (at === undefined) continue
            const there = Object.keys(
              castFramings([{ reason, voice: at.voice, shared: false }], {
                points: true,
              })[0] ?? {}
            )
            const speaker = SAID_BY[at.voice]
            const ok =
              (reason.kind === "introduce") === introduced.includes(i) &&
              (!isCasts(reason) ||
                (there.length === 2 &&
                  (speaker === null || there.includes(speaker)))) &&
              (!at.shows ||
                reason.kind === "introduce" ||
                there.length ===
                  (at.point === undefined || speaker === null ? 0 : 1))
            if (!ok) wrong.push(JSON.stringify([script, i, reason]))
          }
        }
    expect(wrong).toEqual([])
  })

  it("reads an exchange from who speaks next to whom: the owner's run, the answer to it, and a question put to them", () => {
    expect(
      kinds([
        line("agent"),
        line("owner"),
        line("agent", { shows: true }),
        line("agent"),
        line("agent", { asks: true }),
        line("owner", { shows: true }),
        line("owner"),
        line("owner"),
        line("agent"),
        line("agent"),
      ])
    ).toEqual([
      "introduce",
      "introduce",
      "none",
      "none",
      "exchange",
      "none",
      "exchange",
      "exchange",
      "exchange",
      "none",
    ])
  })
})

describe("scriptProblems: what a script must change before it is voiced", () => {
  const script = (
    ...lines: ReadonlyArray<ReasonedLine>
  ): ReadonlyArray<string> =>
    scriptProblems(lines.map((l, i) => ({ ...l, id: `t${String(i)}` })))
  const shown = { shows: true } as const

  it("has none where every line has the cast, something new or something held", () => {
    expect(
      script(
        line("owner"),
        line("agent"),
        line("agent", shown),
        line("agent"),
        line("agent", { point: AT }),
        line("other"),
        line("owner"),
        line("agent"),
        line("agent", { ...shown, walks: true }),
        line("agent")
      )
    ).toEqual([])
  })

  it("names an introduction that shows something, in any voice of the cast's", () => {
    const why =
      "a character's first line introduces them, so it shows nothing else: move what it shows to another line"
    expect(script(line("copy", shown), line("agent", { point: AT }))).toEqual([
      `t0: ${why}`,
      `t1: ${why}`,
    ])
  })

  it("names an empty screen, whoever says the line, and after the cast had it", () => {
    const why =
      "nothing is on screen while it is said: give it a card, such as its key phrase"
    expect(
      script(
        line("other"),
        line("agent"),
        line("agent"),
        line("owner"),
        line("agent", shown),
        line("owner"),
        line("agent"),
        line("agent")
      )
    ).toEqual([`t0: ${why}`, `t2: ${why}`, `t7: ${why}`])
  })

  it("names a point nobody can make", () => {
    expect(
      script(
        line("agent"),
        line("agent", { point: AT }),
        line("agent", { ...shown, walks: true, point: AT }),
        line("agent", { point: AT }),
        line("other", { ...shown, point: AT })
      )
    ).toEqual([
      "t1: it points, and nothing is on screen to point at",
      "t2: nobody can stand beside a walk of the app: its own taps are marked",
      "t3: nobody can stand beside a walk of the app: its own taps are marked",
      "t4: whoever says it is never on screen, so nobody can point",
    ])
  })
})

const staged = (id: string, more: Partial<StagedLine> = {}): StagedLine => ({
  id,
  reason: { kind: "none" },
  shows: false,
  durationMs: 10_000,
  captioned: false,
  movesMs: 0,
  ...more,
})

describe("bareVoiceProblems: a guide with nothing new to look at", () => {
  const most = BARE_VOICE_POLICY.mostMs

  it("has none while something new comes within the limit", () => {
    expect(
      bareVoiceProblems([
        staged("a", { reason: { kind: "introduce" } }),
        staged("b", { shows: true, durationMs: most / 2 }),
        staged("c", { durationMs: most / 2 }),
        staged("d", { shows: true, durationMs: most }),
        staged("e", { reason: { kind: "point", at: AT }, durationMs: most }),
        staged("f", { durationMs: most * 2, movesMs: most }),
        staged("g", { captioned: true, durationMs: most * 2 }),
      ])
    ).toEqual([])
  })

  it("names a stretch past the limit once, counted from when what is shown stops moving", () => {
    expect(
      bareVoiceProblems([
        staged("a", { shows: true, durationMs: most / 2 }),
        staged("b", { durationMs: most / 2 }),
        staged("c"),
        staged("d"),
        staged("e", { shows: true, durationMs: most + 5000, movesMs: 4000 }),
        staged("f", { durationMs: 9000 }),
      ])
    ).toEqual([
      "a to c: 40 s of the guide over one picture, and 30 s is the most: show something new, or split the line",
      "e: 31 s of the guide over one picture, and 30 s is the most: show something new, or split the line",
    ])
  })
})

describe("movesFor: how long a scene's picture keeps changing", () => {
  const shot = (over: Partial<Shot>): Shot =>
    fixtures.shot("S1", { durationMs: 10_000, ...over })
  const capture = (more: object): Shot["picture"] => ({
    kind: "capture",
    source: "a.mp4",
    inMs: 1000,
    speed: 1,
    cssWidth: 412,
    framing: { mode: "full" },
    taps: [],
    ...more,
  })

  it("is a walk's whole first scene, and none of one that holds it", () => {
    const walk = shot({
      picture: { kind: "composition", ref: "z", variables: {}, files: [] },
    })
    expect([movesFor(walk, true), movesFor(walk, false)]).toEqual([10_000, 0])
  })

  it("is a clip until its last frame, and a still not at all", () => {
    expect(movesFor(shot({ picture: capture({}) }), true)).toBe(10_000)
    expect(movesFor(shot({ picture: capture({ outMs: 4000 }) }), true)).toBe(
      3000
    )
    const still = shot({ picture: { kind: "still", source: "a.png" } })
    expect(movesFor(still, true)).toBe(0)
  })

  it("is none of a clip held on its last frame, however many lines hold it", () => {
    const turns = ["t1", "t2", "t3"]
    const pictures = scenePictures(
      turns.map((turn) => ({ turn, durationMs: 25_000, card: false })),
      [
        {
          turn: "t1",
          picture: { kind: "promo", source: "a.mp4", ms: 5000, once: true },
        },
      ]
    )
    expect(
      turns.map((turn, i) =>
        movesFor(
          shot({
            durationMs: 25_000,
            picture: pictures.get(turn) ?? { kind: "card" },
          }),
          i === 0
        )
      )
    ).toEqual([5000, 0, 0])
  })

  it("is a log until its last line, from where a held one was left", () => {
    const params = {
      lines: [
        { text: "a", atMs: 0 },
        { text: "b", atMs: 12_000 },
      ],
    }
    const log = (fromMs?: number): Shot =>
      shot({
        picture: { kind: "card" },
        burnIns: [
          {
            kind: "terminal",
            params,
            ...(fromMs === undefined ? {} : { fromMs }),
          },
        ],
      })
    expect(movesFor(log(), true)).toBe(10_000)
    expect(movesFor(log(10_000), false)).toBe(2000)
    expect(movesFor(log(20_000), false)).toBe(0)
  })
})
