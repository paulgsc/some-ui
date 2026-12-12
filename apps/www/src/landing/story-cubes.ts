import { mountDeckController } from "./deck-runtime.ts"
import type { DeckView } from "./deck.ts"
import { PORTFOLIO_DESKTOP } from "./portfolio.ts"

/** One independently paged cube per story; each turn uses two adjacent faces. */
export function storyCubes(page: Document = document): void {
  const view = page.defaultView
  if (view === null) return
  const desktop = view.matchMedia(PORTFOLIO_DESKTOP)
  let detach: Array<() => void> = []
  const sync = (): void => {
    for (const dispose of detach) dispose()
    detach = []
    if (desktop.matches) return
    for (const story of page.querySelectorAll<HTMLElement>(
      "[data-portfolio-story]"
    )) {
      const faces = Array.from(
        story.querySelectorAll<HTMLElement>("[data-story-beat]")
      )
      const first = faces.at(0)
      if (first === undefined || faces.length < 2) continue
      const cube = page.createElement("div")
      cube.className = "story-cube"
      cube.setAttribute("role", "group")
      cube.setAttribute(
        "aria-label",
        "Story steps. Swipe, use the arrow keys, or select a step below."
      )
      cube.tabIndex = 0
      first.before(cube)
      cube.append(...faces)
      const pagination = page.createElement("div")
      pagination.className = "story-cube-pagination"
      pagination.setAttribute("role", "group")
      pagination.setAttribute("aria-label", "Choose a story step")
      const dots = faces.map((_, index) => {
        const dot = page.createElement("button")
        dot.type = "button"
        dot.className = "story-cube-dot"
        dot.setAttribute(
          "aria-label",
          `Step ${String(index + 1)} of ${String(faces.length)}`
        )
        return dot
      })
      const status = page.createElement("span")
      status.className = "story-cube-status"
      status.setAttribute("role", "status")
      pagination.append(...dots, status)
      cube.after(pagination)
      let current = 0
      let recording: HTMLVideoElement | null = null
      let inView = typeof IntersectionObserver === "undefined"
      const pauseVideo = (): void => {
        if (recording !== null && !recording.paused) recording.pause()
      }
      const forgetVideo = (): void => {
        pauseVideo()
        if (recording !== null && recording.readyState > 0)
          recording.currentTime = 0
        recording = null
      }
      const syncVideo = (replay = false): void => {
        const video = recording
        const source = video?.dataset["source"]
        if (video === null || source === undefined) return
        if (replay && video.readyState > 0) video.currentTime = 0
        if (page.hidden || !inView) {
          pauseVideo()
          return
        }
        if (!video.hasAttribute("src")) video.src = source
        if (!video.paused || (video.ended && !replay)) return
        video.muted = true
        void video.play().catch(() => {
          // Ignored: a blocked play keeps the poster and the step dot can retry.
        })
      }
      const draw = (rendered: DeckView): void => {
        for (const [index, face] of faces.entries()) {
          face.dataset["cubeFace"] =
            index === rendered.at
              ? "active"
              : index === rendered.incoming
                ? "incoming"
                : "rest"
          const accessible = index === rendered.at
          face.inert = !accessible
          if (accessible) face.removeAttribute("aria-hidden")
          else face.setAttribute("aria-hidden", "true")
        }
        cube.style.setProperty(
          "--cube-angle",
          `${String(rendered.progress * 90)}deg`
        )
        cube.style.setProperty(
          "--cube-offset",
          `${String(rendered.side * 90)}deg`
        )
      }
      const caption = (at: number): void => {
        for (const [index, dot] of dots.entries()) {
          if (index === at) dot.setAttribute("aria-current", "step")
          else dot.removeAttribute("aria-current")
          const label = `Step ${String(index + 1)} of ${String(faces.length)}`
          dot.setAttribute(
            "aria-label",
            index === at && recording !== null
              ? `${label}: replay recording`
              : label
          )
        }
        status.textContent = `Step ${String(at + 1)} of ${String(faces.length)}`
      }
      const landed = (at: number): void => {
        forgetVideo()
        current = at
        recording =
          faces[at]?.querySelector<HTMLVideoElement>(
            "video[data-story-recording]"
          ) ?? null
        caption(at)
        syncVideo()
      }
      const controller = mountDeckController(cube, {
        count: faces.length,
        keyTargets: [pagination],
        draw,
        landed,
      })
      const background = (): void => syncVideo()
      page.addEventListener("visibilitychange", background)
      const observer =
        typeof IntersectionObserver === "undefined"
          ? null
          : new IntersectionObserver((entries) => {
              const latest = entries.at(-1)
              if (latest === undefined) return
              inView = latest.isIntersecting
              syncVideo()
            })
      observer?.observe(cube)
      for (const [index, dot] of dots.entries())
        dot.addEventListener("click", () => {
          const replay = current === index
          controller.goTo(index)
          if (replay && current === index) syncVideo(true)
        })
      landed(0)
      detach.push(() => {
        controller.dispose()
        observer?.disconnect()
        page.removeEventListener("visibilitychange", background)
        forgetVideo()
        for (const face of faces) {
          delete face.dataset["cubeFace"]
          face.inert = false
          face.removeAttribute("aria-hidden")
        }
        cube.replaceWith(...faces)
        pagination.remove()
      })
    }
  }
  desktop.addEventListener("change", sync)
  sync()
}
