/**
 * What `WaitingNotice` owns: it says the wait on the plane as a status, offers
 * the way out when the wait has one and only then, and says nothing for no
 * wait.
 */
import { briefWait, waiting } from "@some-ui/intent-kit"
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { WaitingNotice } from "."

describe("WaitingNotice", () => {
  it("says the wait and lets go through its way out", () => {
    const letGo = vi.fn()
    render(<WaitingNotice waiting={waiting("Asking Android…", letGo)} />)
    expect(screen.getByRole("status").textContent).toContain("Asking Android…")
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(letGo).toHaveBeenCalledOnce()
  })

  it("takes the surface's own label for the way out", () => {
    render(
      <WaitingNotice
        waiting={waiting("Sharing…", vi.fn())}
        letGoLabel="Stop waiting"
      />
    )
    expect(screen.getByRole("button", { name: "Stop waiting" })).not.toBeNull()
  })

  it("draws the wait the surface's own way, keeping its way out", () => {
    const letGo = vi.fn()
    render(
      <WaitingNotice waiting={waiting("Checking again…", letGo)}>
        <span data-drawn="">Checking again…</span>
      </WaitingNotice>
    )
    expect(document.querySelector("[data-drawn]")).not.toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(letGo).toHaveBeenCalledOnce()
  })

  it("offers no button for a brief wait", () => {
    render(
      <WaitingNotice waiting={briefWait("Keeping your choice…", 10_000)} />
    )
    expect(screen.getByRole("status").textContent).toContain(
      "Keeping your choice…"
    )
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("says nothing while nothing waits", () => {
    render(<WaitingNotice waiting={null} />)
    expect(screen.queryByRole("status")).toBeNull()
  })
})
