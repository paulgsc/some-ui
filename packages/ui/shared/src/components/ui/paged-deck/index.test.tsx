/**
 * `PagedDeck` (GES5): the page is the caller's, a swipe and the visible
 * controls ask for the same turn, never past either end, and nothing turns
 * while the page is held. jsdom's touches prove the wiring, not a phone's
 * (CK7, #2386).
 */
import type { JSX } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { PagedDeck } from "."

function swipe(on: Element, dx: number): void {
  const at = (x: number): { touches: Array<Partial<Touch>> } => ({
    touches: [{ clientX: x, clientY: 100, identifier: 0 }],
  })
  fireEvent.touchStart(on, at(200))
  fireEvent.touchMove(on, at(200 + dx / 2))
  fireEvent.touchMove(on, at(200 + dx))
  fireEvent.touchEnd(on, { touches: [] })
}

/** A finger down and up on `on`, then the click it ends in. */
function tap(on: Element): void {
  fireEvent.touchStart(on, {
    touches: [{ clientX: 10, clientY: 10, identifier: 0 }],
  })
  fireEvent.touchEnd(on, { touches: [] })
  fireEvent.click(on)
}

const deck = (
  page: number,
  onPage: (to: number) => void,
  held = false
): JSX.Element => (
  <PagedDeck
    page={page}
    pageCount={3}
    onPage={onPage}
    label="cards"
    held={held}
  >
    <p data-testid="card">card {page + 1}</p>
  </PagedDeck>
)

/** The page's own box. */
function pageBox(): Element {
  const box = screen.getByTestId("card").parentElement
  if (box === null) throw new Error("no page box")
  return box
}

describe("PagedDeck (GES5)", () => {
  it("shows the caller's page and asks for the next by swipe or by Next", () => {
    const onPage = vi.fn()
    render(deck(1, onPage))
    expect(screen.getByTestId("card").textContent).toBe("card 2")
    swipe(pageBox(), -90)
    // A click with no touch before it (TalkBack, a keyboard) still turns.
    fireEvent.click(screen.getByRole("button", { name: "Next page of cards" }))
    tap(screen.getByRole("button", { name: "Previous page of cards" }))
    expect(onPage.mock.calls).toEqual([[2], [2], [0]])
  })

  it("turns on a swipe anywhere on the deck, not only the page's box", () => {
    const onPage = vi.fn()
    render(
      <PagedDeck
        page={1}
        pageCount={3}
        onPage={onPage}
        label="cards"
        lead={<h1>the deck heading</h1>}
      >
        <p data-testid="card">card 2</p>
      </PagedDeck>
    )
    const heading = screen.getByRole("heading", { name: "the deck heading" })
    swipe(heading, -90)
    // The surface itself: the space around the page, down to the controls.
    const surface = pageBox().parentElement
    if (surface === null) throw new Error("no surface")
    swipe(surface, 90)
    expect(onPage.mock.calls).toEqual([[2], [0]])
  })

  it("leaves Prev and Next to taps: a swipe on them turns nothing", () => {
    const onPage = vi.fn()
    render(deck(1, onPage))
    swipe(screen.getByRole("button", { name: "Next page of cards" }), -90)
    expect(onPage).not.toHaveBeenCalled()
  })

  it("asks for nothing past either end", () => {
    const onPage = vi.fn()
    const { rerender } = render(deck(0, onPage))
    swipe(pageBox(), 90)
    rerender(deck(2, onPage))
    swipe(pageBox(), -90)
    expect(onPage).not.toHaveBeenCalled()
  })

  it("turns nothing while the page is held", () => {
    const onPage = vi.fn()
    render(deck(1, onPage, true))
    swipe(pageBox(), -90)
    fireEvent.click(screen.getByRole("button", { name: "Next page of cards" }))
    expect(onPage).not.toHaveBeenCalled()
  })
})
