import { mountDeckController } from "./deck-runtime.ts"
/**
 * The landing's one script (C1422): it enhances the show and the features'
 * demos (C1921), and nothing else.
 * The page reads whole without it, as the flat list a reader who blocks
 * scripts gets. It keeps nothing and asks nothing of any origin.
 *
 * - **The deck** (`deck.ts`): below 900 px, the show's scenes turn one at a
 *   time by a swipe, read by the phone's own pager (`createPager`, GES5),
 *   or by the arrow keys. Three blocks a scene, one index and one progress
 *   for all three, round and round.
 * - **The media**: each face's clip or still crossfades in over its preview
 *   once it can be shown (a still decoded, a clip's first frame), and gives
 *   way to its title card should it fail.
 * - **The draw** (#3473): an episode with a pool shows a fresh draw of its
 *   snacks each visit (`drawSnacks`, `pool-dom.ts`), put in the places of the first draw
 *   the page was built with, before anything else here reads them.
 * - **A demo** (#3792): a feature's "Watch" link, which with no script opens
 *   the clip in the browser's own player, plays it in place of the still
 *   instead, with controls, from the start each time it is pressed.
 * - **The clips** stay ambient (no controls, muted, looping, inline), but
 *   play only while their face is in view: on screen, and on the stage only
 *   while the show's clock has their scene up (`data-on`, timeline.ts).
 * - **The theme's variant** (C1925, `variants.ts`): the CSS shows a still's
 *   variant by itself; a clip's source the device's setting picks, so when
 *   a reader picks a theme of the other mode, its clips move to that
 *   variant, and each face shows the variant now in view.
 */
import type { DeckView } from "./deck.ts"
import { DECK_QUERY } from "./deck.ts"
import { drawPools } from "./pool-dom.ts"
import { portfolio } from "./portfolio.ts"
import { storyCubes } from "./story-cubes.ts"
import { faceOn } from "./timeline.ts"
import type { MediaVariant } from "./variants.ts"
import { DEVICE_QUERY, variantNamed } from "./variants.ts"
import { LANDING_WORDS } from "./words.ts"

/** How recently the deck lost focus to nothing for its teardown to count it as the deck's. */
const JUST_LOST_MS = 200

/**
 * Runs the deck over `flat` while the window is narrow, from scene `from`,
 * telling `kept` each scene it lands on (so a turn of the phone that crosses
 * 900 px and back comes back to it); returns its teardown.
 */
