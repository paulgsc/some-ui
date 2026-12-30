/**
 * What `Notice` owns that jsdom can see: it says its words on the plane, out
 * of the screen it was rendered in; a dismissible one stays closed until it
 * is said anew; its action calls back; its role follows its tone.
 */
import type { JSX } from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { Notice, NoticeLayer } from "."

describe("Notice", () => {
  it("speaks on its layer's plane, not where it is rendered", () => {
    const { container } = render(
      <NoticeLayer>
        <section aria-label="screen">
          <Notice role="alert">Not saved</Notice>
        </section>
      </NoticeLayer>
    )
    expect(
      screen.getByRole("alert").closest("[data-notice-plane]")
    ).not.toBeNull()
    expect(container.querySelector("section")?.textContent).toBe("")
  })

  it("makes a plane at the top of the page under no layer", () => {
    render(<Notice>Saved</Notice>)
    expect(
      screen.getByRole("status").closest("[data-notice-plane]")?.parentElement
    ).toBe(document.body)
  })

  it("stays closed for its key, and says a new key again", () => {
    const { rerender } = render(
      <Notice key="first" dismissible>
        First
      </Notice>
    )
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(screen.queryByText("First")).toBeNull()
    rerender(
      <Notice key="first" dismissible>
        First
      </Notice>
    )
    expect(screen.queryByText("First")).toBeNull()
    rerender(
      <Notice key="second" dismissible>
        Second
      </Notice>
    )
    screen.getByText("Second")
  })

  it("calls its onDismiss and its action back", () => {
    const onDismiss = vi.fn()
    const onClick = vi.fn()
    render(
      <Notice onDismiss={onDismiss} action={{ label: "Again", onClick }}>
        Not read
      </Notice>
    )
    fireEvent.click(screen.getByRole("button", { name: "Again" }))
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it("is an alert in danger and a status otherwise, unless told", () => {
    render(
      <>
        <Notice tone="danger">Refused</Notice>
        <Notice tone="warning">Typo?</Notice>
        <Notice tone="danger" role="status">
          Counting
        </Notice>
      </>
    )
    expect(screen.getByRole("alert").textContent).toBe("Refused")
    expect(screen.getAllByRole("status").map((n) => n.textContent)).toEqual([
      "Typo?",
      "Counting",
    ])
  })
})

describe("NP1: a passing notice goes by itself (#4645)", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  const wait = (ms: number): void =>
    act(() => {
      vi.advanceTimersByTime(ms)
    })

  it("after five seconds, as if closed, though its screen is drawn again meanwhile", () => {
    const [first, last] = [vi.fn(), vi.fn()]
    const { rerender } = render(
      <Notice passing onDismiss={first}>
        Kept
      </Notice>
    )
    wait(3_000)
    rerender(
      <Notice passing onDismiss={last}>
        Kept
      </Notice>
    )
    wait(1_999)
    screen.getByText("Kept")
    wait(1)
    expect(screen.queryByText("Kept")).toBeNull()
    expect(first).not.toHaveBeenCalled()
    expect(last).toHaveBeenCalledTimes(1)
  })

  it("once, whether closed before then or left with its screen, and anew when shown again", () => {
    const onDismiss = vi.fn()
    const kept = (key: string): JSX.Element => (
      <Notice key={key} passing dismissible onDismiss={onDismiss}>
        Kept
      </Notice>
    )
    const { rerender, unmount } = render(kept("1"))
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    wait(10_000)
    expect(onDismiss).toHaveBeenCalledTimes(1)
    rerender(kept("2"))
    wait(4_000)
    rerender(kept("3"))
    wait(4_000)
    screen.getByText("Kept")
    unmount()
    wait(10_000)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it("never from under someone on its close button, till they leave it", () => {
    render(
      <Notice passing dismissible>
        Kept
      </Notice>
    )
    const close = screen.getByRole("button", { name: "Dismiss" })
    close.focus()
    wait(7_000)
    screen.getByText("Kept")
    close.blur()
    wait(3_000)
    expect(screen.queryByText("Kept")).toBeNull()
  })

  it("counts only the time its page is in front of me, whole once I'm back", () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false)
    const turn = (isHidden: boolean): void => {
      hidden.mockReturnValue(isHidden)
      fireEvent(document, new Event("visibilitychange"))
    }
    render(<Notice passing>Moved</Notice>)
    wait(3_000)
    turn(true)
    wait(600_000)
    screen.getByText("Moved")
    turn(false)
    wait(4_999)
    screen.getByText("Moved")
    wait(1)
    expect(screen.queryByText("Moved")).toBeNull()
    hidden.mockReturnValue(true)
    render(<Notice passing>Shown away</Notice>)
    wait(60_000)
    screen.getByText("Shown away")
    turn(false)
    wait(5_000)
    expect(screen.queryByText("Shown away")).toBeNull()
    hidden.mockRestore()
  })

  it("says nothing more once closed, as its page goes and comes back", () => {
    const onDismiss = vi.fn()
    render(
      <Notice passing dismissible onDismiss={onDismiss}>
        Kept
      </Notice>
    )
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    fireEvent(document, new Event("visibilitychange"))
    wait(10_000)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it("and no other does", () => {
    render(<Notice dismissible>Not kept</Notice>)
    wait(60_000)
    screen.getByText("Not kept")
  })
})
