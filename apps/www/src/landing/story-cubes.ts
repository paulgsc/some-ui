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
      let playing: HTMLVideoElement | null = null
      const stopVideo = (): void => {
        if (playing === null) return
        playing.pause()
        if (playing.readyState > 0) playing.currentTime = 0
        playing = null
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
        }
        status.textContent = `Step ${String(at + 1)} of ${String(faces.length)}`
      }
      const landed = (at: number): void => {
        stopVideo()
        caption(at)
        const video = faces[at]?.querySelector<HTMLVideoElement>(
          "video[data-story-recording]"
        )
        const src = video?.dataset["source"]
        if (video == null || src === undefined || page.hidden) return
        if (!video.hasAttribute("src")) video.src = src
        video.muted = true
        playing = video
        void video.play().catch(() => {
          // Ignored: the poster and story captions remain usable.
        })
      }
      const controller = mountDeckController(cube, {
        count: faces.length,
        keyTargets: [pagination],
        draw,
        landed,
      })
      const background = (): void => {
        if (page.hidden) stopVideo()
      }
      page.addEventListener("visibilitychange", background)
      const observer =
        typeof IntersectionObserver === "undefined"
          ? null
          : new IntersectionObserver((entries) => {
              if (entries.some((entry) => !entry.isIntersecting)) stopVideo()
            })
      observer?.observe(cube)
      for (const [index, dot] of dots.entries())
        dot.addEventListener("click", () => controller.goTo(index))
      caption(0)
      detach.push(() => {
        controller.dispose()
        observer?.disconnect()
        page.removeEventListener("visibilitychange", background)
        stopVideo()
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
