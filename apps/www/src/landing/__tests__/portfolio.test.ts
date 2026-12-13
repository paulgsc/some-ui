/**
 * @vitest-environment jsdom
 */
import type { Mock } from "vitest"
import { afterEach, describe, expect, it, vi } from "vitest"

import { portfolio } from "@/landing/portfolio"

const PANEL = "[data-portfolio-stage] > :not([hidden])"
function mount({
  wide = true,
  reduced = false,
  stories = false,
  recording = false,
} = {}): {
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
      <button data-portfolio-section="investigations">Investigations</button>
      <button data-portfolio-rotate>Pause</button>
    </div>
    <main>
      <section data-original>
        ${
          stories
            ? `
        <article data-portfolio-item="work" data-portfolio-story>
          <h3>Essay story</h3>
          <section data-story-beat>Queue</section>
          <section data-story-beat>Failed run</section>
          <section data-story-beat>Recovery</section>
          ${recording ? '<section data-story-beat><video data-story-recording data-source="/recording.mp4" muted></video></section>' : ""}
        </article>
        <article data-portfolio-item="work" data-portfolio-story>
          <h3>Server story</h3>
          <section data-story-beat>Refusals</section>
        </article>`
            : ""
        }
        <article data-portfolio-item="work"><h3 data-portfolio-title>Rust</h3></article>
        <article data-portfolio-item="work"><h3 data-portfolio-title>Android</h3><a data-demo href="/demo.mp4">Play</a></article>
      </section>
      <section data-portfolio-item="experience"><h2 data-portfolio-title>Experience</h2></section>
      <section data-portfolio-item="investigations">
        <h2>Dark mode</h2>
        <section id="dark-overview" data-investigation-pane="Overview">Plain summary</section>
        <section id="dark-evidence" data-investigation-pane="Evidence">Screenshots</section>
        <section id="dark-technical" data-investigation-pane="Technical notes">Callback timing</section>
      </section>
      <section data-portfolio-item="investigations">
        <h2>CPU</h2>
        <section id="cpu-overview" data-investigation-pane="Overview">Server summary</section>
        <section id="cpu-evidence" data-investigation-pane="Evidence">Grafana</section>
      </section>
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
  it("resumes a manually requested recording after tab visibility changes without resuming rotation", () => {
    let paused = true
    vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(
      () => paused
    )
    const playClip = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockImplementation(() => {
        paused = false
        return Promise.resolve()
      })
    const pauseClip = vi
      .spyOn(HTMLMediaElement.prototype, "pause")
      .mockImplementation(() => {
        paused = true
      })
    const { click, selected } = mount({
      stories: true,
      reduced: true,
      recording: true,
    })
    const next = `${PANEL} [data-story-move=next]`
    const media = document.querySelector<HTMLVideoElement>(
      "video[data-story-recording]"
    )
    click(next)
    click(next)
    expect(document.querySelector(next)?.textContent).toBe("Watch recording")
    expect(media?.hasAttribute("src")).toBe(false)
    expect(playClip).not.toHaveBeenCalled()
    click(next)
    expect(playClip).toHaveBeenCalledOnce()
    expect(media?.getAttribute("src")).toBe("/recording.mp4")
    expect(media?.hasAttribute("controls")).toBe(false)

    pauseClip.mockClear()
    const hidden = vi.spyOn(document, "hidden", "get")
    hidden.mockReturnValue(true)
    document.dispatchEvent(new Event("visibilitychange"))
    expect(pauseClip).toHaveBeenCalledOnce()
    expect(playClip).toHaveBeenCalledOnce()

    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event("visibilitychange"))
    expect(playClip).toHaveBeenCalledTimes(2)
    expect(selected()).toBe("Essay story")
    expect(
      document.querySelector("[data-portfolio-rotate]")?.textContent
    ).toMatch(/resume/i)
  })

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

  it("opens exactly one nested investigation pane without navigation", () => {
    const { click, desktop, selected } = mount({ reduced: true })
    const visible = (): string | undefined =>
      document.querySelector(`${PANEL} [data-investigation-pane]:not([hidden])`)
        ?.id
    const expanded = (): number =>
      document.querySelectorAll(".portfolio-investigation-links:not([hidden])")
        .length
    const url = location.href
    click('[data-portfolio-section="investigations"]')
    expect(selected()).toBe("Dark mode")
    expect(visible()).toBe("dark-overview")
    expect(expanded()).toBe(1)
    click('[aria-controls="dark-evidence"]')
    expect(visible()).toBe("dark-evidence")
    expect(
      document
        .querySelector('[aria-controls="dark-evidence"]')
        ?.getAttribute("aria-current")
    ).toBe("true")
    click('[aria-controls="dark-technical"]')
    expect(visible()).toBe("dark-technical")
    expect(location.href).toBe(url)
    desktop.matches = false
    desktop.dispatchEvent(new Event("change"))
    expect(
      document.querySelectorAll("[data-investigation-pane][hidden]")
    ).toHaveLength(0)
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

  it("finishes a scenario before moving to the next; pause and resume retain the beat", () => {
    vi.useFakeTimers()
    const { click, desktop, selected } = mount({ stories: true })
    const beat = (): string | null | undefined =>
      document.querySelector(`${PANEL} > [data-story-beat]:not([hidden])`)
        ?.textContent
    expect(selected()).toBe("Essay story")
    expect(beat()).toBe("Queue")
    vi.advanceTimersByTime(8_000)
    expect(beat()).toBe("Failed run")
    click("[data-portfolio-rotate]")
    vi.advanceTimersByTime(24_000)
    expect(beat()).toBe("Failed run")
    click("[data-portfolio-rotate]")
    vi.advanceTimersByTime(8_000)
    expect(beat()).toBe("Recovery")
    vi.advanceTimersByTime(8_000)
    expect(selected()).toBe("Server story")
    desktop.matches = false
    desktop.dispatchEvent(new Event("change"))
    expect(
      document.querySelectorAll("[data-story-beat]:not([hidden])")
    ).toHaveLength(4)
  })

  it("allows reading the scenario in order without rotation", () => {
    vi.useFakeTimers()
    const { click, selected } = mount({ reduced: true, stories: true })
    const beat = (): string | null | undefined =>
      document.querySelector(`${PANEL} > [data-story-beat]:not([hidden])`)
        ?.textContent
    vi.advanceTimersByTime(35_000)
    expect(beat()).toBe("Queue")
    click(`${PANEL} [data-story-move="next"]`)
    expect(beat()).toBe("Failed run")
    click(`${PANEL} [data-story-move="previous"]`)
    expect(beat()).toBe("Queue")
    expect(selected()).toBe("Essay story")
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
