import { createPager, offsetOf } from "@some-ui/shared"
import type { Deck, PagerState, Turn } from "@some-ui/shared"

import type { DeckEvent } from "./deck.ts"
import { restAt, step, viewOf } from "./deck.ts"

import { PORTFOLIO_DESKTOP, PORTFOLIO_REDUCED_MOTION } from "./portfolio.ts"

const ROUND: Deck = {
  orientation: "horizontal",
  canPrev: true,
  canNext: true,
  held: false,
}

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
      let state = restAt(0)
      let frame = 0
      let playing: HTMLVideoElement | null = null
      const stopVideo = (): void => {
        if (playing === null) return
        playing.pause()
        if (playing.readyState > 0) playing.currentTime = 0
        playing = null
      }
      const draw = (now: number): void => {
        const rendered = viewOf(state, faces.length, now)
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
          // The poster and story captions remain usable.
        })
      }
      const run = (event: DeckEvent): void => {
        const [next, effects] = step(
          state,
          event,
          faces.length,
          !reduced.matches
        )
        state = next
        draw(event.type === "frame" ? event.now : view.performance.now())
        for (const effect of effects) landed(effect.at)
        if (state.kind === "settle" && frame === 0)
          frame = view.requestAnimationFrame((now) => {
            frame = 0
            run({ type: "frame", now })
          })
      }
      const turn = (to: Turn): void =>
        run({ type: "turn", to, now: view.performance.now() })
      const pager = createPager({ deck: () => ROUND, page: turn })
      let was: PagerState["kind"] = "idle"
      const unsubscribe = pager.subscribe(() => {
        const current = pager.getState()
        const now = view.performance.now()
        if (current.kind === "tracking" && was !== "tracking")
          run({ type: "touch" })
        if (current.kind === "dragging")
          run({
            type: "drag",
            progress: offsetOf(current, ROUND) / (cube.clientWidth || 1),
          })
        if (current.kind === "idle" || current.kind === "passed")
          run({ type: "release", now })
        was = current.kind
      })
      const onMotion = (): void => {
        if (!reduced.matches) return
        run({ type: "touch" })
        if (state.kind === "drag") {
          state = restAt(state.at)
          draw(view.performance.now())
        }
      }
      reduced.addEventListener("change", onMotion)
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
      for (const [index, dot] of dots.entries())
        dot.addEventListener("click", () => run({ type: "goto", at: index }))
      const arrow = (event: KeyboardEvent): void => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
          return
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
        event.preventDefault()
        turn(event.key === "ArrowRight" ? "next" : "prev")
      }
      cube.addEventListener("keydown", arrow)
      pagination.addEventListener("keydown", arrow)
      draw(view.performance.now())
      caption(0)
      detach.push(() => {
        unsubscribe()
        release()
        reduced.removeEventListener("change", onMotion)
        observer?.disconnect()
        page.removeEventListener("visibilitychange", background)
        stopVideo()
        view.cancelAnimationFrame(frame)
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