function mountDeck(
  show: HTMLElement,
  flat: HTMLElement,
  from: number,
  kept: (at: number) => void
): () => void {
  const scenes = [...flat.querySelectorAll<HTMLElement>(".scene-flat")]
  const n = scenes.length
  if (n < 2) return () => undefined
  const words = LANDING_WORDS.deck

  const title = (at: number): string =>
    scenes[at]?.querySelector("h4")?.textContent ?? ""

  // What a screen reader hears once a turn lands, and the dots that say
  // where: each a button to its scene, so a reader with no swipe and no
  // arrow keys (TalkBack, switch access) reaches every scene too.
  const status = document.createElement("p")
  status.className = "deck-status"
  status.setAttribute("aria-live", "polite")
  const dots = document.createElement("div")
  dots.className = "deck-dots"
  dots.setAttribute("role", "group")
  dots.setAttribute("aria-label", words.dots)
  dots.append(
    ...scenes.map((_, i) => {
      const dot = document.createElement("button")
      dot.type = "button"
      dot.setAttribute("aria-label", words.landed(title(i), i + 1, n))
      dot.addEventListener("click", () => {
        controller.goTo(i)
      })
      return dot
    })
  )
  const hint = document.createElement("p")
  hint.className = "deck-hint"
  hint.id = "deck-hint"
  hint.textContent = words.hint
  flat.after(dots, hint, status)

  flat.setAttribute("role", "region")
  flat.setAttribute("aria-roledescription", "carousel")
  flat.setAttribute("aria-label", words.label)
  flat.setAttribute("aria-describedby", hint.id)
  flat.tabIndex = 0
  show.dataset["deck"] = "on"

  function draw(view: DeckView, atRest: boolean): void {
    scenes.forEach((scene, i) => {
      const face =
        i === view.at ? "current" : i === view.incoming ? "incoming" : null
      if (face === null) scene.removeAttribute("data-face")
      else scene.dataset["face"] = face
      // Only the scene at rest is the reader's, by keyboard or reader.
      scene.inert = !(face === "current" && atRest)
    })
    flat.style.setProperty("--p", String(view.progress))
    flat.style.setProperty("--side", String(view.side))
    flat.dataset["moving"] = atRest ? "" : "true"
    ;[...dots.children].forEach((dot, i) => {
      if (i === view.at) dot.setAttribute("aria-current", "true")
      else dot.removeAttribute("aria-current")
    })
  }

  const controller = mountDeckController(flat, {
    count: n,
    from,
    draw,
    landed: (at): void => {
      status.textContent = words.landed(title(at), at + 1, n)
      kept(at)
    },
  })
  // Hiding the deck as the window widens can blur it before its media
  // query reports the change (a style read in between is enough), so a
  // focus it lost to nothing just before the teardown still counts as its.
  let lostAt = Number.NEGATIVE_INFINITY
  const onOut = (event: FocusEvent): void => {
    if (event.relatedTarget === null) lostAt = performance.now()
  }
  flat.addEventListener("focusout", onOut)
  dots.addEventListener("focusout", onOut)

  return () => {
    // Focus in the deck, its dots included, moves to the show as the deck
    // goes, rather than falling to the page's start.
    const active = document.activeElement
    const focused =
      flat.contains(active) ||
      dots.contains(active) ||
      ((active === null || active === document.body) &&
        performance.now() - lostAt < JUST_LOST_MS)
    // A turn in flight lands where it was going.
    controller.dispose(true)
    flat.removeEventListener("focusout", onOut)
    dots.removeEventListener("focusout", onOut)
    for (const scene of scenes) {
      scene.removeAttribute("data-face")
      scene.inert = false
    }
    for (const name of [
      "role",
      "aria-roledescription",
      "aria-label",
      "aria-describedby",
      "tabindex",
      "data-moving",
    ])
      flat.removeAttribute(name)
    flat.style.removeProperty("--p")
    flat.style.removeProperty("--side")
    delete show.dataset["deck"]
    dots.remove()
    hint.remove()
    status.remove()
    if (focused) {
      show.tabIndex = -1
      show.addEventListener(
        "blur",
        () => {
          show.removeAttribute("tabindex")
        },
        { once: true }
      )
      show.focus({ preventScroll: true })
    }
  }
}

/** The deck, mounted while the window is narrow and torn down when it widens. */
function deck(): void {
  const show = document.querySelector<HTMLElement>(".show")
  const flat = show?.querySelector<HTMLElement>(".flat")
  if (show == null || flat == null) return
  const narrow = matchMedia(DECK_QUERY)
  let teardown: (() => void) | null = null
  let at = 0
  const fit = (): void => {
    if (narrow.matches && teardown === null)
      teardown = mountDeck(show, flat, at, (landed) => {
        at = landed
      })
    if (!narrow.matches && teardown !== null) {
      teardown()
      teardown = null
    }
  }
  narrow.addEventListener("change", fit)
  fit()
}

/** The variant the page's CSS shows now (`variantCss`'s `--media-variant`). */
const shownVariant = (): MediaVariant =>
  variantNamed(
    getComputedStyle(document.documentElement).getPropertyValue(
      "--media-variant"
    )
  )

/** The variant the device's own setting shows. */
const deviceVariant = (): MediaVariant =>
  matchMedia(DEVICE_QUERY.dark).matches ? "dark" : "light"

/**
 * Moves a themed clip to the variant shown: its sources follow the
 * device's setting as the page loads; a picked theme of the other mode, or
 * a device that changed since, moves it. False when it is already there.
 */
function followVariant(video: HTMLVideoElement): boolean {
  const variant = shownVariant()
  const wanted = video.querySelector<HTMLSourceElement>(
    `source[data-variant="${variant}"]`
  )
  if (wanted === null) return false
  const selecting = video.currentSrc === "" && variant === deviceVariant()
  if (selecting || video.currentSrc === wanted.src) return false
  video.src = wanted.src
  video.load()
  return true
}

