import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { RefObject } from "react"

/** Scroll this far before the bar changes its mind: a jitter is not a direction. */
const SCROLL_SLOP = 8

/**
 * Scroll range a box needs before scrolling it may hide the bar. Hiding the
 * bar (~50px) gives the pane its height back, so a box that barely overflows
 * stops overflowing, clamps `scrollTop` to 0, reads as "at the top", and the
 * bar bounces. Such a box can still bring the bar back.
 */
const MIN_SCROLL_RANGE = 160

/**
 * Whether a phone's bottom bar should show: hidden while content scrolls
 * down, shown when it scrolls up or reaches its top.
 *
 * With an element as `scope`, listens there in the capture phase, since
 * `scroll` does not bubble out of inner panes. Each scroller's last position
 * is kept separately, so switching scrollers never reads as a jump. `scope`
 * must hold the same element for the caller's lifetime: the listener is added
 * once, on mount.
 *
 * With `"page"`, only the document's own scroll counts, for a bar over a page
 * that scrolls as a document. The first position read after mount or a new
 * `resetKey` is where the page opened (the router restores a page to where it
 * was left), so it is no direction.
 */
export function useShowOnScrollUp(
  scope: RefObject<HTMLElement | null> | "page",
  /** Anything that should bring the bar back: the pane changing. */
  resetKey: unknown
): boolean {
  const [shown, setShown] = useState(true)
  /** Where the page last was; null until it is read, after each reset. */
  const pageTop = useRef<number | null>(null)
  // A layout effect, so it runs before the scroll event of a restored page.
  useLayoutEffect(() => {
    pageTop.current = null
    // oxlint-disable-next-line react/set-state-in-effect -- set while rendering, React drops it when a scroll's update is still queued at another priority, and the bar stays away (wing-bar-fit.spec.ts)
    setShown(true)
  }, [resetKey])

  useEffect(() => {
    const page = scope === "page"
    const root = page ? document : scope.current
    if (!root) return undefined
    const last = new WeakMap<EventTarget, number>()
    const onScroll = (event: Event): void => {
      const target = page ? document.documentElement : event.target
      if (!(target instanceof HTMLElement)) return
      const top = target.scrollTop
      if (page && pageTop.current === null) last.set(target, top)
      pageTop.current = top
      const before = last.get(target) ?? 0
      // Sideways, or not moved.
      if (top === before) return
      if (top <= 0) {
        last.set(target, 0)
        setShown(true)
        return
      }
      if (Math.abs(top - before) < SCROLL_SLOP) return
      last.set(target, top)
      const goingUp = top < before
      const range = target.scrollHeight - target.clientHeight
      if (!goingUp && range < MIN_SCROLL_RANGE) return
      setShown(goingUp)
    }
    // An element's scroll never bubbles, so the document hears only its own.
    const capture = !page
    root.addEventListener("scroll", onScroll, { capture, passive: true })
    return (): void => {
      root.removeEventListener("scroll", onScroll, { capture })
    }
  }, [scope])

  return shown
}
