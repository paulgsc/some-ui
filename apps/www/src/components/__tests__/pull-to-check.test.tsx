/**
 * @vitest-environment jsdom
 *
 * A pull's check says its wait over the screen with Not now (WT1, #3972's
 * row 25); its outcome is a plain notice.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { pullWords } from "@/lib/pull-refresh"
import { PullIndicator } from "@/components/pull-to-check"

afterEach(() => {
  cleanup()
})

describe("PullIndicator", () => {
  it("says it is checking, with Not now that stops waiting", () => {
    const letGo = vi.fn()
    const phase = { kind: "checking", pull: 1, shown: true } as const
    render(<PullIndicator phase={phase} letGo={letGo} />)
    expect(screen.getByRole("status").textContent).toContain(
      pullWords(phase) ?? ""
    )
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(letGo).toHaveBeenCalledOnce()
  })

  it("says the outcome with no way out to offer", () => {
    render(
      <PullIndicator
        phase={{ kind: "done", pull: 1, at: 0 }}
        when={() => "9:00"}
        letGo={vi.fn()}
      />
    )
    expect(screen.queryByRole("button", { name: "Not now" })).toBeNull()
  })
})
