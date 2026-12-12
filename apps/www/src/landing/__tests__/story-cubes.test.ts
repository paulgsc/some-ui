/**
 * @vitest-environment jsdom
 */
import { afterEach, expect, it, vi } from "vitest"

import { storyCubes } from "@/landing/story-cubes"

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it("pauses a recording out of view, resumes it, and replays from its selected dot", () => {
  document.body.innerHTML = `
    <article data-portfolio-story>
      <section data-story-beat>First</section>
      <section data-story-beat><video data-story-recording data-source="/sample.mp4"></video></section>
    </article>`
  const desktop = Object.assign(new EventTarget(), { matches: false })
  const reduced = Object.assign(new EventTarget(), { matches: true })
  vi.stubGlobal("matchMedia", (query: string) =>
    query.includes("min-width") ? desktop : reduced
  )
  vi.spyOn(document, "hidden", "get").mockReturnValue(false)
  let reveal: (isIntersecting: boolean) => void = () => undefined
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        report: (entries: ReadonlyArray<{ isIntersecting: boolean }>) => void
      ) {
        reveal = (isIntersecting): void => report([{ isIntersecting }])
      }
      observe(): void {}
      disconnect(): void {}
    }
  )
  let paused = true
  const video = document.querySelector("video")!
  Object.defineProperties(video, {
    paused: { get: (): boolean => paused },
    readyState: { get: (): number => 2 },
  })
  const play = vi.spyOn(video, "play").mockImplementation((): Promise<void> => {
    paused = false
    return Promise.resolve()
  })
  const pause = vi.spyOn(video, "pause").mockImplementation(() => {
    paused = true
  })
  storyCubes()
  try {
    const dots = document.querySelectorAll<HTMLButtonElement>(".story-cube-dot")
    reveal(true)
    dots[1]?.click()
    expect(play).toHaveBeenCalledTimes(1)
    expect(video.hasAttribute("controls")).toBe(false)
    video.currentTime = 3
    reveal(false)
    expect(pause).toHaveBeenCalledTimes(1)
    expect(video.currentTime).toBe(3)
    reveal(true)
    expect(play).toHaveBeenCalledTimes(2)
    expect(video.currentTime).toBe(3)
    expect(dots[1]?.getAttribute("aria-label")).toMatch(/replay recording/)
    dots[1]?.click()
    expect(video.currentTime).toBe(0)
    dots[0]?.click()
    expect(pause).toHaveBeenCalledTimes(2)
    reveal(false)
    reveal(true)
    expect(play).toHaveBeenCalledTimes(2)
  } finally {
    desktop.matches = true
    desktop.dispatchEvent(new Event("change"))
  }
})
