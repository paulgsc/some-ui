/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { Mode } from "@/lib/clock/modes"
import { ringOf } from "@/lib/clock/modes"
import { CLOCK_WORDS } from "@/lib/clock/words"
import { RingFace } from "@/components/clock/dial-face"

// The click a turn ends with is told by the time since the turn ended: held
// still here, so a slow runner never lets that click through as a pick.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance"] })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** A pointer event as the phone sends one: jsdom's own carry no position or id. */
function pointer(
  el: Element,
  type: string,
  at: { clientX: number; clientY: number }
): void {
  const e = new MouseEvent(type, { bubbles: true, ...at })
  Object.defineProperty(e, "pointerId", { value: 1 })
  el.dispatchEvent(e)
}

/** A point `r` from the ring's centre, `quarter` quarter turns clockwise from twelve. */
const point = (
  quarter: number,
  r = 100
): { clientX: number; clientY: number } => ({
  clientX: 144 + r * Math.sin((quarter * Math.PI) / 2),
  clientY: 144 - r * Math.cos((quarter * Math.PI) / 2),
})

describe("CLT1: a finger turns the ring of modes, a place each nth of a turn (C2207)", () => {
  const places = ringOf(null)

  const mount = (onPick?: (mode: Mode) => void): ReturnType<typeof vi.fn> => {
    const onTurn = vi.fn()
    render(
      <RingFace
        under={null}
        marked="home"
        placeNow={null}
        onTurn={onTurn}
        onPick={onPick}
        onHub={vi.fn()}
      />
    )
    const ring = screen.getByLabelText(CLOCK_WORDS.dial.ring)
    ring.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 288, 288)
    return onTurn
  }

  it("turning clockwise a place brings the mode before the marked one to the top", () => {
    const onPick = vi.fn()
    const onTurn = mount(onPick)
    const ring = screen.getByLabelText(CLOCK_WORDS.dial.ring)
    const step = 4 / places.length
    act(() => {
      pointer(ring, "pointerdown", point(0))
      pointer(ring, "pointermove", point(step / 2))
      pointer(ring, "pointermove", point(step * 1.05))
      pointer(ring, "pointerup", point(step * 1.05))
    })
    expect(onTurn).toHaveBeenCalledWith(places.at(-1))
    // The click a turn ends with, on a glyph, picks nothing.
    // In the car: a place of the ring other than home.
    const second: Mode = "car"
    fireEvent.click(
      screen.getByRole("button", { name: CLOCK_WORDS.dial.mode(second) })
    )
    expect(onTurn).not.toHaveBeenCalledWith(second)
    // Nor, in the dial, does it keep the task it lands on (C2208).
    expect(onPick).not.toHaveBeenCalled()
  })

  it("a turn of two places, in moves React has not drawn between, lands two places on", () => {
    const onTurn = mount()
    const ring = screen.getByLabelText(CLOCK_WORDS.dial.ring)
    const step = 4 / places.length
    act(() => {
      pointer(ring, "pointerdown", point(0))
      pointer(ring, "pointermove", point(step / 2))
      pointer(ring, "pointermove", point(step * 1.05))
      pointer(ring, "pointermove", point(step * 2.1))
      pointer(ring, "pointerup", point(step * 2.1))
    })
    expect(onTurn).toHaveBeenLastCalledWith(places.at(-2))
  })

  it("a tap on a mode still picks it", () => {
    const onTurn = mount()
    // In the car: a place of the ring other than home.
    const second: Mode = "car"
    fireEvent.click(
      screen.getByRole("button", { name: CLOCK_WORDS.dial.mode(second) })
    )
    expect(onTurn).toHaveBeenCalledWith(second)
  })

  it("a tap goes to the dial's pick, when it has one (C2208)", () => {
    const onPick = vi.fn()
    const onTurn = mount(onPick)
    const second: Mode = "car"
    fireEvent.click(
      screen.getByRole("button", { name: CLOCK_WORDS.dial.mode(second) })
    )
    expect(onPick).toHaveBeenCalledWith(second)
    expect(onTurn).not.toHaveBeenCalled()
  })
})
