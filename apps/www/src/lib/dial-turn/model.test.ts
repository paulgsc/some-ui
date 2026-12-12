import { describe, expect, it } from "vitest"

import {
  angleAt,
  angleOf,
  bandStart,
  minuteAt,
  minutesOf,
  ringSteps,
  turnBetween,
} from "./model"

const C = { x: 0, y: 0 }

describe("the dial's turn", () => {
  it("reads angles clockwise from twelve", () => {
    expect(angleOf(C, { x: 0, y: -1 })).toBe(0)
    expect(angleOf(C, { x: 1, y: 0 })).toBeCloseTo(Math.PI / 2)
    expect(angleOf(C, { x: -1, y: 0 })).toBeCloseTo((3 * Math.PI) / 2)
  })

  it("turns the short way across twelve, a quarter turn being three hours", () => {
    expect(turnBetween(6.2, 0.1)).toBeCloseTo(0.1 + 2 * Math.PI - 6.2)
    expect(turnBetween(0.1, 6.2)).toBeCloseTo(-(0.1 + 2 * Math.PI - 6.2))
    expect(minutesOf(Math.PI / 2)).toBeCloseTo(180)
  })

  it("finds the minute at an angle within the twelve hours the hand is in", () => {
    const now = 2000
    expect(bandStart(1990, now)).toBe(1280)
    expect(bandStart(1000, now)).toBe(560)
    expect(minuteAt(angleAt(1500), bandStart(1990, now))).toBeCloseTo(1500)
    expect(minuteAt(angleAt(700), bandStart(1000, now))).toBeCloseTo(700)
  })
})

describe("turning a ring of modes (C2207)", () => {
  it("moves a place for each nth of a turn, keeping what is left toward the next", () => {
    // A ring of four: a quarter turn, three hours of the face, is one place.
    expect(ringSteps(180, 4)).toEqual({ steps: 1, rest: 0 })
    expect(ringSteps(200, 4)).toEqual({ steps: 1, rest: 20 })
    expect(ringSteps(170, 4)).toEqual({ steps: 0, rest: 170 })
    expect(ringSteps(-380, 4)).toEqual({ steps: -2, rest: -20 })
    expect(ringSteps(60, 12)).toEqual({ steps: 1, rest: 0 })
  })

  it("moves nothing on a ring of none", () => {
    expect(ringSteps(500, 0)).toEqual({ steps: 0, rest: 0 })
  })
})
