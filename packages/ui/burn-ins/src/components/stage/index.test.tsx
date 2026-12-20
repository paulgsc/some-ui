import type { JSX } from "react"
import { BurnInStage } from "@burn-ins/components/stage"
import { unitsOf } from "@burn-ins/components/stage/units"
import { frameAt as burnInAt, prepare } from "@burn-ins/lib/burn-in"
import { byChars } from "@burn-ins/lib/captions/__tests__/word"
import { frameAt } from "@burn-ins/lib/captions/frame"
import { THEMES } from "@burn-ins/lib/captions/theme"
import { groupCaptions } from "@burn-ins/lib/captions/timing"
import { ITEM } from "@burn-ins/lib/cards"
import { geometryOf, LANDSCAPE, PORTRAIT } from "@burn-ins/lib/geometry"
import { GAME_CARD_SAMPLES, SAMPLES } from "@burn-ins/lib/samples"
import { TYPING } from "@burn-ins/lib/terminal"
import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"

const captions = groupCaptions(
  [
    {
      words: [
        { text: "third", startMs: 0, endMs: 200 },
        { text: "and", startMs: 250, endMs: 400 },
      ],
    },
  ],
  byChars(40)
)

const SHORT = geometryOf(PORTRAIT)

describe("the stage", () => {
  it("draws the frame it is given: the word being said in the highlight", () => {
    const theme = THEMES.broadcast
    const { container } = render(
      <BurnInStage
        frames={[
          {
            kind: "captions",
            design: "broadcast",
            theme,
            frame: frameAt(captions, theme, SHORT, 300),
          },
        ]}
        geometry={SHORT}
        label="short"
      />
    )
    const words = [...container.querySelectorAll<HTMLElement>(".cap-word")]
    expect(words.map((w) => [w.textContent, w.dataset["state"]])).toEqual([
      ["third", "said"],
      ["and", "now"],
    ])
    expect(words[1]?.style.color).toBe("rgb(76, 201, 240)")
    expect(words[0]?.style.color).toBe("rgb(244, 246, 251)")
  })

  it("redraws a frame whole as listeners leave, with no panel left over from before", () => {
    const g = geometryOf(LANDSCAPE, "ember")
    const p = prepare(
      {
        kind: "reaction",
        design: "auditorium-v1",
        params: {
          fromMs: 0,
          stepMs: 1000,
          retention: [1, 0.85, 0.7],
          house: 20,
        },
      },
      g.frame,
      "ember"
    )
    expect(p.ok).toBe(true)
    if (!p.ok) return
    const stage = (ms: number): JSX.Element => (
      <BurnInStage
        frames={[burnInAt(p.value, ms)]}
        geometry={g}
        label="ember"
      />
    )
    const { container, rerender } = render(stage(0))
    for (const ms of [500, 1500, 2500, 4000]) {
      rerender(stage(ms))
      const f = burnInAt(p.value, ms)
      const want = f.kind === "reaction" ? f.frame.panels.length : -1
      expect(container.querySelectorAll(".bi-panel"), `${ms} ms`).toHaveLength(
        want
      )
    }
  })

  it("draws the outline when asked", () => {
    const { container } = render(
      <BurnInStage frames={[]} geometry={SHORT} outline label="short" />
    )
    expect(container.querySelector(".bi-outline")).not.toBeNull()
  })

  it("draws a card's panel and each of its rows", () => {
    const card = prepare(
      { kind: "card", design: "v1", params: SAMPLES.card },
      PORTRAIT
    )
    if (!card.ok) throw new Error(card.problems.join("; "))
    const { container } = render(
      <BurnInStage
        frames={[burnInAt(card.value, 0)]}
        geometry={SHORT}
        label="short"
      />
    )
    expect(container.querySelectorAll(".bi-panel")).toHaveLength(1)
    const rows = [...container.querySelectorAll(".bi-text > div")].map(
      (r) => r.textContent
    )
    expect(rows[0]).toBe("BUILD JOURNAL · SHORT 7")
    expect(rows.join(" ")).toContain("never for one already up.")
  })

  it("draws a game card's panel, its words and the scenario's icon", () => {
    const card = prepare(
      {
        kind: "game-card",
        design: "gridiron-v1",
        params: GAME_CARD_SAMPLES.scenario,
      },
      PORTRAIT
    )
    if (!card.ok) throw new Error(card.problems.join("; "))
    const { container } = render(
      <BurnInStage
        frames={[burnInAt(card.value, 0)]}
        geometry={SHORT}
        label="short"
      />
    )
    expect(container.querySelectorAll(".bi-panel")).toHaveLength(2)
    const icon = container.querySelector("svg.bi-glyph")
    expect(icon?.getAttribute("stroke")).toBe("#ffd60a")
    expect(icon?.querySelectorAll("path").length).toBeGreaterThan(0)
  })

  it.each([
    { geometry: SHORT, aspect: "1080 / 1920" },
    { geometry: geometryOf(LANDSCAPE), aspect: "1920 / 1080" },
  ])("takes the shape of its frame ($aspect)", ({ geometry, aspect }) => {
    const { container } = render(
      <BurnInStage frames={[]} geometry={geometry} outline label="video" />
    )
    const stage = container.querySelector<HTMLElement>(".bi-stage")
    expect(stage?.style.getPropertyValue("--bi-aspect")).toBe(aspect)
  })

  it.each([
    {
      frame: PORTRAIT,
      left: "5.0000cqw",
      top: "3.7037cqw",
      height: "19.4444cqw",
    },
    {
      frame: LANDSCAPE,
      left: "5.0000cqw",
      top: "2.0833cqw",
      height: "10.9375cqw",
    },
  ])(
    "places a box in units of its frame's width ($frame.width wide)",
    ({ frame, left, top, height }) => {
      // The header: 54 px into the short's 1080, 96 into the video's 1920.
      const { header } = geometryOf(frame).regions
      expect(unitsOf(frame).placed(header)).toEqual({
        left,
        top,
        width: "90.0000cqw",
        height,
      })
      expect(unitsOf(frame).cq(frame.width)).toBe("100.0000cqw")
    }
  )

  it("draws a typed terminal's cursor while its command types, and none once it is typed (terminal-v2)", () => {
    const p = prepare(
      {
        kind: "terminal",
        design: "terminal-v2",
        params: {
          title: "Typed",
          stamp: { sources: ["paulgsc/server@d43c707"], date: "2026-11-24" },
          lines: [{ prompt: "$", keyword: "docker logs", text: " render" }],
        },
      },
      LANDSCAPE
    )
    if (!p.ok) throw new Error(p.problems.join("; "))
    const drawn = (t: number): HTMLElement =>
      render(
        <BurnInStage
          frames={[burnInAt(p.value, t)]}
          geometry={geometryOf(LANDSCAPE)}
          label="video"
        />
      ).container
    const lines = (stage: HTMLElement): ReadonlyArray<string | null> =>
      [...stage.querySelectorAll(".bi-mono")].map((m) => m.textContent)
    // The first character a lead after the line's way in; six typed.
    const typing = drawn(ITEM.leadMs + TYPING.leadMs + 5 * TYPING.charMs)
    expect(lines(typing)).toContain("$ docker")
    expect(typing.querySelector("[data-cursor]")).not.toBeNull()
    const typed = drawn(10_000)
    expect(lines(typed)).toContain("$ docker logs render")
    expect(typed.querySelector("[data-cursor]")).toBeNull()
  })
})
