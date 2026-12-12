/**
 * The wide landing is a viewport, not a scroll-driven animation. The
 * stage borrows the static landing's own articles; shrinking the window
 * puts them back, so the phone and the no-script document use the same
 * evidence. Nothing is stored or fetched by this controller.
 */
import { LANDING_WORDS } from "./words.ts"

const DESKTOP = "(min-width: 64rem) and (min-height: 38rem)"
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"
const READ_MS = 10_000
const READY_MS = 4_000
const MAX_DWELL_MS = 35_000
const SVG = "http://www.w3.org/2000/svg"

function perimeter(page: Document): {
  svg: SVGSVGElement
  line: SVGRectElement
} {
  const svg = page.createElementNS(SVG, "svg")
  svg.classList.add("portfolio-perimeter")
  svg.setAttribute("aria-hidden", "true")
  svg.setAttribute("focusable", "false")
  const line = page.createElementNS(SVG, "rect")
  line.setAttribute("x", "1.25")
  line.setAttribute("y", "1.25")
  line.setAttribute("rx", "6.75")
  line.setAttribute("pathLength", "100")
  svg.append(line)
  return { svg, line }
}

export function portfolio(
  playDemo: (
    link: HTMLAnchorElement,
    mode: "manual" | "auto"
  ) => HTMLVideoElement | null,
  page: Document = document
): void {
  const view = page.defaultView
  const bar = page.querySelector<HTMLElement>("[data-portfolio-bar]")
  const workspace = page.querySelector<HTMLElement>(
    "[data-portfolio-workspace]"
  )
  const list = page.querySelector<HTMLElement>("[data-portfolio-items]")
  const stage = page.querySelector<HTMLElement>("[data-portfolio-stage]")
  const rotate = page.querySelector<HTMLButtonElement>(
    "[data-portfolio-rotate]"
  )
  if (!view || !bar || !workspace || !list || !stage || !rotate) return

  const wide = view.matchMedia(DESKTOP)
  const reduced = view.matchMedia(REDUCED_MOTION)
  const nav = Array.from(
    bar.querySelectorAll<HTMLButtonElement>("[data-portfolio-section]")
  )
  const items = Array.from(
    page.querySelectorAll<HTMLElement>("[data-portfolio-item]")
  ).flatMap((panel, index) => {
    const title = panel.querySelector<HTMLElement>("h2, h3, h4")
    const section = panel.dataset["portfolioItem"]
    if (!title?.textContent || section === undefined) return []
    const home = page.createComment("portfolio item")
    const button = page.createElement("button")
    const heading = page.createElement("h3")
    heading.className = "portfolio-item-heading"
    heading.append(button)
    button.type = "button"
    button.className = "portfolio-item"
    const { svg, line } = perimeter(page)
    button.append(title.textContent, svg)
    const originalId = panel.id
    const originalLabel = panel.getAttribute("aria-labelledby")
    const originalTitleId = title.id
    const id = `portfolio-item-${String(index + 1)}`
    button.setAttribute("aria-controls", id)
    return [
      {
        panel,
        title,
        section,
        home,
        heading,
        button,
        line,
        id,
        originalId,
        originalLabel,
        originalTitleId,
      },
    ]
  })
  if (items.length === 0) return

  type Item = (typeof items)[number]
  let section = "work"
  let selected: Item | undefined
  let active = false
  let rotating = !reduced.matches
  let ready = false
  let timer: number | undefined
  let countdown: Animation | undefined
  let loadTimer: number | undefined
  let mediaListeners: AbortController | undefined
  let stageVideo: HTMLVideoElement | undefined
  let resumeDemo: HTMLVideoElement | undefined

  const group = (): Array<Item> =>
    items.filter((item) => item.section === section)
  const clearRotation = (): void => {
    view.clearTimeout(timer)
    if (countdown !== undefined) {
      countdown.onfinish = null
      countdown.cancel()
      countdown = undefined
    }
    selected?.button.removeAttribute("data-counting")
  }
  const mayAdvance = (): boolean =>
    active &&
    rotating &&
    !page.hidden &&
    (!bar.contains(page.activeElement) || page.activeElement === rotate) &&
    !workspace.contains(page.activeElement) &&
    group().length > 1

  const schedule = (): void => {
    clearRotation()
    if (!active) return
    rotate.disabled = group().length < 2
    rotate.textContent = rotating
      ? LANDING_WORDS.portfolio.pause
      : LANDING_WORDS.portfolio.resume
    if (!ready || !mayAdvance() || selected === undefined) return
    const duration = stageVideo?.duration
    const movieMs =
      stageVideo !== undefined &&
      duration !== undefined &&
      Number.isFinite(duration) &&
      !stageVideo.paused
        ? (duration - stageVideo.currentTime) * 1000 + 1500
        : 0
    const delay = Math.min(MAX_DWELL_MS, Math.max(READ_MS, movieMs))
    const advance = (): void => {
      const choices = group()
      if (selected !== undefined && mayAdvance()) {
        const next = choices.at(
          (choices.indexOf(selected) + 1) % choices.length
        )
        if (next !== undefined) select(next)
      }
    }
    // The animation is the clock. Its finish event advances the row, so
    // the outline cannot get ahead of (or lag behind) a separate timer.
    if (!reduced.matches && typeof selected.line.animate === "function") {
      selected.button.setAttribute("data-counting", "")
      countdown = selected.line.animate(
        [{ strokeDashoffset: "100" }, { strokeDashoffset: "0" }],
        { duration: delay, fill: "forwards" }
      )
      countdown.onfinish = advance
    } else {
      timer = view.setTimeout(advance, delay)
    }
  }

  const releaseMedia = (): void => {
    mediaListeners?.abort()
    view.clearTimeout(loadTimer)
    for (const video of selected?.panel.querySelectorAll("video") ?? [])
      if (!video.paused) video.pause()
    stageVideo = undefined
    resumeDemo = undefined
    ready = false
  }

  const watchMedia = (item: Item): void => {
    const controller = new AbortController()
    mediaListeners = controller
    const options = { signal: controller.signal }
    const link = item.panel.querySelector<HTMLAnchorElement>("a[data-demo]")
    if (link !== null && !reduced.matches && !page.hidden)
      playDemo(link, "auto")
    stageVideo =
      item.panel.querySelector<HTMLVideoElement>("video.demo, video.media") ??
      undefined
    const video = stageVideo
    const images = Array.from(
      item.panel.querySelectorAll<HTMLImageElement>("img:not(.preview img)")
    )
    const pending = new Set<Element>([
      ...images.filter((image) => !image.complete),
      ...(video !== undefined && video.readyState < 2 && video.error === null
        ? [video]
        : []),
    ])
    const settle = (element: Element): void => {
      pending.delete(element)
      if (pending.size === 0 && !ready) {
        view.clearTimeout(loadTimer)
        ready = true
        schedule()
      }
    }
    for (const image of images) {
      if (pending.has(image)) {
        image.addEventListener("load", () => settle(image), options)
        image.addEventListener("error", () => settle(image), options)
      }
    }
    if (video !== undefined) {
      video.addEventListener("loadeddata", () => settle(video), options)
      video.addEventListener("error", () => settle(video), options)
      // Metadata can arrive before playback starts. Re-budget against the
      // actual clip length once it is playing, not against a guessed delay.
      video.addEventListener("playing", schedule, options)
    }
    if (pending.size === 0) {
      ready = true
      schedule()
    } else {
      schedule()
      // A fetch that never settles must not trap rotation on a dead asset.
      loadTimer = view.setTimeout(() => {
        ready = true
        schedule()
      }, READY_MS)
    }
  }

  const select = (item: Item): void => {
    if (selected === item && active) {
      schedule()
      return
    }
    clearRotation()
    releaseMedia()
    selected = item
    for (const other of items) {
      const open = other === item
      other.panel.hidden = !open
      other.button.setAttribute("aria-expanded", String(open))
    }
    stage.scrollTop = 0
    watchMedia(item)
  }

  const choose = (next: string, manual: boolean): void => {
    const first = items.find((item) => item.section === next)
    if (!first) return
    if (manual) rotating = false
    section = next
    nav.forEach((button) => {
      if (button.dataset["portfolioSection"] === section)
        button.setAttribute("aria-current", "true")
      else button.removeAttribute("aria-current")
    })
    list.replaceChildren(...group().map((item) => item.heading))
    select(selected?.section === next ? selected : first)
  }

  const syncSize = (): void => {
    if (wide.matches === active) return
    active = wide.matches
    bar.hidden = workspace.hidden = !active
    page.documentElement.classList.toggle("portfolio-desktop", active)
    if (active) {
      for (const item of items) {
        item.panel.before(item.home)
        item.panel.id = item.id
        item.title.id ||= `${item.id}-title`
        item.panel.setAttribute("aria-labelledby", item.title.id)
        stage.append(item.panel)
      }
      selected = undefined
      choose(section, false)
    } else {
      clearRotation()
      releaseMedia()
      for (const item of items) {
        item.home.replaceWith(item.panel)
        item.panel.id = item.originalId
        item.title.id = item.originalTitleId
        if (item.originalLabel === null)
          item.panel.removeAttribute("aria-labelledby")
        else item.panel.setAttribute("aria-labelledby", item.originalLabel)
        item.panel.hidden = false
      }
      list.replaceChildren()
      selected = undefined
    }
  }

  for (const item of items)
    item.button.addEventListener("click", () => {
      rotating = false
      select(item)
    })
  for (const button of nav)
    button.addEventListener("click", () => {
      const next = button.dataset["portfolioSection"]
      if (next !== undefined) choose(next, true)
    })
  rotate.addEventListener("click", () => {
    rotating = !rotating
    // Keep keyboard focus visible on the control; only the toggle itself
    // is safe to leave focused while content changes.
    schedule()
  })
  page.addEventListener("focusin", schedule)
  page.addEventListener("focusout", () => view.queueMicrotask(schedule))
  page.addEventListener("visibilitychange", () => {
    if (!active) return
    const demo = selected?.panel.querySelector<HTMLVideoElement>("video.demo")
    if (page.hidden) {
      if (demo != null && !demo.paused) {
        resumeDemo = demo
        demo.pause()
      }
    } else if (demo != null && resumeDemo === demo && !reduced.matches) {
      void demo.play().catch(() => {
        // Ignored: the visible native Play control remains usable.
      })
      resumeDemo = undefined
    } else if (demo == null && selected !== undefined && !reduced.matches) {
      releaseMedia()
      watchMedia(selected)
    }
    schedule()
  })
  reduced.addEventListener("change", () => {
    if (reduced.matches) {
      rotating = false
      const demo = selected?.panel.querySelector<HTMLVideoElement>("video.demo")
      if (demo != null && !demo.paused) demo.pause()
      resumeDemo = undefined
    }
    schedule()
  })
  wide.addEventListener("change", syncSize)
  syncSize()
}
