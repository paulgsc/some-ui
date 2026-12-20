import { describe, expect, it } from "vitest"

import { auditoriumAt, drawAuditorium } from "@burn-ins/lib/auditorium"
import { layoutsOfDesign, prepare } from "@burn-ins/lib/burn-in"
import { drawExitQueue, exitQueueAt } from "@burn-ins/lib/exit-queue"
import { alpha, HEAD, type LeaverInput } from "@burn-ins/lib/leavers"
import { REACTION_DESIGNS } from "@burn-ins/lib/reaction"

const area = { x: 1560, y: 190, width: 320, height: 700 }
const input = (retention: Array<number>, house: number): LeaverInput => ({
  stepMs: 1000,
  retention,
  house,
  comments: [],
  causes: [],
  heard: [],
})
const standing = (panels: ReadonlyArray<{ readonly fill: string }>): number =>
  panels.filter((p) => p.fill === alpha(HEAD, 0.95)).length

describe("the sidebar's listeners", () => {
  it("keeps each queued figure standing until its own departure in a large drop", () => {
    const d = drawExitQueue(input([1, 0.9], 20), area)
    expect(d.ok).toBe(true)
    if (!d.ok) return
    // Two leave across the second step: at 1000 ms and at 1500 ms.
    expect(standing(exitQueueAt(d.value, 1400).panels)).toBe(19)
    expect(standing(exitQueueAt(d.value, 2500).panels)).toBe(18)
  })

  it("seats a hall that starts below everyone with those seats already empty", () => {
    const d = drawAuditorium(input([0.5, 0.5, 0.4], 100), area)
    expect(d.ok).toBe(true)
    if (!d.ok) return
    // A person is a head and a body; the first stands 50 from the start.
    expect(standing(auditoriumAt(d.value, 0).panels)).toBe(50)
  })

  it("refuses a curve that rises", () => {
    expect(drawExitQueue(input([0.8, 0.9], 20), area).ok).toBe(false)
    expect(drawAuditorium(input([0.8, 0.9], 100), area).ok).toBe(false)
  })
})

describe("every reaction design", () => {
  it("refuses a curve that rises, in the layout it draws in", () => {
    for (const design of REACTION_DESIGNS) {
      const layout = layoutsOfDesign("reaction", design)[0]
      expect(layout, design).toBeDefined()
      if (layout === undefined) continue
      const params = {
        fromMs: 0,
        stepMs: 1000,
        retention: [0.5, 0.9],
        house: 40,
      }
      const p = prepare(
        { kind: "reaction", design, params },
        { width: 1920, height: 1080 },
        layout
      )
      expect(p.ok, design).toBe(false)
      if (!p.ok) expect(p.problems.join(), design).toMatch("rises")
      const falling = prepare(
        {
          kind: "reaction",
          design,
          params: { ...params, retention: [0.9, 0.5] },
        },
        { width: 1920, height: 1080 },
        layout
      )
      expect(falling.ok, design).toBe(true)
    }
  })
})
