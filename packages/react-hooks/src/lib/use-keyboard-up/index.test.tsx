// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useKeyboardUp } from "./index"

const Harness = (): React.JSX.Element => (
  <>
    <input aria-label="text" />
    <input aria-label="box" type="checkbox" />
    <output>{String(useKeyboardUp())}</output>
  </>
)

const resize = (width: number, height: number): void => {
  Object.assign(window, { innerWidth: width, innerHeight: height })
  fireEvent(window, new Event("resize"))
}
const focus = (label: string): void => {
  act(() => screen.getByLabelText(label).focus())
}
const said = (): string => screen.getByRole("status").textContent

afterEach(cleanup)

describe("useKeyboardUp", () => {
  it("is a field that takes text in a window that lost a keyboard's room", () => {
    resize(360, 800)
    render(<Harness />)
    focus("text")
    expect(said()).toBe("false")
    resize(360, 440)
    expect(said()).toBe("true")
    // Put away, the field still focused.
    resize(360, 800)
    expect(said()).toBe("false")
  })

  it("outlasts the tap that takes the focus, and not much more", () => {
    vi.useFakeTimers()
    resize(360, 800)
    render(<Harness />)
    focus("text")
    resize(360, 440)
    focus("box")
    expect(said()).toBe("true")
    act(() => vi.advanceTimersByTime(700))
    expect(said()).toBe("false")

    focus("text")
    expect(said()).toBe("true")
    focus("box")
    // The keyboard gone, nothing waits for the time.
    resize(360, 800)
    expect(said()).toBe("false")
    vi.useRealTimers()
  })

  it("stays as the phone is turned with it up", () => {
    resize(780, 360)
    render(<Harness />)
    focus("text")
    resize(780, 170)
    expect(said()).toBe("true")
    resize(361, 440)
    expect(said()).toBe("true")
    resize(361, 780)
    expect(said()).toBe("false")
  })

  it("is not the browser's own bar, a turned phone, or a box ticked", () => {
    resize(360, 800)
    render(<Harness />)
    focus("text")
    resize(360, 740)
    expect(said()).toBe("false")
    resize(800, 360)
    expect(said()).toBe("false")
    resize(360, 800)
    focus("box")
    resize(360, 440)
    expect(said()).toBe("false")
  })
})