/** A face's media, shown over its preview once it can be, or its title card. */
function reveal(aperture: HTMLElement): void {
  const media = aperture.querySelector<HTMLElement>(".media")
  if (media === null) return
  const ready = (): void => {
    if (aperture.dataset["state"] === "pending")
      aperture.dataset["state"] = "ready"
  }
  const failed = (): void => {
    aperture.dataset["state"] = "failed"
  }
  aperture.dataset["state"] = "pending"
  media.addEventListener("error", failed, { once: true })
  // A clip's source that fails says so on itself, not on the clip. So does
  // one the browser passes over because its media doesn't match, which is
  // no failure: only the source the device's setting picks counts.
  for (const source of media.querySelectorAll("source"))
    source.addEventListener(
      "error",
      () => {
        if (source.media === "" || matchMedia(source.media).matches) failed()
      },
      { once: true }
    )
  if (media instanceof HTMLImageElement) {
    const decoded = (): void => {
      media.decode().then(ready, failed)
    }
    // Already painted before the script ran: shown as it is, no flicker.
    if (media.complete)
      if (media.naturalWidth > 0) aperture.dataset["state"] = "ready"
      else failed()
    else media.addEventListener("load", decoded, { once: true })
  } else if (media instanceof HTMLVideoElement) {
    followVariant(media)
    // A themed clip whose every source failed before this ran: no error is
    // left to hear, only a clip with nothing to play. Asked a task later,
    // past the moment a clip just put on the page (a drawn snack's) starts
    // choosing its source, which reads the same.
    if (media.querySelector("source") !== null)
      setTimeout(() => {
        if (
          media.networkState === HTMLMediaElement.NETWORK_NO_SOURCE &&
          media.readyState === HTMLMediaElement.HAVE_NOTHING
        )
          failed()
      }, 0)
    if (media.error !== null) failed()
    else if (media.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) ready()
    else media.addEventListener("loadeddata", ready, { once: true })
  }
}

/** Where the show's clock is, in seconds into its cycle, or null where it isn't running. */
function showClock(): number | null {
  for (const animation of document.getAnimations()) {
    if (
      !(animation instanceof CSSAnimation) ||
      !animation.animationName.startsWith("s-")
    )
      continue
    const timing = animation.effect?.getComputedTiming()
    const duration = Number(timing?.duration)
    if (timing?.progress == null || !Number.isFinite(duration)) return null
    return (timing.progress * duration) / 1000
  }
  return null
}

/** How often a clip on the stage is checked against the show's clock. */
const CLIP_CHECK_MS = 250

/** Plays each clip only while its face is in view, and pauses it otherwise. */
function clips(): void {
  const videos = [...document.querySelectorAll<HTMLVideoElement>("video.media")]
  if (videos.length === 0) return
  const seen = new Set<HTMLVideoElement>()
  // Clips the browser refused to start (autoplay not allowed): not asked
  // again until their face is out of view, on screen or on the show's clock.
  const refused = new Set<HTMLVideoElement>()
  // Each clip is in both layouts; only check() starts one.
  for (const video of videos) {
    video.autoplay = false
    video.pause()
  }
  const cycleOf = (): number => {
    const show = document.querySelector<HTMLElement>(".show")
    if (show === null) return 0
    return Number.parseFloat(getComputedStyle(show).getPropertyValue("--show"))
  }
  const check = (): void => {
    const t = showClock()
    const cycle = cycleOf()
    for (const video of videos) {
      const face = video.closest<HTMLElement>("[data-on]")
      const on =
        seen.has(video) &&
        (face === null ||
          (t !== null && faceOn(face.dataset["on"] ?? "", t, cycle)))
      if (on && video.paused && !refused.has(video))
        video.play().catch((error: unknown) => {
          // Ignored: a clip that doesn't start keeps its preview, which is
          // what the face shows in its place. A refusal, or a source that
          // can't play, is remembered; a play our own pause cut short
          // (AbortError) is asked again.
          if (
            error instanceof DOMException &&
            (error.name === "NotAllowedError" ||
              error.name === "NotSupportedError")
          )
            refused.add(video)
        })
      if (!on) {
        refused.delete(video)
        if (!video.paused) video.pause()
      }
    }
  }
  const watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!(entry.target instanceof HTMLVideoElement)) continue
      if (entry.isIntersecting) seen.add(entry.target)
      else seen.delete(entry.target)
    }
    check()
  })
  for (const video of videos) watcher.observe(video)
  setInterval(() => {
    if (seen.size > 0) check()
  }, CLIP_CHECK_MS)
}

