/**
 * The wide landing is a viewport, not a scroll-driven animation. The
 * stage borrows the static landing's own articles; shrinking the window
 * puts them back, so the phone and the no-script document use the same
 * evidence. Nothing is stored or fetched by this controller.
 */
import { LANDING_WORDS } from "./words.ts"

export const PORTFOLIO_DESKTOP = "(min-width: 64rem) and (min-height: 38rem)"
const PORTFOLIO_REDUCED_MOTION = "(prefers-reduced-motion: reduce)"
const READ_MS = 10_000
const READY_MS = 4_000
const MAX_DWELL_MS = 35_000
const BEAT_MS = 8_000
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
  const sidebarHeading = page.querySelector<HTMLElement>(
    "[data-portfolio-heading]"
  )
  const intro = page.querySelector<HTMLElement>("[data-portfolio-story-intro]")
  const rotate = page.querySelector<HTMLButtonElement>(
    "[data-portfolio-rotate]"
  )
  if (!view || !bar || !workspace || !list || !stage || !rotate) return

  const wide = view.matchMedia(PORTFOLIO_DESKTOP)
  const reduced = view.matchMedia(PORTFOLIO_REDUCED_MOTION)
  const nav = Array.from(
    bar.querySelectorAll<HTMLButtonElement>("[data-portfolio-section]")
  )
  const investigationNav = new Map(
    [...page.querySelectorAll<HTMLElement>("[data-investigation-nav]")].map(
      (row) => [row.dataset["investigationNav"], row]
    )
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
    const investigation = panel.dataset["investigation"]
    const investigationView = panel.dataset["investigationView"]
    if (investigation && investigationView) {
      const label = investigationView === "tldr" ? "TL;DR" : "Comic"
      button.setAttribute("aria-label", `${label}: ${title.textContent}`)
      button.textContent = label
    } else button.append(title.textContent, svg)
    const beats = Array.from(
      panel.querySelectorAll<HTMLElement>("[data-story-beat]")
    )
    const beatEnds = beats
      .map((beat) => {
        const ms = Number(beat.dataset["storyMs"])
        return Number.isFinite(ms) && ms > 0
          ? Math.min(ms, MAX_DWELL_MS)
          : BEAT_MS
      })
      .reduce<Array<number>>((ends, ms) => {
        ends.push((ends.at(-1) ?? 0) + ms)
        return ends
      }, [])
    const beatNav = beats.length > 1 ? page.createElement("div") : null
    const beatButton = (
      direction: "previous" | "next",
      text: string
    ): HTMLButtonElement => {
      const control = page.createElement("button")
      control.type = "button"
      control.dataset["storyMove"] = direction
      control.textContent = text
      return control
    }
    const previous =
      beatNav && beatButton("previous", LANDING_WORDS.portfolio.previousBeat)
    const next = beatNav && beatButton("next", LANDING_WORDS.portfolio.nextBeat)
    if (beatNav !== null && previous !== null && next !== null) {
      beatNav.className = "portfolio-story-nav"
      beatNav.hidden = true
      beatNav.append(previous, next)
      panel.append(beatNav)
    }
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
        sidebar: heading,
        investigation,
        button,
        line,
        beats,
        beatEnds,
        beatNav,
        previous,
        next,
        id,
        originalId,
        originalLabel,
        originalTitleId,
      },
    ]
  })
  if (items.length === 0) return

  type Item = (typeof items)[number]
  let section =
    view.location.hash === "#investigations" ? "investigations" : "work"
  let selected: Item | undefined
  let active = false
  let rotating = section === "work" && !reduced.matches
  let ready = false
  let timer: number | undefined
  let countdown: Animation | undefined
  let loadTimer: number | undefined
  let mediaListeners: AbortController | undefined
  let stageVideo: HTMLVideoElement | undefined
  let resumeDemo: HTMLVideoElement | undefined
  let manualRecording: HTMLVideoElement | undefined
  let beatTimer: number | undefined
  let elapsed = 0
  let started: number | undefined

  const storyWork = items.filter(
    (item) => item.section === "work" && item.beats.length > 0
  )
  const group = (): Array<Item> =>
    section === "work" && storyWork.length > 0
      ? storyWork
      : items.filter((item) => item.section === section)

  // Take a snapshot of the stage only. Its frame and the surrounding
  // navigation stay still. Do not interpolate layout or animate on entry.
  let transition: ViewTransition | undefined
  let changeId = 0
  let applying = false
  const paint = (change: () => void): void => {
    if (applying) {
      change()
      return
    }
    const id = ++changeId
    transition?.skipTransition()
    transition = undefined
    if (
      !active ||
      reduced.matches ||
      page.hidden ||
      typeof page.startViewTransition !== "function"
    ) {
      change()
      return
    }
    transition = page.startViewTransition(() => {
      if (id === changeId && active) {
        applying = true
        try {
          change()
        } finally {
          applying = false
        }
      }
    })
    void transition.ready.catch(() => {
      // Ignored: a newer choice can skip a transition; selection still applies.
    })
  }

  const storyElapsed = (): number =>
    elapsed + (started === undefined ? 0 : view.performance.now() - started)
  const indexOfBeat = (item: Item, time: number): number => {
    const index = item.beatEnds.findIndex((end) => time < end)
    return index < 0 ? item.beats.length - 1 : index
  }

  const loadRecording = (video: HTMLVideoElement): void => {
    const src = video.dataset["source"]
    if (!video.hasAttribute("src") && src !== undefined) video.src = src
    video.muted = true
  }

  const syncRecording = (item: Item): void => {
    for (const video of item.panel.querySelectorAll<HTMLVideoElement>(
      "video[data-story-recording]"
    )) {
      const beat = video.closest<HTMLElement>("[data-story-beat]")
      const selectedBeat = beat !== null && !beat.hidden
      if (!selectedBeat && manualRecording === video)
        manualRecording = undefined
      if (
        !selectedBeat ||
        page.hidden ||
        (manualRecording !== video && (!mayAdvance() || reduced.matches))
      ) {
        if (!video.paused) video.pause()
        continue
      }
      if (!video.paused || video.ended) continue
      loadRecording(video)
      void video.play().catch(() => {
        // Ignored: the poster and written outcome still carry the last beat.
      })
    }
  }

  const showBeat = (item: Item, index: number, animate = false): void => {
    const incoming = item.beats.at(index)
    const next = item.beats.at(index + 1)?.querySelector("img")
    if (next !== null && next !== undefined) next.loading = "eager"
    const set = (): void => {
      item.beats.forEach((beat, at) => {
        beat.hidden = at !== index
        if (beat.hidden) {
          const video = beat.querySelector("video[data-story-recording]")
          if (video instanceof HTMLVideoElement) {
            video.pause()
            if (video.readyState > 0) video.currentTime = 0
          }
        }
      })
      syncRecording(item)
    }
    if (animate && incoming?.hidden === true) paint(set)
    else set()
    if (item.beatNav !== null) item.beatNav.hidden = item.beats.length < 2
    if (item.previous !== null) item.previous.disabled = index === 0
    if (item.next !== null) {
      item.next.disabled = index === item.beats.length - 1
      item.next.textContent =
        item.beats.at(index + 1)?.querySelector("[data-story-recording]") !=
        null
          ? LANDING_WORDS.portfolio.watchRecording
          : LANDING_WORDS.portfolio.nextBeat
    }
  }
  const showTime = (item: Item): void => {
    const index = indexOfBeat(item, storyElapsed())
    showBeat(item, index, true)
    if (index < item.beats.length - 1) {
      const wait = (item.beatEnds.at(index) ?? 0) - storyElapsed()
      beatTimer = view.setTimeout(() => showTime(item), Math.max(1, wait))
    }
  }

  const clearRotation = (): void => {
    elapsed = storyElapsed()
    started = undefined
    view.clearTimeout(timer)
    view.clearTimeout(beatTimer)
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
    if (selected !== undefined && selected.beats.length > 0)
      syncRecording(selected)
    if (!ready || !mayAdvance() || selected === undefined) return
    const duration = stageVideo?.duration
    const movieMs =
      stageVideo !== undefined &&
      duration !== undefined &&
      Number.isFinite(duration) &&
      !stageVideo.paused
        ? (duration - stageVideo.currentTime) * 1000 + 1500
        : 0
    const storyLength = selected.beatEnds.at(-1) ?? 0
    const startStroke =
      storyLength > 0 ? Math.max(0, 100 * (1 - elapsed / storyLength)) : 100
    const delay =
      storyLength > 0
        ? Math.max(1, storyLength - elapsed)
        : Math.min(MAX_DWELL_MS, Math.max(READ_MS, movieMs))
    if (storyLength > 0) {
      started = view.performance.now()
      showTime(selected)
    }
    const advance = (): void => {
      const choices = group()
      if (selected !== undefined && mayAdvance()) {
        const next = choices.at(
          (choices.indexOf(selected) + 1) % choices.length
        )
        if (next !== undefined) paint(() => select(next))
      }
    }
    // The animation is the clock. Its finish event advances the row, so
    // the outline cannot get ahead of (or lag behind) a separate timer.
    if (!reduced.matches && typeof selected.line.animate === "function") {
      selected.button.setAttribute("data-counting", "")
      countdown = selected.line.animate(
        [{ strokeDashoffset: String(startStroke) }, { strokeDashoffset: "0" }],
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
    manualRecording = undefined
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
    elapsed = 0
    for (const other of items) {
      const open = other === item
      other.panel.hidden = !open
      other.button.setAttribute("aria-expanded", String(open))
    }
    stage.scrollTop = 0
    if (item.beats.length > 0) {
      showBeat(item, 0)
      ready = true
      schedule()
    } else {
      watchMedia(item)
    }
  }

  function sidebarRows(choices: Array<Item>): Array<HTMLElement> {
    const groups = new Set<string>()
    return choices.flatMap((item) => {
      const key = item.investigation
      if (!key) return [item.sidebar]
      if (groups.has(key)) return []
      groups.add(key)
      const group = page.createElement("section")
      group.className = "portfolio-investigation"
      const heading = page.createElement("h3")
      heading.className = "portfolio-item-heading"
      heading.textContent = item.title.textContent
      const rows = page.createElement("ul")
      for (const member of choices.filter(
        (other) => other.investigation === key
      )) {
        const entry = page.createElement("li")
        entry.append(member.button)
        rows.append(entry)
      }
      const writeup = investigationNav
        .get(key)
        ?.querySelector<HTMLAnchorElement>("[data-investigation-writeup]")
      if (writeup) {
        const entry = page.createElement("li")
        const link = page.createElement("a")
        link.href = writeup.href
        link.textContent = writeup.textContent
        link.setAttribute(
          "aria-label",
          `${link.textContent}: ${item.title.textContent}`
        )
        entry.append(link)
        rows.append(entry)
      }
      group.append(heading, rows)
      return [group]
    })
  }

  const choose = (next: string, manual: boolean): void => {
    if (!items.some((item) => item.section === next)) return
    if (manual) rotating = false
    section = next
    const choices = group()
    const stories = section === "work" && storyWork.length > 0
    if (sidebarHeading !== null)
      sidebarHeading.textContent = stories
        ? LANDING_WORDS.portfolio.stories
        : section === "investigations"
          ? LANDING_WORDS.portfolio.investigations
          : LANDING_WORDS.portfolio.artifacts
    if (intro !== null) intro.hidden = !stories
    const first = choices.at(0)
    if (first === undefined) return
    nav.forEach((button) => {
      if (button.dataset["portfolioSection"] === section)
        button.setAttribute("aria-current", "true")
      else button.removeAttribute("aria-current")
    })
    list.replaceChildren(...sidebarRows(choices))
    select(
      selected !== undefined && choices.includes(selected) ? selected : first
    )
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
      ++changeId
      transition?.skipTransition()
      transition = undefined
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
        for (const beat of item.beats) beat.hidden = false
        if (item.beatNav !== null) item.beatNav.hidden = true
      }
      list.replaceChildren()
      selected = undefined
    }
  }

  for (const item of items) {
    item.button.addEventListener("click", () => {
      rotating = false
      paint(() => select(item))
    })
    const move = (step: number): void => {
      if (selected !== item || item.beats.length === 0) return
      rotating = false
      clearRotation()
      const index = Math.max(
        0,
        Math.min(item.beats.length - 1, indexOfBeat(item, elapsed) + step)
      )
      elapsed = index === 0 ? 0 : (item.beatEnds.at(index - 1) ?? 0)
      paint(() => {
        const recording = item.beats
          .at(index)
          ?.querySelector<HTMLVideoElement>("video[data-story-recording]")
        // The Next control explicitly says Watch recording on this beat.
        // It does not resume rotation, including with reduced motion.
        if (step > 0 && recording != null) manualRecording = recording
        showBeat(item, index)
        schedule()
      })
    }
    item.previous?.addEventListener("click", () => move(-1))
    item.next?.addEventListener("click", () => move(1))
  }
  for (const button of nav)
    button.addEventListener("click", () => {
      const next = button.dataset["portfolioSection"]
      if (next !== undefined) paint(() => choose(next, true))
    })
  rotate.addEventListener("click", () => {
    rotating = !rotating
    manualRecording = undefined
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
    } else if (
      demo == null &&
      selected !== undefined &&
      selected.beats.length === 0 &&
      !reduced.matches
    ) {
      releaseMedia()
      watchMedia(selected)
    }
    schedule()
  })
  reduced.addEventListener("change", () => {
    if (reduced.matches) {
      transition?.skipTransition()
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
