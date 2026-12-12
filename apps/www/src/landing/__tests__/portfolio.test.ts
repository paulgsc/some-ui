/**
 * @vitest-environment jsdom
 */
import type { Mock } from "vitest"
import { afterEach, describe, expect, it, vi } from "vitest"

import { portfolio } from "@/landing/portfolio"

const PANEL = "[data-portfolio-stage] > :not([hidden])"
function mount({ wide = true, reduced = false } = {}): {
  desktop: EventTarget & { matches: boolean }
  play: Mock<() => null>
  selected: () => string | null | undefined
  click: (selector: string) => void
} {
  document.documentElement.classList.remove("portfolio-desktop")
  document.body.innerHTML = `
    <div data-portfolio-bar hidden>
      <button data-portfolio-section="work">Work</button>
      <button data-portfolio-section="experience">Experience</button>
      <button data-portfolio-rotate>Pause</button>
    </div>
    <main>
      <section data-original>
        <article data-portfolio-item="work"><h3 data-portfolio-title>Rust</h3></article>
        <article data-portfolio-item="work"><h3 data-portfolio-title>Android</h3><a data-demo href="/demo.mp4">Play</a></article>
      </section>
      <section data-portfolio-item="experience"><h2 data-portfolio-title>Experience</h2></section>
      <div data-portfolio-workspace hidden>
        <div data-portfolio-items></div>
        <div data-portfolio-stage></div>
      </div>
    </main>`
  vi.spyOn(document, "hidden", "get").mockReturnValue(false)
  const desktop = Object.assign(new EventTarget(), { matches: wide })
  const motion = Object.assign(new EventTarget(), { matches: reduced })
  vi.stubGlobal("matchMedia", (query: string) =>
    query.includes("min-width") ? desktop : motion
  )
  const play = vi.fn(() => null)
  portfolio(play)
  const selected = (): string | null | undefined =>
    document.querySelector(PANEL)?.querySelector("h3, h2")?.textContent
  const click = (selector: string): void => {
    document.querySelector<HTMLButtonElement>(selector)?.click()
  }
  return { desktop, play, selected, click }
}

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("desktop portfolio workspace", () => {
  it("opens one article, advances it on time, and stops cycling after a manual pick", () => {
    vi.useFakeTimers()
    const { click, play, selected } = mount()
    expect(selected()).toBe("Rust")
    expect(document.querySelectorAll(PANEL)).toHaveLength(1)
    vi.advanceTimersByTime(10_000)
    expect(selected()).toBe("Android")
    expect(play).toHaveBeenCalledWith(expect.any(HTMLAnchorElement), "auto")
    click(".portfolio-item")
    expect(selected()).toBe("Rust")
    vi.advanceTimersByTime(35_000)
    expect(selected()).toBe("Rust")
    click("[data-portfolio-rotate]")
    vi.advanceTimersByTime(10_000)
    expect(selected()).toBe("Android")
  })

  it("switches section without moving focus and returns the same articles to the document on resize", () => {
    const { click, desktop, selected } = mount({ reduced: true })
    click('[data-portfolio-section="experience"]')
    expect(selected()).toBe("Experience")
    expect(document.querySelector("[data-portfolio-rotate]")).toHaveProperty(
      "disabled",
      true
    )
    desktop.matches = false
    desktop.dispatchEvent(new Event("change"))
    expect(document.querySelector("[data-portfolio-workspace]")).toHaveProperty(
      "hidden",
      true
    )
    expect(
      document.querySelectorAll("[data-original] > article:not([hidden])")
    ).toHaveLength(2)
    expect(document.querySelector(PANEL)).toBeNull()
  })

  it("does not rotate or autoplay by default under reduced motion", () => {
    vi.useFakeTimers()
    const { click, play, selected } = mount({ reduced: true })
    vi.advanceTimersByTime(35_000)
    expect(selected()).toBe("Rust")
    click(".portfolio-item-heading:nth-child(2) button")
    expect(selected()).toBe("Android")
    expect(play).not.toHaveBeenCalled()
  })
})
