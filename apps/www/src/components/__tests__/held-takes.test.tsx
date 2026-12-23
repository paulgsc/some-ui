/**
 * @vitest-environment jsdom
 *
 * What is said of a take held (FP1), and its buttons.
 */
import { NoticeLayer, RoomPagesProvider } from "@some-ui/shared"
import type { HeldTakes } from "@some-ui/voice-capture"
import { createHeldTakes } from "@some-ui/voice-capture"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { HELD_TAKES as W } from "@/lib/held-takes-words"
import { HeldTakesNotice } from "@/components/held-takes"

afterEach(cleanup)

const press = (name: string): void => {
  fireEvent.click(screen.getByRole("button", { name }))
}

function shown(held: HeldTakes): ReturnType<typeof vi.fn> {
  const open = vi.fn()
  render(
    <RoomPagesProvider open={open}>
      <NoticeLayer>
        <HeldTakesNotice held={held} />
      </NoticeLayer>
    </RoomPagesProvider>
  )
  return open
}

describe("FP1: a take held is said until the person chooses", () => {
  it("offers to keep it and the way to make room, and says when more wait", () => {
    const held = createHeldTakes()
    const answers: Array<(outcome: "kept" | "full") => void> = []
    const open = shown(held)
    expect(screen.queryByRole("status")).toBeNull()
    act(() => held.hold("full", (done) => answers.push(done)))
    act(() => held.hold("full", () => undefined))
    expect(screen.getByText(W.said.full(true))).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull()
    press("Open what fills this phone")
    expect(open).toHaveBeenCalledWith("phoneStorage")

    press(W.keep)
    expect(
      screen.getByRole("button", { name: W.keeping }).hasAttribute("disabled")
    ).toBe(true)
    expect(screen.queryByRole("button", { name: W.throwAway })).toBeNull()
    act(() => answers[0]?.("full"))
    press(W.keep)
    act(() => answers[1]?.("kept"))
    expect(screen.getByText(W.said.full(false))).toBeTruthy()
  })

  it("throws one away only on a second tap", () => {
    const held = createHeldTakes()
    shown(held)
    act(() => held.hold("failed", () => undefined))
    press(W.throwAway)
    expect(held.getSnapshot()).toHaveLength(1)
    press(W.throwAwaySure)
    expect(held.getSnapshot()).toEqual([])
    expect(screen.queryByRole("status")).toBeNull()
  })
})