/**
 * A feature shares one player between its explicit Play link and the
 * desktop stage. Creating it in place preserves the still as its poster.
 * The show's ambient clips never own this controlled player.
 */
function playDemo(
  button: HTMLAnchorElement,
  mode: "manual" | "auto"
): HTMLVideoElement | null {
  const pic = button.closest(".feature")?.querySelector<HTMLElement>(".pic")
  if (pic == null) return null
  let video = pic.querySelector<HTMLVideoElement>("video.demo")
  if (video === null) {
    video = document.createElement("video")
    video.className = "demo"
    video.controls = true
    video.muted = true
    video.playsInline = true
    video.preload = "metadata"
    video.src = button.href
    const label = button.dataset["label"]
    if (label !== undefined) video.setAttribute("aria-label", label)
    const dark = button.dataset["dark"]
    if (dark !== undefined) {
      video.dataset["light"] = button.href
      video.dataset["dark"] = dark
      if (shownVariant() === "dark") video.src = dark
    }
    const still = pic.querySelector<HTMLImageElement>("img.still")
    if (still !== null) video.poster = still.currentSrc || still.src
    pic.replaceChildren(video)
  }
  if (mode === "manual") {
    video.currentTime = 0
    video.focus({ preventScroll: true })
  }
  void video.play().catch(() => {
    // Ignored: a blocked autoplay keeps the poster, native controls, and Play link.
  })
  return video
}

function demos(): void {
  for (const button of document.querySelectorAll<HTMLAnchorElement>(
    "a[data-demo]"
  )) {
    button.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return
      if (playDemo(button, "manual") !== null) event.preventDefault()
    })
  }
}

function comicLenses(): void {
  const targets = Array.from(
    document.querySelectorAll<HTMLElement>(".comic-target")
  )
  if (targets.length === 0) return
  for (const target of targets) {
    const reset = (): void => {
      delete target.dataset["lensDismissed"]
    }
    target.addEventListener("pointerleave", reset)
    target.addEventListener("focusout", reset)
    target.addEventListener("click", reset)
  }
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return
    for (const target of targets) {
      if (!target.matches(":hover, :focus-within, :has(details[open])"))
        continue
      target.dataset["lensDismissed"] = ""
      const disclosure = target.querySelector("details")
      if (disclosure !== null) disclosure.open = false
    }
  })
}

document.documentElement.classList.add("enhanced")
// A fresh seed each visit.
drawPools((Math.random() * 2 ** 32) >>> 0)
for (const aperture of document.querySelectorAll<HTMLElement>(".aperture"))
  reveal(aperture)
// A theme of the other mode, picked or the device's own: each themed
// picture's dark source is shown or not as the theme says, each themed clip
// moves to its variant, and a demo not playing too.
const followTheme = (): void => {
  const variant = shownVariant()
  const media = variant === "dark" ? "all" : "not all"
  for (const source of document.querySelectorAll<HTMLSourceElement>(
    'picture[data-themed] source[data-variant="dark"]'
  ))
    if (source.media !== media) source.media = media
  for (const aperture of document.querySelectorAll<HTMLElement>(
    ".aperture[data-themed]"
  ))
    reveal(aperture)
  for (const demo of document.querySelectorAll<HTMLVideoElement>(
    "video.demo"
  )) {
    const src = demo.dataset[variant]
    if (
      src !== undefined &&
      demo.paused &&
      demo.src !== new URL(src, location.href).href
    )
      demo.src = src
  }
}
matchMedia(DEVICE_QUERY.dark).addEventListener("change", followTheme)
for (const radio of document.querySelectorAll<HTMLInputElement>(
  'input[name="theme"]'
))
  radio.addEventListener("change", followTheme)
clips()
demos()
portfolio(playDemo)
comicLenses()
storyCubes()
deck()
