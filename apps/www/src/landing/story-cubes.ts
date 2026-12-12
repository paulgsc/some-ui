import { createPager } from "@some-ui/shared"
import type { Turn } from "@some-ui/shared"

import { PORTFOLIO_DESKTOP, PORTFOLIO_REDUCED_MOTION } from "./portfolio.ts"

/** One independently paged cube per story; each turn uses two adjacent faces. */
export function storyCubes(page: Document = document): void {
  const view = page.defaultView
  if (view === null) return
  const desktop = view.matchMedia(PORTFOLIO_DESKTOP)
  const reduced = view.matchMedia(PORTFOLIO_REDUCED_MOTION)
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
        "Story steps. Swipe left or right, or use the step buttons."
      )
      first.before(cube)
      cube.append(...faces)
      const nav = page.createElement("div")
      nav.className = "story-cube-nav"
      const previous = page.createElement("button")
      const next = page.createElement("button")
      const status = page.createElement("span")
      previous.type = next.type = "button"
      previous.textContent = "Previous"
      status.setAttribute("role", "status")
      nav.append(previous, status, next)
      cube.after(nav)
      let at = 0
      let timer: number | undefined
      let playing: HTMLVideoElement | null = null
      const stopVideo = (): void => {
        if (playing === null) return
        playing.pause()
        if (playing.readyState > 0) playing.currentTime = 0
        playing = null
      }
      const settle = (): void => {
        view.clearTimeout(timer)
        for (const [index, face] of faces.entries()) {
          face.dataset["cubeFace"] = index === at ? "active" : "rest"
          face.inert = index !== at
          if (index === at) face.removeAttribute("aria-hidden")
          else face.setAttribute("aria-hidden", "true")
        }
        delete cube.dataset["turn"]
      }
      const caption = (): void => {
        previous.disabled = at === 0
        next.disabled = at === faces.length - 1
        next.textContent =
          faces.at(at + 1)?.querySelector("video[data-story-recording]") == null
            ? "Next"
            : "Watch recording"
        status.textContent = `Step ${String(at + 1)} of ${String(faces.length)}`
      }
      const turn = (direction: Turn): void => {
        const incoming = at + (direction === "next" ? 1 : -1)
        const face = faces[incoming]
        if (face === undefined) return
        stopVideo()
        settle()
        const old = faces[at]
        at = incoming
        settle()
        if (!reduced.matches && old !== undefined) {
          old.dataset["cubeFace"] = "outgoing"
          face.dataset["cubeFace"] = "incoming"
          cube.dataset["turn"] = direction
          timer = view.setTimeout(settle, 270)
        }
        caption()
        const video = face.querySelector<HTMLVideoElement>(
          "video[data-story-recording]"
        )
        const src = video?.dataset["source"]
        if (video !== null && src !== undefined && !page.hidden) {
          video.src = src
          video.muted = true
          playing = video
          void video.play().catch(() => {
            // The poster and the story captions remain usable.
          })
        }
      }
      const pager = createPager({
        deck: () => ({
          orientation: "horizontal",
          canPrev: at > 0,
          canNext: at < faces.length - 1,
          held: false,
        }),
        page: turn,
      })
      const release = pager.attach(cube, "horizontal")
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
      previous.addEventListener("click", () => turn("prev"))
      next.addEventListener("click", () => turn("next"))
      nav.addEventListener("keydown", (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
          return
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
        event.preventDefault()
        turn(event.key === "ArrowRight" ? "next" : "prev")
      })
      settle()
      caption()
      detach.push(() => {
        release()
        observer?.disconnect()
        page.removeEventListener("visibilitychange", background)
        stopVideo()
        view.clearTimeout(timer)
        for (const face of faces) {
          delete face.dataset["cubeFace"]
          face.inert = false
          face.removeAttribute("aria-hidden")
        }
        cube.replaceWith(...faces)
        nav.remove()
      })
    }
  }
  desktop.addEventListener("change", sync)
  sync()
}
